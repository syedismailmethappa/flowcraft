"""Tests for Zero-Cost Hybrid Cloud deployment (Render + Neon + Cloudflare Pages + cron-job.org)."""

from __future__ import annotations

import importlib
import sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
from django.core.exceptions import ImproperlyConfigured
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.executions.models import WorkflowExecution
from apps.schedules.models import Schedule
from apps.schedules.views import ScheduleSerializer, compute_next_run
from apps.workflows.models import Workflow
from apps.workspaces.models import Workspace, WorkspaceMembership

_EXT_SECRET = "super-secret-external-scheduler-token-123456"
_REPO_ROOT = Path(__file__).resolve().parents[2]


def _reload_prod(monkeypatch, env_vars: dict[str, str]):
    for key in (
        "DJANGO_SECRET_KEY",
        "FIELD_ENCRYPTION_KEY",
        "DATABASE_URL",
        "DATABASE_PRIVATE_URL",
        "DATABASE_URL_UNPOOLED",
        "DB_SSL_REQUIRE",
        "DB_CONN_MAX_AGE",
        "DJANGO_ALLOWED_HOSTS",
        "FRONTEND_URL",
        "CORS_ALLOWED_ORIGINS",
        "CSRF_TRUSTED_ORIGINS",
        "REDIS_URL",
        "REDIS_PRIVATE_URL",
        "EXECUTION_MODE",
        "SCHEDULER_MODE",
        "EXTERNAL_SCHEDULER_SECRET",
        "EXTERNAL_SCHEDULER_MAX_PER_REQUEST",
        "SECURE_SSL_REDIRECT",
        "COOKIE_SECURE",
        "RENDER_EXTERNAL_HOSTNAME",
        "RAILWAY_PUBLIC_DOMAIN",
        "RAILWAY_PRIVATE_DOMAIN",
        "RAILWAY_ENVIRONMENT",
        "RAILWAY_PROJECT_ID",
        "FLOWCRAFT_SKIP_DOTENV",
    ):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("FLOWCRAFT_SKIP_DOTENV", "1")
    for k, v in env_vars.items():
        monkeypatch.setenv(k, v)

    for mod_name in ("config.settings.base", "config.settings.production"):
        sys.modules.pop(mod_name, None)

    return importlib.import_module("config.settings.production")


def _make_active_workflow(email: str = "sched@example.local"):
    user = User.objects.create_user(email=email, password="StrongPassword123!")
    ws = Workspace.objects.create(name=f"WS {email}", owner=user)
    WorkspaceMembership.objects.create(workspace=ws, user=user, role="owner")
    wf = Workflow.objects.create(
        workspace=ws,
        name="Scheduled Sync Workflow",
        status="active",
        graph_nodes=[
            {"id": "t1", "data": {"nodeType": "schedule_trigger", "label": "Cron", "config": {}}},
            {"id": "l1", "data": {"nodeType": "log_output", "label": "Log", "config": {"label": "out", "message": "ok"}}},
        ],
        graph_edges=[{"id": "e1", "source": "t1", "target": "l1"}],
    )
    return user, ws, wf


def test_neon_pooler_production_settings(monkeypatch):
    prod = _reload_prod(
        monkeypatch,
        {
            "DJANGO_SECRET_KEY": "hybrid-test-secret-key-not-real-1234567890",
            "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "DATABASE_URL": "postgresql://neondb_owner:pw@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
            "EXECUTION_MODE": "sync",
            "SCHEDULER_MODE": "external",
            "EXTERNAL_SCHEDULER_SECRET": _EXT_SECRET,
            "RENDER_EXTERNAL_HOSTNAME": "flowcraft-api.onrender.com",
            "FRONTEND_URL": "https://flowcraft-ai.pages.dev",
        },
    )
    assert prod.DB_SSL_REQUIRE is True
    assert prod.DATABASES["default"]["CONN_MAX_AGE"] == 0
    assert prod.DATABASES["default"]["CONN_HEALTH_CHECKS"] is True
    assert prod.DATABASES["default"].get("DISABLE_SERVER_SIDE_CURSORS") is True
    assert prod.SCHEDULER_MODE == "external"
    assert prod.EXECUTION_MODE == "sync"
    assert "flowcraft-api.onrender.com" in prod.ALLOWED_HOSTS
    assert "https://flowcraft-api.onrender.com" in prod.CSRF_TRUSTED_ORIGINS
    assert "https://flowcraft-ai.pages.dev" in prod.CORS_ALLOWED_ORIGINS
    assert "https://flowcraft-ai.pages.dev" in prod.CSRF_TRUSTED_ORIGINS


