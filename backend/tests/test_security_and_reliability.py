"""Comprehensive security & reliability tests for FlowCraft AI production-readiness upgrade.

Mocks external Gemini, Gmail, and Redis calls so tests never send real emails or consume API quota.
"""

from __future__ import annotations

import json
import sys
import time
import types
from datetime import timedelta
from unittest.mock import MagicMock, patch

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.common.email_validation import validate_email_address, validate_header_text
from apps.common.security import encrypt_payload
from apps.executions.models import WorkflowExecution
from apps.executions.services import (
    claim_execution,
    execute_existing_record,
    resolve_execution_actor,
    run_workflow_execution,
)
from apps.integrations.services import normalize_gemini_model
from apps.schedules.models import Schedule
from apps.schedules.tasks import MISSED_RUN_GRACE_SECONDS, dispatch_due_schedules
from apps.schedules.views import ScheduleSerializer
from apps.webhooks.models import WebhookEndpoint
from apps.webhooks.views import SECRET_ROTATION_GRACE_SECONDS, compute_webhook_signature
from apps.workflows.models import Workflow
from apps.workspaces.models import Workspace, WorkspaceMembership
from config import env as config_env
from engine.nodes import ai as ai_nodes
from engine.nodes.communication import _gmail_send


def _make_user_ws(email: str, *, is_staff: bool = False):
    user = User.objects.create_user(
        email=email,
        password="StrongPassword123!",
        is_staff=is_staff,
    )
    ws = Workspace.objects.create(name=f"{email} WS", owner=user)
    WorkspaceMembership.objects.create(workspace=ws, user=user, role="owner")
    return user, ws


def _simple_workflow(ws: Workspace, *, name: str = "Simple WF", status: str = "active") -> Workflow:
    return Workflow.objects.create(
        workspace=ws,
        name=name,
        status=status,
        graph_nodes=[
            {"id": "t1", "data": {"nodeType": "manual_trigger", "label": "Start", "config": {}}},
            {
                "id": "l1",
                "data": {
                    "nodeType": "log_output",
                    "label": "Log",
                    "config": {"label": "out", "message": "ok"},
                },
            },
        ],
        graph_edges=[{"id": "e1", "source": "t1", "target": "l1"}],
    )


# 1. Permanent .env loading & Redis broker enforcement
def test_env_loading_cwd_independent_and_preserves_os_env(tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text("FLOWCRAFT_TEST_A=from_dotenv\nFLOWCRAFT_TEST_B=from_dotenv\n", encoding="utf-8")

    monkeypatch.setattr(config_env, "DOTENV_PATH", env_file)
    monkeypatch.setattr(config_env, "_DOTENV_LOADED", False)
    monkeypatch.delenv("FLOWCRAFT_SKIP_DOTENV", raising=False)
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "config.settings.local")
    monkeypatch.setenv("FLOWCRAFT_TEST_A", "from_os")
    monkeypatch.delenv("FLOWCRAFT_TEST_B", raising=False)
    monkeypatch.chdir(tmp_path.parent)

    assert config_env.load_backend_env() is True
    assert config_env.os.environ["FLOWCRAFT_TEST_A"] == "from_os"
    assert config_env.os.environ["FLOWCRAFT_TEST_B"] == "from_dotenv"


def test_env_loading_skips_production_and_flag(tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text("FLOWCRAFT_TEST_PROD=should_not_load\n", encoding="utf-8")

    monkeypatch.setattr(config_env, "DOTENV_PATH", env_file)
    monkeypatch.setattr(config_env, "_DOTENV_LOADED", False)
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "config.settings.production")
    monkeypatch.delenv("FLOWCRAFT_TEST_PROD", raising=False)

    assert config_env.load_backend_env() is False
    assert "FLOWCRAFT_TEST_PROD" not in config_env.os.environ

    monkeypatch.setattr(config_env, "_DOTENV_LOADED", False)
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "config.settings.local")
    monkeypatch.setenv("FLOWCRAFT_SKIP_DOTENV", "1")
    assert config_env.load_backend_env() is False


