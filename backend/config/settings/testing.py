"""Automated test suite settings (pytest-django)."""

from .base import *  # noqa: F401,F403

DEBUG = True
ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False
SECRET_KEY = "test-only-secret-key-not-for-production-use-flowcraft-ai"
FIELD_ENCRYPTION_KEY = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="  # valid 32-byte urlsafe b64 test key
EXECUTION_MODE = "sync"
CELERY_TASK_ALWAYS_EAGER = True
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
