"""Production settings supporting both Railway and Oracle Cloud (Docker Compose + Nginx)."""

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
# True for public proxy or external managed PostgreSQL hosts. Explicit DB_SSL_REQUIRE always wins.
_db_host = (_parsed_db.hostname or "").lower()
_is_private_db_host = (
    _db_host in {"postgres", "localhost", "127.0.0.1"}
    or _db_host.endswith(".railway.internal")
)
DB_SSL_REQUIRE = env_bool("DB_SSL_REQUIRE", not _is_private_db_host)  # noqa: F405

DATABASES = {
    "default": dj_database_url.parse(
        DATABASE_URL,  # noqa: F405
        conn_max_age=600,
        ssl_require=DB_SSL_REQUIRE,
    )
}

# Automatically accept Railway service domains and Railway's internal healthcheck probe host.
for _platform_host in (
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

# Trust Railway's HTTPS domain for CSRF when present.
_railway_pub = os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip().rstrip("/")
if _railway_pub:
    _railway_origin = _railway_pub if _railway_pub.startswith("http") else f"https://{_railway_pub}"
    if _railway_origin not in CSRF_TRUSTED_ORIGINS:  # noqa: F405
        CSRF_TRUSTED_ORIGINS.append(_railway_origin)  # noqa: F405

# Ensure FRONTEND_URL is included in CORS/CSRF origins when explicitly provided.
if FRONTEND_URL and FRONTEND_URL.startswith(("http://", "https://")):  # noqa: F405
    if FRONTEND_URL not in CORS_ALLOWED_ORIGINS:  # noqa: F405
        CORS_ALLOWED_ORIGINS.append(FRONTEND_URL)  # noqa: F405
    if FRONTEND_URL not in CSRF_TRUSTED_ORIGINS:  # noqa: F405
        CSRF_TRUSTED_ORIGINS.append(FRONTEND_URL)  # noqa: F405

# Fail closed if Celery mode is selected without a valid Redis URL (already enforced in base.py).
if EXECUTION_MODE == "celery" and not validate_redis_url(REDIS_URL):  # noqa: F405
    raise ImproperlyConfigured("EXECUTION_MODE=celery requires a valid redis:// or rediss:// REDIS_URL.")

# Proxy-aware HTTPS & security headers behind Railway edge proxy or Oracle Cloud Nginx.
# Stage A HTTP IP testing (Oracle): SECURE_SSL_REDIRECT=False, COOKIE_SECURE=False.
# Stage B HTTPS / Railway public domain: keep both True.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", True)  # noqa: F405
# Allow container/platform healthchecks to receive HTTP 200 even when HTTPS redirect is enabled.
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