def test_neon_direct_production_settings(monkeypatch):
    prod = _reload_prod(
        monkeypatch,
        {
            "DJANGO_SECRET_KEY": "hybrid-test-secret-key-not-real-1234567890",
            "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "DATABASE_URL": "postgresql://neondb_owner:pw@ep-cool.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
            "EXECUTION_MODE": "sync",
            "SCHEDULER_MODE": "disabled",
            "DJANGO_ALLOWED_HOSTS": "flowcraft-api.onrender.com",
        },
    )
    assert prod.DB_SSL_REQUIRE is True
    assert prod.DATABASES["default"]["CONN_MAX_AGE"] == 300
    assert prod.DATABASES["default"]["CONN_HEALTH_CHECKS"] is True
    assert prod.DATABASES["default"].get("DISABLE_SERVER_SIDE_CURSORS") is not True


def test_production_rejects_celery_scheduler_with_sync_execution(monkeypatch):
    with pytest.raises(ImproperlyConfigured, match="SCHEDULER_MODE=celery requires EXECUTION_MODE=celery"):
        _reload_prod(
            monkeypatch,
            {
                "DJANGO_SECRET_KEY": "hybrid-test-secret-key-not-real-1234567890",
                "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                "DATABASE_URL": "postgresql://neondb_owner:pw@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
                "EXECUTION_MODE": "sync",
                "SCHEDULER_MODE": "celery",
                "DJANGO_ALLOWED_HOSTS": "flowcraft-api.onrender.com",
            },
        )


def test_compute_next_run_respects_asia_kolkata_timezone():
    base_utc = datetime(2026, 6, 1, 18, 25, 0, tzinfo=ZoneInfo("UTC"))  # 23:55 IST
    nxt = compute_next_run("0 0 * * *", "Asia/Kolkata", base_dt=base_utc)
    assert nxt.astimezone(ZoneInfo("Asia/Kolkata")).hour == 0
    assert nxt.astimezone(ZoneInfo("Asia/Kolkata")).minute == 0
    assert nxt.astimezone(ZoneInfo("Asia/Kolkata")).day == 2


@pytest.mark.django_db
def test_external_scheduler_auth_and_query_secret_rejection(settings):
    settings.EXECUTION_MODE = "sync"
    settings.SCHEDULER_MODE = "external"
    settings.EXTERNAL_SCHEDULER_SECRET = _EXT_SECRET
    client = APIClient()

    # Secrets in URL query parameters are strictly rejected (400)
    resp_q = client.post(f"/api/v1/schedules/external-dispatch/?secret={_EXT_SECRET}", {}, format="json")
    assert resp_q.status_code == 400

    # Missing or wrong secret is rejected (401)
    assert client.post("/api/v1/schedules/external-dispatch/", {}, format="json").status_code == 401
    assert (
        client.post(
            "/api/v1/schedules/external-dispatch/",
            {},
            format="json",
            HTTP_X_FLOWCRAFT_SCHEDULER_SECRET="wrong-secret-value-123456",
        ).status_code
        == 401
    )

    # Invalid schedule_id UUID rejected (400)
    resp_bad_id = client.post(
        "/api/v1/schedules/external-dispatch/",
        {"schedule_id": "not-a-uuid"},
        format="json",
        HTTP_X_FLOWCRAFT_SCHEDULER_SECRET=_EXT_SECRET,
    )
    assert resp_bad_id.status_code == 400

    # Valid custom header succeeds (200)
    resp_ok = client.post(
        "/api/v1/schedules/external-dispatch/",
        {},
        format="json",
        HTTP_X_FLOWCRAFT_SCHEDULER_SECRET=_EXT_SECRET,
    )
    assert resp_ok.status_code == 200
    assert resp_ok.json()["scheduler_mode"] == "external"

    # Valid Bearer header also succeeds (200)
    resp_bearer = client.post(
        "/api/v1/schedules/external-dispatch/",
        {},
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {_EXT_SECRET}",
    )
    assert resp_bearer.status_code == 200


