"""Regression tests for conditional Gmail/Gemini credential validation and authorized .env fallback."""

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.common.security import encrypt_payload
from apps.credentials.models import Credential
from apps.workflows.models import Workflow
from apps.workspaces.models import Workspace, WorkspaceMembership
from engine.graph import validate_graph
from engine.nodes.ai import _get_gemini_client
from engine.nodes.communication import _gmail_send


def _create_user_ws(email: str, *, is_staff: bool = False, is_superuser: bool = False):
    user = User.objects.create_user(
        email=email,
        password="StrongPassword123!",
        is_staff=is_staff,
        is_superuser=is_superuser,
    )
    ws = Workspace.objects.create(name=f"{email} WS", owner=user)
    WorkspaceMembership.objects.create(workspace=ws, user=user, role="owner")
    return user, ws


def _gmail_workflow_nodes(cred_id: str = ""):
    return [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
        {
            "id": "g1",
            "data": {
                "nodeType": "gmail_send",
                "label": "Gmail Send Email",
                "config": {
                    "credential_id": cred_id,
                    "to": "recipient@example.local",
                    "subject": "Hello",
                    "body": "Test body",
                },
            },
        },
    ]


def _gemini_workflow_nodes(cred_id: str = ""):
    return [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
        {
            "id": "ai1",
            "data": {
                "nodeType": "gemini_ai",
                "label": "Gemini AI",
                "config": {
                    "credential_id": cred_id,
                    "prompt": "Say hello",
                },
            },
        },
    ]


@pytest.mark.django_db
def test_authorized_env_credential_fallback_allowed_for_allowlisted_user(settings):
    settings.GEMINI_API_KEY = "env-gemini-test-key"
    settings.GOOGLE_GMAIL_CLIENT_ID = "env-client-id"
    settings.GOOGLE_GMAIL_CLIENT_SECRET = "env-client-secret"
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = "env-refresh-token"
    settings.ENV_CREDENTIAL_ALLOWED_EMAILS = ["owner@example.local"]
    settings.DEBUG = False
    settings.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False

    owner, ws = _create_user_ws("owner@example.local")
    edges = [{"id": "e1", "source": "t1", "target": "g1"}]
    wf = Workflow.objects.create(
        workspace=ws,
        name="Gmail Env Fallback",
        graph_nodes=_gmail_workflow_nodes(""),
        graph_edges=edges,
    )

    client = APIClient()
    client.force_authenticate(user=owner)

    # Integrations status reports configured + can_use_env=True with NO secrets leaked
    status_resp = client.get("/api/v1/integrations/")
    assert status_resp.status_code == 200
    body_text = str(status_resp.json())
    assert "env-gemini-test-key" not in body_text
    assert "env-client-secret" not in body_text
    assert "env-refresh-token" not in body_text
    by_key = {item["key"]: item for item in status_resp.json()}
    assert by_key["gmail_oauth2"]["configured"] is True
    assert by_key["gmail_oauth2"]["can_use_env"] is True
    assert by_key["gemini"]["configured"] is True
    assert by_key["gemini"]["can_use_env"] is True

    # Backend graph validation allows empty credential_id for authorized user
    val_resp = client.post(f"/api/v1/workflows/{wf.id}/validate/")
    assert val_resp.status_code == 200
    assert val_resp.json()["valid"] is True

    # Gemini fallback also validates
    ai_res = validate_graph(
        _gemini_workflow_nodes(""),
        [{"id": "e1", "source": "t1", "target": "ai1"}],
        workspace_id=str(ws.id),
        user=owner,
    )
    assert ai_res.valid is True