def test_redis_broker_enforced_in_celery_mode():
    with pytest.raises(ValueError, match="REDIS_URL"):
        config_env.resolve_execution_mode_and_broker(raw_mode="celery", redis_url="")

    with pytest.raises(ValueError, match="redis://"):
        config_env.resolve_execution_mode_and_broker(raw_mode="celery", redis_url="memory://")

    mode, broker, backend = config_env.resolve_execution_mode_and_broker(
        raw_mode="celery",
        redis_url="redis://127.0.0.1:6379/0",
    )
    assert mode == "celery"
    assert broker == "redis://127.0.0.1:6379/0"
    assert backend == "redis://127.0.0.1:6379/0"

    sync_mode, sync_broker, _ = config_env.resolve_execution_mode_and_broker(
        raw_mode="sync",
        redis_url="",
    )
    assert sync_mode == "sync"
    assert sync_broker == "memory://"


# 2. Async submission, on_commit, and broker failure handling
@pytest.mark.django_db
def test_async_submission_uses_on_commit_and_records_broker_error(settings, django_capture_on_commit_callbacks):
    settings.EXECUTION_MODE = "celery"
    user, ws = _make_user_ws("async@example.local")
    wf = _simple_workflow(ws)

    fake_result = MagicMock(id="celery-task-123")
    with patch("apps.executions.tasks.execute_workflow_task.delay", return_value=fake_result) as delay_mock:
        with django_capture_on_commit_callbacks(execute=True) as callbacks:
            execution = run_workflow_execution(workflow=wf, trigger_type="manual", actor_user=user)
        assert len(callbacks) == 1
        delay_mock.assert_called_once_with(str(execution.id))

    execution.refresh_from_db()
    assert execution.status == "pending"
    assert execution.celery_task_id == "celery-task-123"
    assert execution.initiated_by_id == user.id
    assert execution.actor_type == "user"
    assert execution.actor_email_snapshot == user.email

    with patch("apps.executions.tasks.execute_workflow_task.delay", side_effect=RuntimeError("Redis down")):
        with django_capture_on_commit_callbacks(execute=True):
            failed_exec = run_workflow_execution(workflow=wf, trigger_type="manual", actor_user=user)

    failed_exec.refresh_from_db()
    assert failed_exec.status == "failed"
    assert "Redis/Celery broker" in (failed_exec.error_summary or "")


# 3. Execution actor identity, deleted/inactive/revoked user fail-closed
@pytest.mark.django_db
def test_execution_actor_fails_closed_when_user_deleted_inactive_or_removed():
    owner, ws = _make_user_ws("owner@example.local")
    member = User.objects.create_user(email="member@example.local", password="StrongPassword123!")
    membership = WorkspaceMembership.objects.create(workspace=ws, user=member, role="editor")
    wf = _simple_workflow(ws)

    exec_deleted = WorkflowExecution.objects.create(
        workspace=ws,
        workflow=wf,
        workflow_name=wf.name,
        trigger_type="manual",
        actor_type="user",
        initiated_by=None,
    )
    with pytest.raises(PermissionError, match="deleted"):
        resolve_execution_actor(exec_deleted)

    exec_member = WorkflowExecution.objects.create(
        workspace=ws,
        workflow=wf,
        workflow_name=wf.name,
        trigger_type="manual",
        actor_type="user",
        initiated_by=member,
    )
    assert resolve_execution_actor(exec_member).id == member.id

    # Revoke workspace membership -> must fail closed instead of falling back to owner
    membership.delete()
    with pytest.raises(PermissionError, match="no longer has access"):
        resolve_execution_actor(exec_member)

    # Deactivate user -> must fail closed
    WorkspaceMembership.objects.create(workspace=ws, user=member, role="editor")
    member.is_active = False
    member.save(update_fields=["is_active"])
    exec_member.refresh_from_db()
    with pytest.raises(PermissionError, match="inactive"):
        resolve_execution_actor(exec_member)

    # Existing owner still succeeds
    exec_owner = WorkflowExecution.objects.create(
        workspace=ws,
        workflow=wf,
        workflow_name=wf.name,
        trigger_type="manual",
        actor_type="user",
        initiated_by=owner,
    )
    assert resolve_execution_actor(exec_owner).id == owner.id


# 4. Unauthorized env credential access
@pytest.mark.django_db
def test_non_staff_user_blocked_from_shared_gemini_env_credentials(settings):
    settings.GEMINI_API_KEY = "AIza-fake-test-key-never-real"
    user, ws = _make_user_ws("regular@example.local", is_staff=False)

    with pytest.raises(PermissionError, match="not authorized"):
        ai_nodes._get_gemini_client({}, {"workspace_id": str(ws.id), "actor_user": user})


