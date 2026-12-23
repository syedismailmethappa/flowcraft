"""Local development settings: SQLite fallback, sync execution, console email."""

from .base import *  # noqa: F401,F403
import os

DEBUG = env_bool("DJANGO_DEBUG", True)  # noqa: F405

if not SECRET_KEY:  # noqa: F405
    SECRET_KEY = "dev-only-flowcraft-local-secret-run-generate-secrets-ps1"

ALLOWED_HOSTS = list(
    dict.fromkeys(
        [
            *env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,0.0.0.0"),  # noqa: F405
            "localhost",
            "127.0.0.1",
        ]
    )
)
_LOCAL_DEV_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
CORS_ALLOWED_ORIGINS = list(dict.fromkeys([*CORS_ALLOWED_ORIGINS, *_LOCAL_DEV_ORIGINS]))  # noqa: F405
CSRF_TRUSTED_ORIGINS = list(dict.fromkeys([*CSRF_TRUSTED_ORIGINS, *_LOCAL_DEV_ORIGINS]))  # noqa: F405

EXECUTION_MODE = os.getenv("EXECUTION_MODE", "sync").strip().lower()
if EXECUTION_MODE not in {"sync", "celery"}:
    EXECUTION_MODE = "sync"
CELERY_TASK_ALWAYS_EAGER = EXECUTION_MODE == "sync"

EMAIL_BACKEND = os.getenv("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
SECURE_SSL_REDIRECT = False

# Allow local dev fallback when ENV_CREDENTIAL_ALLOWED_EMAILS is empty (DEBUG=True only)
ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = env_bool("ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV", True)  # noqa: F405

# Use standard staticfiles storage locally so collectstatic is not required
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