@pytest.mark.django_db
def test_unauthorized_public_user_blocked_from_env_credentials(settings):
    settings.GEMINI_API_KEY = "owner-gemini-key"
    settings.GOOGLE_GMAIL_CLIENT_ID = "owner-client-id"
    settings.GOOGLE_GMAIL_CLIENT_SECRET = "owner-client-secret"
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = "owner-refresh-token"
    settings.ENV_CREDENTIAL_ALLOWED_EMAILS = ["owner@example.local"]
    settings.DEBUG = False
    settings.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False

    public_user, ws = _create_user_ws("public@example.local")
    wf_gmail = Workflow.objects.create(
        workspace=ws,
        name="Unauthorized Gmail",
        graph_nodes=_gmail_workflow_nodes(""),
        graph_edges=[{"id": "e1", "source": "t1", "target": "g1"}],
    )
    wf_gemini = Workflow.objects.create(
        workspace=ws,
        name="Unauthorized Gemini",
        graph_nodes=_gemini_workflow_nodes(""),
        graph_edges=[{"id": "e1", "source": "t1", "target": "ai1"}],
    )

    client = APIClient()
    client.force_authenticate(user=public_user)

    # Status shows configured=True (env exists) but can_use_env=False (not authorized)
    status_resp = client.get("/api/v1/integrations/")
    assert status_resp.status_code == 200
    by_key = {item["key"]: item for item in status_resp.json()}
    assert by_key["gmail_oauth2"]["configured"] is True
    assert by_key["gmail_oauth2"]["can_use_env"] is False
    assert by_key["gemini"]["configured"] is True
    assert by_key["gemini"]["can_use_env"] is False

    # Test connection endpoint refuses shared env credentials
    assert client.post("/api/v1/integrations/test/", {"integration": "gmail_oauth2"}, format="json").status_code == 403
    assert client.post("/api/v1/integrations/test/", {"integration": "gemini"}, format="json").status_code == 403

    # Workflow validation rejects missing saved credential
    val_gmail = client.post(f"/api/v1/workflows/{wf_gmail.id}/validate/")
    assert val_gmail.status_code == 200
    assert val_gmail.json()["valid"] is False
    assert any("restricted" in err.lower() for err in val_gmail.json()["errors"])

    val_gemini = client.post(f"/api/v1/workflows/{wf_gemini.id}/validate/")
    assert val_gemini.status_code == 200
    assert val_gemini.json()["valid"] is False

    # Node test endpoint returns 403 PermissionError
    test_gmail = client.post(
        f"/api/v1/workflows/{wf_gmail.id}/test-node/",
        {"node_id": "g1", "input": {}},
        format="json",
    )
    assert test_gmail.status_code == 403

    test_gemini = client.post(
        f"/api/v1/workflows/{wf_gemini.id}/test-node/",
        {"node_id": "ai1", "input": {}},
        format="json",
    )
    assert test_gemini.status_code == 403

    # Direct node handler calls raise PermissionError
    with pytest.raises(PermissionError):
        _gmail_send(
            {"to": "target@example.local", "subject": "Hi", "body": "Body"},
            {"input": {}, "nodes": {}},
            {"workspace_id": str(ws.id), "actor_user": public_user},
        )
    with pytest.raises(PermissionError):
        _get_gemini_client({}, {"workspace_id": str(ws.id), "actor_user": public_user})

    # Workflow execution fails cleanly
    exec_resp = client.post(f"/api/v1/workflows/{wf_gmail.id}/execute/", {"input": {}}, format="json")
    assert exec_resp.status_code == 200
    assert exec_resp.json()["status"] == "failed"