@pytest.mark.django_db
def test_external_scheduler_fails_closed_when_disabled_or_secret_missing(settings):
    client = APIClient()

    settings.SCHEDULER_MODE = "disabled"
    settings.EXTERNAL_SCHEDULER_SECRET = _EXT_SECRET
    resp_disabled = client.post(
        "/api/v1/schedules/external-dispatch/",
        {},
        format="json",
        HTTP_X_FLOWCRAFT_SCHEDULER_SECRET=_EXT_SECRET,
    )
    assert resp_disabled.status_code == 503

    settings.SCHEDULER_MODE = "external"
    settings.EXTERNAL_SCHEDULER_SECRET = "short"
    resp_short = client.post(
        "/api/v1/schedules/external-dispatch/",
        {},
        format="json",
        HTTP_X_FLOWCRAFT_SCHEDULER_SECRET="short",
    )
    assert resp_short.status_code == 503


@pytest.mark.django_db
def test_external_dispatch_runs_sync_prevents_duplicates_and_skips_disabled(settings):
    settings.EXECUTION_MODE = "sync"
    settings.SCHEDULER_MODE = "external"
    settings.EXTERNAL_SCHEDULER_SECRET = _EXT_SECRET
    settings.EXTERNAL_SCHEDULER_MAX_PER_REQUEST = 5

    user, ws, wf = _make_active_workflow("ext@example.local")
    due_at = timezone.now() - timedelta(seconds=10)
    enabled_sched = Schedule.objects.create(
        workspace=ws,
        workflow=wf,
        created_by=user,
        cron_expression="*/5 * * * *",
        timezone="Asia/Kolkata",
        is_enabled=True,
        next_run_at=due_at,
    )
    Schedule.objects.create(
        workspace=ws,
        workflow=wf,
        created_by=user,
        cron_expression="*/5 * * * *",
        timezone="Asia/Kolkata",
        is_enabled=False,
        next_run_at=due_at,
    )

    client = APIClient()
    first = client.post(
        "/api/v1/schedules/external-dispatch/",
        {},
        format="json",
        HTTP_X_FLOWCRAFT_SCHEDULER_SECRET=_EXT_SECRET,
    )
    assert first.status_code == 200
    body = first.json()
    assert body["dispatched"] == 1
    assert WorkflowExecution.objects.filter(workflow=wf, trigger_type="schedule").count() == 1
    enabled_sched.refresh_from_db()
    assert enabled_sched.last_status == "dispatched"
    assert enabled_sched.next_run_at > timezone.now()

    # Immediate repeat call must not execute the same slot twice.
    second = client.post(
        "/api/v1/schedules/external-dispatch/",
        {},
        format="json",
        HTTP_X_FLOWCRAFT_SCHEDULER_SECRET=_EXT_SECRET,
    )
    assert second.status_code == 200
    assert second.json()["dispatched"] == 0
    assert WorkflowExecution.objects.filter(workflow=wf, trigger_type="schedule").count() == 1


@pytest.mark.django_db
def test_schedule_serializer_and_workspace_isolation(settings):
    settings.EXECUTION_MODE = "sync"
    settings.SCHEDULER_MODE = "external"
    settings.EXTERNAL_SCHEDULER_SECRET = ""
    _, _, wf = _make_active_workflow("owner@example.local")
    ser = ScheduleSerializer(
        data={
            "workflow_id": str(wf.id),
            "cron_expression": "*/5 * * * *",
            "timezone": "Asia/Kolkata",
            "is_enabled": True,
        }
    )
    assert not ser.is_valid()
    assert "is_enabled" in ser.errors

    settings.EXTERNAL_SCHEDULER_SECRET = _EXT_SECRET
    assert ser.validate({"is_enabled": True}) == {"is_enabled": True}

    settings.SCHEDULER_MODE = "disabled"
    ser_disabled = ScheduleSerializer(
        data={
            "workflow_id": str(wf.id),
            "cron_expression": "*/5 * * * *",
            "timezone": "Asia/Kolkata",
            "is_enabled": True,
        }
    )
    assert not ser_disabled.is_valid()
    assert "is_enabled" in ser_disabled.errors

    # Cross-workspace user cannot access or toggle another workspace's schedule
    other_user = User.objects.create_user(email="other@example.local", password="StrongPassword123!")
    other_ws = Workspace.objects.create(name="WS Other", owner=other_user)
    WorkspaceMembership.objects.create(workspace=other_ws, user=other_user, role="owner")
    sched = Schedule.objects.create(
        workspace=wf.workspace,
        workflow=wf,
        cron_expression="*/5 * * * *",
        timezone="Asia/Kolkata",
        is_enabled=False,
    )
    client = APIClient()
    client.force_authenticate(user=other_user)
    assert client.get(f"/api/v1/schedules/{sched.id}/").status_code == 404


