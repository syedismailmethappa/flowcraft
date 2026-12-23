"""Production settings (Render Blueprint & hardened HTTPS deployment)."""

from .base import *  # noqa: F401,F403
from django.core.exceptions import ImproperlyConfigured
import os

DEBUG = False
ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False

if not SECRET_KEY:  # noqa: F405
    raise ImproperlyConfigured("DJANGO_SECRET_KEY environment variable must be set in production.")

if not FIELD_ENCRYPTION_KEY:  # noqa: F405
    raise ImproperlyConfigured("FIELD_ENCRYPTION_KEY environment variable must be set in production.")

if not DATABASE_URL:  # noqa: F405
    raise ImproperlyConfigured("DATABASE_URL must be configured for PostgreSQL in production (SQLite is disallowed).")

# Re-parse DATABASE_URL forcing SSL by default on Render PostgreSQL
DB_SSL_REQUIRE = env_bool("DB_SSL_REQUIRE", True)  # noqa: F405
import dj_database_url  # noqa: E402

DATABASES = {
    "default": dj_database_url.parse(
        DATABASE_URL,  # noqa: F405
        conn_max_age=600,
        ssl_require=DB_SSL_REQUIRE,
    )
}

# Automatically accept Render service hostname if provided
_render_host = os.getenv("RENDER_EXTERNAL_HOSTNAME", "").strip()
if _render_host and _render_host not in ALLOWED_HOSTS:  # noqa: F405
    ALLOWED_HOSTS.append(_render_host)  # noqa: F405

# Proxy-aware HTTPS & security headers
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", True)  # noqa: F405
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_BROWSER_XSS_FILTER = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = False