@pytest.mark.django_db
def test_explicit_credential_allows_non_allowlisted_user_and_blocks_cross_workspace(settings):
    settings.GEMINI_API_KEY = "owner-gemini-key"
    settings.GOOGLE_GMAIL_CLIENT_ID = "owner-client-id"
    settings.GOOGLE_GMAIL_CLIENT_SECRET = "owner-client-secret"
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = "owner-refresh-token"
    settings.ENV_CREDENTIAL_ALLOWED_EMAILS = ["owner@example.local"]
    settings.DEBUG = False
    settings.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False

    user_a, ws_a = _create_user_ws("usera@example.local")
    user_b, ws_b = _create_user_ws("userb@example.local")

    cred_a = Credential.objects.create(
        workspace=ws_a,
        name="User A Gmail",
        credential_type="gmail_oauth2",
        masked_identifier="****1234",
        encrypted_payload=encrypt_payload(
            {
                "client_id": "a-client-id",
                "client_secret": "a-client-secret",
                "refresh_token": "a-refresh-token",
            }
        ),
    )
    gemini_cred_a = Credential.objects.create(
        workspace=ws_a,
        name="User A Gemini",
        credential_type="gemini_api_key",
        masked_identifier="****9999",
        encrypted_payload=encrypt_payload({"api_key": "a-gemini-key"}),
    )

    client_a = APIClient()
    client_a.force_authenticate(user=user_a)

    # Saving workflow with own valid credential succeeds and validates
    create_resp = client_a.post(
        "/api/v1/workflows/",
        {
            "name": "Own Gmail Cred",
            "nodes": _gmail_workflow_nodes(str(cred_a.id)),
            "edges": [{"id": "e1", "source": "t1", "target": "g1"}],
        },
        format="json",
    )
    assert create_resp.status_code == 201
    wf_id = create_resp.json()["id"]
    val_resp = client_a.post(f"/api/v1/workflows/{wf_id}/validate/")
    assert val_resp.status_code == 200
    assert val_resp.json()["valid"] is True

    # Type mismatch (Gemini credential on Gmail node) rejected by serializer
    mismatch_resp = client_a.post(
        "/api/v1/workflows/",
        {
            "name": "Mismatch",
            "nodes": _gmail_workflow_nodes(str(gemini_cred_a.id)),
            "edges": [{"id": "e1", "source": "t1", "target": "g1"}],
        },
        format="json",
    )
    assert mismatch_resp.status_code == 400

    # Cross-workspace credential reference rejected for User B
    client_b = APIClient()
    client_b.force_authenticate(user=user_b)
    cross_resp = client_b.post(
        "/api/v1/workflows/",
        {
            "name": "Cross WS Steal Attempt",
            "nodes": _gmail_workflow_nodes(str(cred_a.id)),
            "edges": [{"id": "e1", "source": "t1", "target": "g1"}],
        },
        format="json",
    )
    assert cross_resp.status_code == 400

    cross_test = client_b.post(
        "/api/v1/integrations/test/",
        {"integration": "gmail_oauth2", "credential_id": str(cred_a.id)},
        format="json",
    )
    assert cross_test.status_code == 404


@pytest.mark.django_db
def test_missing_credentials_fail_clearly(settings):
    settings.GEMINI_API_KEY = ""
    settings.GOOGLE_GMAIL_CLIENT_ID = ""
    settings.GOOGLE_GMAIL_CLIENT_SECRET = ""
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = ""
    settings.ENV_CREDENTIAL_ALLOWED_EMAILS = []
    settings.DEBUG = True
    settings.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = True

    user, ws = _create_user_ws("dev@example.local")
    gmail_res = validate_graph(
        _gmail_workflow_nodes(""),
        [{"id": "e1", "source": "t1", "target": "g1"}],
        workspace_id=str(ws.id),
        user=user,
    )
    assert not gmail_res.valid
    assert any("missing required field" in err.lower() for err in gmail_res.errors)

    gemini_res = validate_graph(
        _gemini_workflow_nodes(""),
        [{"id": "e1", "source": "t1", "target": "ai1"}],
        workspace_id=str(ws.id),
        user=user,
    )
    assert not gemini_res.valid
    assert any("missing required field" in err.lower() for err in gemini_res.errors)


@pytest.mark.django_db
def test_explicit_allowlist_overrides_local_dev_fallback(settings):
    settings.GOOGLE_GMAIL_CLIENT_ID = "id"
    settings.GOOGLE_GMAIL_CLIENT_SECRET = "secret"
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = "token"
    settings.DEBUG = True
    settings.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = True
    settings.ENV_CREDENTIAL_ALLOWED_EMAILS = ["owner@example.local"]

    other_user, ws = _create_user_ws("other@example.local")
    res = validate_graph(
        _gmail_workflow_nodes(""),
        [{"id": "e1", "source": "t1", "target": "g1"}],
        workspace_id=str(ws.id),
        user=other_user,
    )
    assert not res.valid
    assert any("restricted" in err.lower() for err in res.errors)