# 5. Workspace isolation & atomic cancellation
@pytest.mark.django_db
def test_workspace_isolation_and_safe_cancellation():
    u1, ws1 = _make_user_ws("iso1@example.local")
    u2, _ws2 = _make_user_ws("iso2@example.local")
    wf1 = _simple_workflow(ws1)

    ex = WorkflowExecution.objects.create(
        workspace=ws1,
        workflow=wf1,
        workflow_name=wf1.name,
        trigger_type="manual",
        status="pending",
        initiated_by=u1,
        actor_type="user",
    )

    c2 = APIClient()
    c2.force_authenticate(user=u2)
    assert c2.get(f"/api/v1/executions/{ex.id}/").status_code == 404
    assert c2.post(f"/api/v1/executions/{ex.id}/cancel/").status_code == 404

    c1 = APIClient()
    c1.force_authenticate(user=u1)
    cancel_resp = c1.post(f"/api/v1/executions/{ex.id}/cancel/")
    assert cancel_resp.status_code == 200
    ex.refresh_from_db()
    assert ex.status == "cancelled"

    # Attempting to execute a cancelled execution must not overwrite terminal status
    after = execute_existing_record(ex, actor_user=u1)
    assert after.status == "cancelled"


# 6. Duplicate delivery atomic claiming
@pytest.mark.django_db
def test_claim_execution_prevents_duplicate_runs():
    user, ws = _make_user_ws("claim@example.local")
    wf = _simple_workflow(ws)
    ex = WorkflowExecution.objects.create(
        workspace=ws,
        workflow=wf,
        workflow_name=wf.name,
        trigger_type="manual",
        status="pending",
        initiated_by=user,
        actor_type="user",
    )

    assert claim_execution(ex, worker_name="worker-1") is True
    assert claim_execution(ex, worker_name="worker-2") is False

    # Re-running execute_existing_record on already-running record skips without re-executing
    with patch("apps.executions.services.execute_workflow_graph") as mock_graph:
        execute_existing_record(ex, actor_user=user)
        mock_graph.assert_not_called()


# 7. Gmail recipient & header validation
def test_gmail_recipient_and_header_validation_rejects_bad_inputs(settings):
    settings.GOOGLE_GMAIL_CLIENT_ID = "cid"
    settings.GOOGLE_GMAIL_CLIENT_SECRET = "csec"
    settings.GOOGLE_GMAIL_REFRESH_TOKEN = "rtok"

    bad_recipients = [
        "",
        "   ",
        "{{input.missing_email}}",
        "not-an-email",
        "a@example.com, b@example.com",
        "a@example.com; b@example.com",
        "Alice <alice@example.com>",
        "alice@example.com\r\nBcc: evil@example.com",
    ]
    for bad in bad_recipients:
        with pytest.raises(ValueError):
            validate_email_address(bad)

    assert validate_email_address("alice@example.com") == "alice@example.com"
    assert validate_email_address("{{input.email}}", allow_template=True) == "{{input.email}}"

    with pytest.raises(ValueError):
        validate_header_text("Hello\r\nInjected: 1", "Subject")

    with pytest.raises(ValueError):
        _gmail_send(
            {"to": "bad\nemail@example.com", "subject": "Hi", "body": "Body"},
            {"input": {}},
            {"workspace_id": "00000000-0000-0000-0000-000000000000"},
        )


