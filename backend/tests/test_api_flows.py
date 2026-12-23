import hashlib
import hmac
import json
import pytest
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.webhooks.models import WebhookEndpoint
from apps.workflows.models import Workflow
from apps.workspaces.models import Workspace, WorkspaceMembership


@pytest.mark.django_db
def test_workspace_isolation_blocks_cross_user_access():
    u1 = User.objects.create_user(email="a@example.local", password="StrongPassword123!")
    ws1 = Workspace.objects.create(name="WS A", owner=u1)
    WorkspaceMembership.objects.create(workspace=ws1, user=u1, role="owner")
    wf1 = Workflow.objects.create(workspace=ws1, name="Private A", graph_nodes=[], graph_edges=[])

    u2 = User.objects.create_user(email="b@example.local", password="StrongPassword123!")
    ws2 = Workspace.objects.create(name="WS B", owner=u2)
    WorkspaceMembership.objects.create(workspace=ws2, user=u2, role="owner")

    client = APIClient()
    client.force_authenticate(user=u2)
    resp = client.get(f"/api/v1/workflows/{wf1.id}/")
    assert resp.status_code == 404


@pytest.mark.django_db
def test_webhook_hmac_and_idempotency():
    u = User.objects.create_user(email="wh@example.local", password="StrongPassword123!")
    ws = Workspace.objects.create(name="WS WH", owner=u)
    WorkspaceMembership.objects.create(workspace=ws, user=u, role="owner")
    wf = Workflow.objects.create(
        workspace=ws,
        name="Webhook Test",
        status="active",
        graph_nodes=[
            {"id": "t1", "data": {"nodeType": "webhook_trigger", "label": "Hook", "config": {}}},
            {"id": "l1", "data": {"nodeType": "log_output", "label": "Log", "config": {"label": "out", "message": "{{input.msg}}"}}},
        ],
        graph_edges=[{"id": "e1", "source": "t1", "target": "l1"}],
    )
    from apps.common.security import encrypt_payload
    secret = "test-hook-secret"
    wh = WebhookEndpoint.objects.create(
        workspace=ws,
        workflow=wf,
        mode="production",
        encrypted_secret=encrypt_payload({"secret": secret}),
    )

    client = APIClient()
    body = json.dumps({"msg": "hello"}).encode("utf-8")

    # Bad signature rejected
    bad = client.post(
        f"/api/v1/webhooks/{wh.public_webhook_id}/",
        data=body,
        content_type="application/json",
        HTTP_X_FLOWCRAFT_SIGNATURE="bad",
    )
    assert bad.status_code == 401

    # Valid signature executes workflow
    sig = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    ok = client.post(
        f"/api/v1/webhooks/{wh.public_webhook_id}/",
        data=body,
        content_type="application/json",
        HTTP_X_FLOWCRAFT_SIGNATURE=sig,
        HTTP_IDEMPOTENCY_KEY="evt-1",
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "completed"

    # Duplicate event ignored cleanly
    dup = client.post(
        f"/api/v1/webhooks/{wh.public_webhook_id}/",
        data=body,
        content_type="application/json",
        HTTP_X_FLOWCRAFT_SIGNATURE=sig,
        HTTP_IDEMPOTENCY_KEY="evt-1",
    )
    assert dup.status_code == 200
    assert dup.json()["status"] == "duplicate_ignored"