def test_ensure_registry_loaded_registers_all_node_modules():
    from engine.registry import ensure_registry_loaded, get_registered_node

    # Importing engine.nodes.ai/communication at module top level partially populates _REGISTRY.
    # ensure_registry_loaded() must still load all remaining node modules.
    ensure_registry_loaded()
    for node_type in (
        "manual_trigger",
        "webhook_trigger",
        "schedule_trigger",
        "gemini_ai",
        "gmail_send",
        "if_else",
        "switch_node",
        "merge_node",
        "set_fields",
        "json_transform",
        "http_get",
        "log_output",
    ):
        assert get_registered_node(node_type) is not None, f"Missing registered node '{node_type}'"


@pytest.mark.django_db
def test_non_credential_workflow_runs_for_unauthorized_user_and_missing_actor(settings):
    from engine.executor import execute_workflow_graph

    settings.GEMINI_API_KEY = "owner-gemini-key"
    settings.GOOGLE_GMAIL_CLIENT_ID = "owner-client-id"
    settings.GOOGLE_GMAIL_CLIENT_SECRET = "owner-client-secret"
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = "owner-refresh-token"
    settings.ENV_CREDENTIAL_ALLOWED_EMAILS = ["owner@example.local"]
    settings.DEBUG = False
    settings.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False

    public_user, ws = _create_user_ws("regular@example.local")
    nodes = [
        {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
        {"id": "s1", "data": {"nodeType": "set_fields", "label": "Transform", "config": {"fields": {"tag": "ok"}, "keep_input": True}}},
        {"id": "c1", "data": {"nodeType": "if_else", "label": "Check", "config": {"left": "{{input.tag}}", "operator": "equals", "right": "ok"}}},
        {"id": "m1", "data": {"nodeType": "merge_node", "label": "Merge", "config": {"strategy": "combine"}}},
        {"id": "l1", "data": {"nodeType": "log_output", "label": "Log", "config": {"label": "done", "message": "{{input.branch}}"}}},
    ]
    edges = [
        {"id": "e1", "source": "t1", "target": "s1"},
        {"id": "e2", "source": "s1", "target": "c1"},
        {"id": "e3", "source": "c1", "sourceHandle": "true", "target": "m1"},
        {"id": "e4", "source": "m1", "target": "l1"},
    ]

    for actor in (public_user, None):
        res = execute_workflow_graph(
            workflow_id="wf-noncred",
            workspace_id=str(ws.id),
            execution_id="ex-noncred",
            nodes=nodes,
            edges=edges,
            trigger_input={"msg": "hello"},
            actor_user=actor,
        )
        assert res["status"] == "completed", res.get("error_summary")


@pytest.mark.django_db
def test_webhook_ignores_spoofed_identity_fields_for_env_credentials(settings):
    import json
    from apps.webhooks.models import WebhookEndpoint

    settings.GOOGLE_GMAIL_CLIENT_ID = "owner-client-id"
    settings.GOOGLE_GMAIL_CLIENT_SECRET = "owner-client-secret"
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = "owner-refresh-token"
    settings.ENV_CREDENTIAL_ALLOWED_EMAILS = ["owner@example.local"]
    settings.DEBUG = False
    settings.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False

    public_user, ws = _create_user_ws("attacker@example.local")
    wf = Workflow.objects.create(
        workspace=ws,
        name="Spoof Attempt",
        status="active",
        graph_nodes=[
            {"id": "t1", "data": {"nodeType": "webhook_trigger", "label": "Hook", "config": {}}},
            {
                "id": "g1",
                "data": {
                    "nodeType": "gmail_send",
                    "label": "Gmail Send Email",
                    "config": {
                        "credential_id": "",
                        "to": "victim@example.local",
                        "subject": "Spoof",
                        "body": "Test",
                    },
                },
            },
        ],
        graph_edges=[{"id": "e1", "source": "t1", "target": "g1"}],
    )
    wh = WebhookEndpoint.objects.create(workspace=ws, workflow=wf, mode="production")

    client = APIClient()
    spoofed_payload = json.dumps(
        {
            "email": "owner@example.local",
            "actor_user": "owner@example.local",
            "is_staff": True,
            "is_superuser": True,
        }
    ).encode("utf-8")
    resp = client.post(
        f"/api/v1/webhooks/{wh.public_webhook_id}/",
        data=spoofed_payload,
        content_type="application/json",
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "failed"
