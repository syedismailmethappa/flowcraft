"""Production settings and Oracle Cloud deployment configuration tests."""

from __future__ import annotations

import importlib
import sys
from unittest.mock import MagicMock, patch

import pytest
from django.core.exceptions import ImproperlyConfigured
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.schedules.tasks import SCHEDULER_HEARTBEAT_KEY, _record_scheduler_heartbeat
from apps.workspaces.models import Workspace, WorkspaceMembership


def _reload_production_settings(monkeypatch, env_vars: dict[str, str]):
    for key in (
        "DJANGO_SECRET_KEY",
        "FIELD_ENCRYPTION_KEY",
        "DATABASE_URL",
        "DB_SSL_REQUIRE",
        "DJANGO_ALLOWED_HOSTS",
        "REDIS_URL",
        "EXECUTION_MODE",
        "SECURE_SSL_REDIRECT",
        "COOKIE_SECURE",
        "FLOWCRAFT_SKIP_DOTENV",
        "GEMINI_DEFAULT_MODEL",
    ):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("FLOWCRAFT_SKIP_DOTENV", "1")
    for k, v in env_vars.items():
        monkeypatch.setenv(k, v)

    for mod_name in ("config.settings.base", "config.settings.production"):
        sys.modules.pop(mod_name, None)

    return importlib.import_module("config.settings.production")


def test_production_settings_rejects_sqlite_database_url(monkeypatch):
    with pytest.raises(ImproperlyConfigured, match="PostgreSQL"):
        _reload_production_settings(
            monkeypatch,
            {
                "DJANGO_SECRET_KEY": "test-secret-key-for-prod-validation-check-123456",
                "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                "DATABASE_URL": "sqlite:///db.sqlite3",
                "DJANGO_ALLOWED_HOSTS": "flowcraft.example.com",
                "EXECUTION_MODE": "celery",
                "REDIS_URL": "redis://redis:6379/0",
            },
        )


def test_production_settings_oracle_docker_defaults(monkeypatch):
    prod = _reload_production_settings(
        monkeypatch,
        {
            "DJANGO_SECRET_KEY": "test-secret-key-for-prod-validation-check-123456",
            "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "DATABASE_URL": "postgresql://flowcraft:pw@postgres:5432/flowcraft",
            "DJANGO_ALLOWED_HOSTS": "flowcraft.example.com",
            "EXECUTION_MODE": "celery",
            "REDIS_URL": "redis://redis:6379/0",
            "SECURE_SSL_REDIRECT": "True",
        },
    )
    assert prod.DEBUG is False
    assert prod.DB_SSL_REQUIRE is False
    assert prod.ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV is False
    assert prod.EXECUTION_MODE == "celery"
    assert prod.GEMINI_DEFAULT_MODEL == "gemini-3.5-flash-lite"
    assert prod.SESSION_COOKIE_SECURE is True
    assert prod.CSRF_COOKIE_SECURE is True
    assert "flowcraft.example.com" in prod.ALLOWED_HOSTS
    assert "127.0.0.1" in prod.ALLOWED_HOSTS
    assert r"^api/health/$" in prod.SECURE_REDIRECT_EXEMPT


def test_production_settings_stage_a_http_cookies(monkeypatch):
    prod = _reload_production_settings(
        monkeypatch,
        {
            "DJANGO_SECRET_KEY": "test-secret-key-for-prod-validation-check-123456",
            "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "DATABASE_URL": "postgresql://flowcraft:pw@postgres:5432/flowcraft",
            "DJANGO_ALLOWED_HOSTS": "203.0.113.10",
            "EXECUTION_MODE": "celery",
            "REDIS_URL": "redis://redis:6379/0",
            "SECURE_SSL_REDIRECT": "False",
            "COOKIE_SECURE": "False",
        },
    )
    assert prod.SECURE_SSL_REDIRECT is False
    assert prod.SESSION_COOKIE_SECURE is False
    assert prod.CSRF_COOKIE_SECURE is False
    assert prod.SECURE_HSTS_SECONDS == 0


@pytest.mark.django_db
def test_scheduler_heartbeat_reported_in_diagnostics(settings):
    settings.EXECUTION_MODE = "celery"
    settings.REDIS_URL = "redis://redis:6379/0"

    user = User.objects.create_user(email="hb@example.local", password="StrongPassword123!")
    ws = Workspace.objects.create(name="HB WS", owner=user)
    WorkspaceMembership.objects.create(workspace=ws, user=user, role="owner")

    fake_redis = MagicMock()
    fake_redis.get.return_value = b"2026-12-24T10:00:00+00:00"
    with patch("redis.Redis.from_url", return_value=fake_redis):
        _record_scheduler_heartbeat()
        fake_redis.set.assert_called_once()
        assert fake_redis.set.call_args.args[0] == SCHEDULER_HEARTBEAT_KEY

    client = APIClient()
    client.force_authenticate(user=user)
    with patch("apps.common.views.check_redis_connectivity", return_value=(True, "connected")), patch(
        "redis.Redis.from_url", return_value=fake_redis
    ), patch("config.celery.app.control.inspect") as mock_inspect:
        mock_inspect.return_value.ping.return_value = {"celery@worker": {"ok": "pong"}}
        resp = client.get("/api/v1/system/diagnostics/")

    assert resp.status_code == 200
    data = resp.json()
    assert data["celery_worker_available"] is True
    assert data["scheduler_status"] == "online"
    assert data["scheduler_heartbeat_at"] == "2026-12-24T10:00:00+00:00"
