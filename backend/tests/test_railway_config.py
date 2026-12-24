"""Railway deployment compatibility tests for production Django settings."""

from __future__ import annotations

import importlib
import sys


def _reload_prod(monkeypatch, env_vars: dict[str, str]):
    for key in (
        "DJANGO_SECRET_KEY",
        "FIELD_ENCRYPTION_KEY",
        "DATABASE_URL",
        "DATABASE_PRIVATE_URL",
        "DB_SSL_REQUIRE",
        "DJANGO_ALLOWED_HOSTS",
        "FRONTEND_URL",
        "CORS_ALLOWED_ORIGINS",
        "CSRF_TRUSTED_ORIGINS",
        "REDIS_URL",
        "REDIS_PRIVATE_URL",
        "EXECUTION_MODE",
        "SECURE_SSL_REDIRECT",
        "COOKIE_SECURE",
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


def test_railway_sync_mode_internal_postgres_no_ssl(monkeypatch):
    prod = _reload_prod(
        monkeypatch,
        {
            "DJANGO_SECRET_KEY": "railway-test-secret-key-not-real-1234567890",
            "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "DATABASE_PRIVATE_URL": "postgresql://postgres:pw@postgres.railway.internal:5432/railway",
            "EXECUTION_MODE": "sync",
            "RAILWAY_PUBLIC_DOMAIN": "flowcraft-api.up.railway.app",
            "RAILWAY_PRIVATE_DOMAIN": "backend.railway.internal",
            "RAILWAY_ENVIRONMENT": "production",
            "FRONTEND_URL": "https://flowcraft-web.up.railway.app",
        },
    )
    assert prod.EXECUTION_MODE == "sync"
    assert prod.DB_SSL_REQUIRE is False
    assert "flowcraft-api.up.railway.app" in prod.ALLOWED_HOSTS
    assert "backend.railway.internal" in prod.ALLOWED_HOSTS
    assert "healthcheck.railway.app" in prod.ALLOWED_HOSTS
    assert "https://flowcraft-web.up.railway.app" in prod.CORS_ALLOWED_ORIGINS
    assert "https://flowcraft-web.up.railway.app" in prod.CSRF_TRUSTED_ORIGINS
    assert "https://flowcraft-api.up.railway.app" in prod.CSRF_TRUSTED_ORIGINS
    assert prod.SECURE_SSL_REDIRECT is True
    assert prod.SESSION_COOKIE_SECURE is True
    assert r"^api/health/$" in prod.SECURE_REDIRECT_EXEMPT


def test_railway_celery_mode_public_proxy_enforces_ssl_and_private_redis(monkeypatch):
    prod = _reload_prod(
        monkeypatch,
        {
            "DJANGO_SECRET_KEY": "railway-test-secret-key-not-real-1234567890",
            "FIELD_ENCRYPTION_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "DATABASE_URL": "postgresql://postgres:pw@roundhouse.proxy.rlwy.net:12345/railway",
            "REDIS_PRIVATE_URL": "redis://default:rpw@redis.railway.internal:6379",
            "EXECUTION_MODE": "celery",
            "RAILWAY_PUBLIC_DOMAIN": "flowcraft-api.up.railway.app",
            "RAILWAY_PROJECT_ID": "proj-123",
        },
    )
    assert prod.EXECUTION_MODE == "celery"
    assert prod.DB_SSL_REQUIRE is True
    assert prod.REDIS_URL == "redis://default:rpw@redis.railway.internal:6379"
    assert prod.CELERY_BROKER_URL == "redis://default:rpw@redis.railway.internal:6379"
    assert "healthcheck.railway.app" in prod.ALLOWED_HOSTS