# 8. Webhook HMAC prefix, timestamp replay protection & secret rotation grace window
@pytest.mark.django_db
def test_webhook_prefix_timestamp_replay_and_secret_rotation():
    user, ws = _make_user_ws("whsec@example.local")
    wf = _simple_workflow(ws)
    old_secret = "old-secret-value-123456"
    new_secret = "new-secret-value-789012"
    wh = WebhookEndpoint.objects.create(
        workspace=ws,
        workflow=wf,
        mode="production",
        encrypted_secret=encrypt_payload({"secret": old_secret}),
        require_timestamp=True,
        max_timestamp_skew_seconds=300,
    )

    client = APIClient()
    body = json.dumps({"event": "ping"}).encode("utf-8")
    url = f"/api/v1/webhooks/{wh.public_webhook_id}/"

    # Missing timestamp rejected when require_timestamp=True
    sig_no_ts = "sha256=" + compute_webhook_signature(old_secret, body)
    assert client.post(url, data=body, content_type="application/json", HTTP_X_FLOWCRAFT_SIGNATURE=sig_no_ts).status_code == 401

    # Stale timestamp rejected (replay protection)
    stale_ts = str(int(time.time()) - 900)
    stale_sig = "sha256=" + compute_webhook_signature(old_secret, body, timestamp=stale_ts)
    stale_resp = client.post(
        url,
        data=body,
        content_type="application/json",
        HTTP_X_FLOWCRAFT_SIGNATURE=stale_sig,
        HTTP_X_FLOWCRAFT_TIMESTAMP=stale_ts,
    )
    assert stale_resp.status_code == 401

    # Rotate secret via authenticated API
    auth_client = APIClient()
    auth_client.force_authenticate(user=user)
    rot = auth_client.post(f"/api/v1/webhooks/{wh.id}/rotate-secret/", {"secret": new_secret}, format="json")
    assert rot.status_code == 200
    assert rot.json()["secret"] == new_secret

    # Old secret accepted within grace window
    fresh_ts = str(int(time.time()))
    old_sig = "sha256=" + compute_webhook_signature(old_secret, body, timestamp=fresh_ts)
    ok_old = client.post(
        url,
        data=body,
        content_type="application/json",
        HTTP_X_FLOWCRAFT_SIGNATURE=old_sig,
        HTTP_X_FLOWCRAFT_TIMESTAMP=fresh_ts,
        HTTP_X_IDEMPOTENCY_KEY="rot-old-1",
    )
    assert ok_old.status_code == 200

    # New secret accepted with sha256= prefix
    new_sig = "sha256=" + compute_webhook_signature(new_secret, body, timestamp=fresh_ts)
    ok_new = client.post(
        url,
        data=body,
        content_type="application/json",
        HTTP_X_FLOWCRAFT_SIGNATURE=new_sig,
        HTTP_X_FLOWCRAFT_TIMESTAMP=fresh_ts,
        HTTP_X_IDEMPOTENCY_KEY="rot-new-1",
    )
    assert ok_new.status_code == 200

    # Expire rotation grace window -> old secret rejected
    WebhookEndpoint.objects.filter(pk=wh.pk).update(
        secret_rotated_at=timezone.now() - timedelta(seconds=SECRET_ROTATION_GRACE_SECONDS + 10)
    )
    expired_old = client.post(
        url,
        data=body,
        content_type="application/json",
        HTTP_X_FLOWCRAFT_SIGNATURE=old_sig,
        HTTP_X_FLOWCRAFT_TIMESTAMP=fresh_ts,
    )
    assert expired_old.status_code == 401


# 9. Schedule dispatch, sync guard, cron validation, missed-run policy & concurrency
@pytest.mark.django_db
def test_schedule_validation_sync_guard_and_missed_run_policy(settings):
    user, ws = _make_user_ws("sched@example.local")
    wf = _simple_workflow(ws)

    bad_ser = ScheduleSerializer(
        data={"workflow_id": str(wf.id), "cron_expression": "bad cron", "timezone": "Asia/Kolkata"}
    )
    assert not bad_ser.is_valid()
    assert "cron_expression" in bad_ser.errors

    bad_tz = ScheduleSerializer(
        data={"workflow_id": str(wf.id), "cron_expression": "*/5 * * * *", "timezone": "Mars/Olympus"}
    )
    assert not bad_tz.is_valid()
    assert "timezone" in bad_tz.errors

    due_old = timezone.now() - timedelta(seconds=MISSED_RUN_GRACE_SECONDS + 60)
    sched_skip = Schedule.objects.create(
        workspace=ws,
        workflow=wf,
        created_by=user,
        cron_expression="*/5 * * * *",
        timezone="Asia/Kolkata",
        is_enabled=True,
        missed_run_policy="skip",
        next_run_at=due_old,
    )

    # Disabled completely in sync mode
    settings.EXECUTION_MODE = "sync"
    assert dispatch_due_schedules() == 0

    # In celery mode, missed slot with skip policy marks skipped without executing
    settings.EXECUTION_MODE = "celery"
    with patch("apps.schedules.tasks.run_workflow_execution") as mock_run:
        assert dispatch_due_schedules() == 0
        mock_run.assert_not_called()
    sched_skip.refresh_from_db()
    assert sched_skip.last_status == "skipped"
    assert sched_skip.next_run_at > timezone.now()

    # With run_once policy, dispatches once and propagates created_by actor
    sched_run = Schedule.objects.create(
        workspace=ws,
        workflow=wf,
        created_by=user,
        cron_expression="*/5 * * * *",
        timezone="Asia/Kolkata",
        is_enabled=True,
        missed_run_policy="run_once",
        next_run_at=due_old,
    )
    fake_exec = WorkflowExecution.objects.create(
        workspace=ws, workflow=wf, workflow_name=wf.name, trigger_type="schedule", initiated_by=user, actor_type="schedule"
    )
    with patch("apps.schedules.tasks.run_workflow_execution", return_value=fake_exec) as mock_run:
        assert dispatch_due_schedules() == 1
        assert dispatch_due_schedules() == 0  # atomic claim prevents second dispatch
        assert mock_run.call_args.kwargs["actor_user"].id == user.id
        assert mock_run.call_args.kwargs["actor_type"] == "schedule"
    sched_run.refresh_from_db()
    assert sched_run.last_status == "dispatched"
    assert str(sched_run.last_execution_id) == str(fake_exec.id)


