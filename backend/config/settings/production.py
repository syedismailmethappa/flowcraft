"""Production settings supporting Render + Neon + Cloudflare Pages, Railway, and Oracle Cloud."""

import os
from urllib.parse import urlparse

import dj_database_url
from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F401,F403

DEBUG = False
ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False

if not SECRET_KEY:  # noqa: F405
    raise ImproperlyConfigured("DJANGO_SECRET_KEY environment variable must be set in production.")

if not FIELD_ENCRYPTION_KEY:  # noqa: F405
    raise ImproperlyConfigured("FIELD_ENCRYPTION_KEY environment variable must be set in production.")

if not DATABASE_URL:  # noqa: F405
    raise ImproperlyConfigured(
        "DATABASE_URL must be configured for PostgreSQL in production (SQLite is disallowed)."
    )

_parsed_db = urlparse(DATABASE_URL)  # noqa: F405
_db_scheme = _parsed_db.scheme.lower()
if _db_scheme not in {"postgres", "postgresql", "postgis"}:
    raise ImproperlyConfigured(
        f"Production DATABASE_URL must use PostgreSQL (postgres:// or postgresql://), got {_db_scheme!r}."
    )

# Smart SSL default: False on private internal networks (Docker 'postgres', '*.railway.internal', loopback),
# True for Neon ('*.neon.tech'), public proxy, or external managed PostgreSQL hosts.
# Explicit DB_SSL_REQUIRE always wins.
_db_host = (_parsed_db.hostname or "").lower()
_is_private_db_host = (
    _db_host in {"postgres", "localhost", "127.0.0.1"}
    or _db_host.endswith(".railway.internal")
)
_is_neon_pooler = _db_host.endswith(".neon.tech") and "-pooler." in _db_host
DB_SSL_REQUIRE = env_bool("DB_SSL_REQUIRE", not _is_private_db_host)  # noqa: F405

# Use conn_max_age=0 for PgBouncer transaction poolers (e.g. Neon '-pooler' endpoints)
# and conn_health_checks=True so idle serverless database connections recover cleanly.
_conn_max_age = int(os.getenv("DB_CONN_MAX_AGE", "0" if _is_neon_pooler else "300"))
DATABASES = {
    "default": dj_database_url.parse(
        DATABASE_URL,  # noqa: F405
        conn_max_age=_conn_max_age,
        conn_health_checks=True,
        ssl_require=DB_SSL_REQUIRE,
    )
}
if _is_neon_pooler:
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True

# Automatically accept platform-assigned service domains (Render / Railway).
for _platform_host in (
    os.getenv("RENDER_EXTERNAL_HOSTNAME", "").strip(),
    os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip(),
    os.getenv("RAILWAY_PRIVATE_DOMAIN", "").strip(),
):
    _clean_host = _platform_host.replace("http://", "").replace("https://", "").split("/")[0].split(":")[0]
    if _clean_host and _clean_host not in ALLOWED_HOSTS:  # noqa: F405
        ALLOWED_HOSTS.append(_clean_host)  # noqa: F405

_on_railway = bool(
    os.getenv("RAILWAY_ENVIRONMENT")
    or os.getenv("RAILWAY_PUBLIC_DOMAIN")
    or os.getenv("RAILWAY_PROJECT_ID")
)
if _on_railway and "healthcheck.railway.app" not in ALLOWED_HOSTS:  # noqa: F405
    ALLOWED_HOSTS.append("healthcheck.railway.app")  # noqa: F405

if not ALLOWED_HOSTS:  # noqa: F405
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must list your server IP or domain in production.")

# Permit internal container/edge loopback health probes without weakening external Host validation.
for _loopback in ("127.0.0.1", "localhost"):
    if _loopback not in ALLOWED_HOSTS:  # noqa: F405
        ALLOWED_HOSTS.append(_loopback)  # noqa: F405

# Trust platform HTTPS domains for CSRF when present.
for _pub_domain in (
    os.getenv("RENDER_EXTERNAL_HOSTNAME", "").strip().rstrip("/"),
    os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip().rstrip("/"),
):
    if _pub_domain:
        _pub_origin = _pub_domain if _pub_domain.startswith("http") else f"https://{_pub_domain}"
        if _pub_origin not in CSRF_TRUSTED_ORIGINS:  # noqa: F405
            CSRF_TRUSTED_ORIGINS.append(_pub_origin)  # noqa: F405

# Ensure FRONTEND_URL is included in CORS/CSRF origins when explicitly provided.
if FRONTEND_URL and FRONTEND_URL.startswith(("http://", "https://")):  # noqa: F405
    if FRONTEND_URL not in CORS_ALLOWED_ORIGINS:  # noqa: F405
        CORS_ALLOWED_ORIGINS.append(FRONTEND_URL)  # noqa: F405
    if FRONTEND_URL not in CSRF_TRUSTED_ORIGINS:  # noqa: F405
        CSRF_TRUSTED_ORIGINS.append(FRONTEND_URL)  # noqa: F405

# Fail closed if Celery mode is selected without a valid Redis URL (already enforced in base.py).
if EXECUTION_MODE == "celery" and not validate_redis_url(REDIS_URL):  # noqa: F405
    raise ImproperlyConfigured("EXECUTION_MODE=celery requires a valid redis:// or rediss:// REDIS_URL.")

# Fail closed if native Celery scheduling is selected without Celery execution mode.
if SCHEDULER_MODE == "celery" and EXECUTION_MODE != "celery":  # noqa: F405
    raise ImproperlyConfigured("SCHEDULER_MODE=celery requires EXECUTION_MODE=celery and a valid REDIS_URL.")

# Proxy-aware HTTPS & security headers behind Render, Railway, or Oracle Cloud Nginx.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", True)  # noqa: F405
# Allow platform/container healthchecks to receive HTTP 200 even when HTTPS redirect is enabled.
SECURE_REDIRECT_EXEMPT = [r"^api/health/$"]
_cookie_secure_default = SECURE_SSL_REDIRECT
SESSION_COOKIE_SECURE = env_bool("COOKIE_SECURE", _cookie_secure_default)  # noqa: F405
CSRF_COOKIE_SECURE = env_bool("COOKIE_SECURE", _cookie_secure_default)  # noqa: F405
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SAMESITE = "Lax"
SECURE_BROWSER_XSS_FILTER = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
SECURE_HSTS_SECONDS = 31536000 if SECURE_SSL_REDIRECT else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = SECURE_SSL_REDIRECT
SECURE_HSTS_PRELOAD = False