@pytest.mark.django_db
def test_health_and_diagnostics_report_external_mode_without_secrets(settings):
    settings.EXECUTION_MODE = "sync"
    settings.SCHEDULER_MODE = "external"
    settings.EXTERNAL_SCHEDULER_SECRET = _EXT_SECRET
    user, _, _ = _make_active_workflow("diag@example.local")

    client = APIClient()
    health_resp = client.get("/api/health/")
    assert health_resp.status_code == 200
    h = health_resp.json()
    assert h["scheduler_mode"] == "external"
    assert h["external_scheduler_configured"] is True
    assert _EXT_SECRET not in health_resp.content.decode("utf-8")

    client.force_authenticate(user=user)
    diag_resp = client.get("/api/v1/system/diagnostics/")
    assert diag_resp.status_code == 200
    d = diag_resp.json()
    assert d["scheduler_mode"] == "external"
    assert d["external_scheduler_configured"] is True
    assert d["celery_worker_available"] is False
    assert d["celery_worker_status"] == "disabled (sync mode)"
    assert d["scheduler_status"] == "external (configured)"
    assert _EXT_SECRET not in diag_resp.content.decode("utf-8")


def test_hybrid_deployment_config_files_exist_and_stay_free_tier():
    render_yaml = (_REPO_ROOT / "render.yaml").read_text(encoding="utf-8")
    assert "plan: free" in render_yaml
    assert "EXECUTION_MODE" in render_yaml and "sync" in render_yaml
    assert "SCHEDULER_MODE" in render_yaml and "external" in render_yaml
    assert "DATABASE_URL_UNPOOLED" in render_yaml
    assert "dockerCommand: /app/start-render.sh" in render_yaml
    assert "sh -c" not in render_yaml
    assert "type: pserv" not in render_yaml
    assert "type: redis" not in render_yaml
    assert "type: worker" not in render_yaml
    assert "type: cron" not in render_yaml

    startup_script = _REPO_ROOT / "backend" / "start-render.sh"
    assert startup_script.is_file()
    raw_script = startup_script.read_bytes()
    assert b"\r\n" not in raw_script
    script_text = raw_script.decode("utf-8")
    assert script_text.startswith("#!/bin/sh\n")
    assert "set -e" in script_text
    assert 'DATABASE_URL="$DATABASE_URL_UNPOOLED" python manage.py migrate --noinput' in script_text
    assert "python manage.py collectstatic --noinput" in script_text
    assert "python manage.py seed_templates" in script_text
    assert "exec python -m uvicorn config.asgi:application" in script_text

    dockerfile_text = (_REPO_ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")
    assert "chmod 755 /app/start-render.sh" in dockerfile_text

    # Ensure conflicting _redirects catch-all is removed (prevents Wrangler error 100324)
    assert not (_REPO_ROOT / "public" / "_redirects").exists()
    wrangler_cfg = (_REPO_ROOT / "wrangler.jsonc").read_text(encoding="utf-8")
    assert '"directory": "./dist"' in wrangler_cfg
    assert '"not_found_handling": "single-page-application"' in wrangler_cfg
    assert (_REPO_ROOT / "public" / "_headers").is_file()
    assert (_REPO_ROOT / ".env.hybrid.example").is_file()

    # Preserved alternatives remain intact
    assert (_REPO_ROOT / "docker-compose.prod.yml").is_file()
    assert (_REPO_ROOT / "railway" / "backend.toml").is_file()
    assert (_REPO_ROOT / "docs" / "ORACLE_CLOUD_DEPLOYMENT.md").is_file()
    assert (_REPO_ROOT / "docs" / "RAILWAY_DEPLOYMENT.md").is_file()