# 10. Gemini normalization & HTTP 429 non-retryable error
def test_gemini_normalization_and_429_non_retryable(settings, monkeypatch):
    settings.GEMINI_API_KEY = "AIza-fake-test-key"
    settings.GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"

    assert normalize_gemini_model("") == "gemini-3.5-flash-lite"
    assert normalize_gemini_model("models/gemini-3.5-flash-lite") == "gemini-3.5-flash-lite"

    google_mod = types.ModuleType("google")
    genai_mod = types.ModuleType("google.genai")
    types_mod = types.ModuleType("google.genai.types")

    class FakeGenConfig:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    class FakeHttpOptions:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    types_mod.GenerateContentConfig = FakeGenConfig
    types_mod.HttpOptions = FakeHttpOptions
    genai_mod.types = types_mod
    google_mod.genai = genai_mod
    monkeypatch.setitem(sys.modules, "google", google_mod)
    monkeypatch.setitem(sys.modules, "google.genai", genai_mod)
    monkeypatch.setitem(sys.modules, "google.genai.types", types_mod)

    class QuotaError(Exception):
        code = 429

    fake_client = MagicMock()
    fake_client.models.generate_content.side_effect = QuotaError("RESOURCE_EXHAUSTED")
    with patch("engine.nodes.ai._get_gemini_client", return_value=fake_client):
        with pytest.raises(ai_nodes.GeminiNonRetryableError) as exc_info:
            ai_nodes._call_gemini({}, {}, {"workspace_id": "w1"}, prompt="hi")
        assert exc_info.value.retryable is False


# 11. /api/health/ and authenticated /api/v1/system/diagnostics/
@pytest.mark.django_db
def test_health_and_diagnostics_endpoints_expose_zero_secrets(settings):
    settings.EXECUTION_MODE = "celery"
    settings.REDIS_URL = "redis://secret-user:supersecret@127.0.0.1:6379/0"
    settings.GEMINI_API_KEY = "AIza-super-secret-value"

    client = APIClient()
    with patch("apps.common.views.check_redis_connectivity", return_value=(False, "unreachable")):
        health = client.get("/api/health/")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "degraded"
    assert body["redis_configured"] is True
    assert body["redis_connected"] is False
    assert "supersecret" not in health.content.decode("utf-8")
    assert "AIza-super-secret-value" not in health.content.decode("utf-8")

    # Diagnostics requires authentication
    assert client.get("/api/v1/system/diagnostics/").status_code == 401

    user, _ws = _make_user_ws("diag@example.local")
    client.force_authenticate(user=user)
    with patch("apps.common.views.check_redis_connectivity", return_value=(False, "unreachable")):
        diag = client.get("/api/v1/system/diagnostics/")
    assert diag.status_code == 200
    dbody = diag.json()
    assert dbody["execution_mode"] == "celery"
    assert dbody["redis_connected"] is False
    assert dbody["scheduler_supported"] is False
    assert "supersecret" not in diag.content.decode("utf-8")
