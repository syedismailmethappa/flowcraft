"""Base Django 5.2 LTS settings shared by local, production, and testing."""

from datetime import timedelta
import os
from pathlib import Path
from django.core.exceptions import ImproperlyConfigured
import dj_database_url
from corsheaders.defaults import default_headers

from config.env import BACKEND_DIR, load_backend_env, resolve_execution_mode_and_broker, validate_redis_url

BASE_DIR = BACKEND_DIR
load_backend_env()


def env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


def env_origins(name: str, default: str = "") -> list[str]:
    return [item.rstrip("/") for item in env_list(name, default)]


DEBUG = env_bool("DJANGO_DEBUG", False)
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "").strip()
ALLOWED_HOSTS = [
    item.replace("http://", "").replace("https://", "").split("/")[0].split(":")[0]
    for item in env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "django_filters",
    "drf_spectacular",
    "channels",
    "django_celery_beat",
    "apps.common",
    "apps.accounts",
    "apps.workspaces",
    "apps.workflows",
    "apps.executions",
    "apps.credentials",
    "apps.integrations",
    "apps.webhooks",
    "apps.schedules",
    "apps.templates",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# Database configuration (PostgreSQL via DATABASE_URL, SQLite fallback in local/testing)
DATABASE_URL = (
    os.getenv("DATABASE_URL", "").strip()
    or os.getenv("DATABASE_PRIVATE_URL", "").strip()
)
DB_SSL_REQUIRE = env_bool("DB_SSL_REQUIRE", False)
if DATABASE_URL:
    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=600,
            ssl_require=DB_SSL_REQUIRE,
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = os.getenv("TIME_ZONE", "Asia/Kolkata")
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
CORS_ALLOWED_ORIGINS = env_origins(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
)
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = (
    *default_headers,
    "idempotency-key",
    "x-flowcraft-signature",
    "x-flowcraft-timestamp",
)
CSRF_TRUSTED_ORIGINS = env_origins(
    "CSRF_TRUSTED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
)

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_FILTER_BACKENDS": (
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ),
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/minute",
        "user": "240/minute",
        "auth": "15/minute",
        "webhook": "120/minute",
        "scheduler": "30/minute",
    },
    "EXCEPTION_HANDLER": "apps.common.exceptions.api_exception_handler",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

SPECTACULAR_SETTINGS = {
    "TITLE": "FlowCraft AI API",
    "DESCRIPTION": "REST API for visual AI workflow automation, encrypted credentials, webhooks, and DAG execution.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# Email defaults (console backend works with zero credentials)
EMAIL_BACKEND = os.getenv("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "noreply@flowcraft.local")

# Security & engine bounds
FIELD_ENCRYPTION_KEY = os.getenv("FIELD_ENCRYPTION_KEY", "").strip()
HTTP_DEV_ALLOWLIST = [item.lower() for item in env_list("HTTP_DEV_ALLOWLIST", "")]
MAX_WORKFLOW_NODES = int(os.getenv("MAX_WORKFLOW_NODES", "100"))
MAX_PAYLOAD_BYTES = int(os.getenv("MAX_PAYLOAD_BYTES", "1048576"))
MAX_EXECUTION_TIMEOUT_SECONDS = int(os.getenv("MAX_EXECUTION_TIMEOUT_SECONDS", "120"))

# Redis / Celery / Channels
REDIS_URL = (
    os.getenv("REDIS_URL", "").strip()
    or os.getenv("REDIS_PRIVATE_URL", "").strip()
)
try:
    EXECUTION_MODE, CELERY_BROKER_URL, CELERY_RESULT_BACKEND = resolve_execution_mode_and_broker(
        raw_mode=os.getenv("EXECUTION_MODE", "sync"),
        redis_url=REDIS_URL,
        default_mode="sync",
    )
except ValueError as exc:
    raise ImproperlyConfigured(str(exc)) from exc

CELERY_TIMEZONE = TIME_ZONE
CELERY_ENABLE_UTC = True
CELERY_TASK_ALWAYS_EAGER = EXECUTION_MODE == "sync"
CELERY_TASK_EAGER_PROPAGATES = False
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_TASK_ACKS_LATE = True
CELERY_TASK_REJECT_ON_WORKER_LOST = False
CELERY_TASK_TIME_LIMIT = MAX_EXECUTION_TIMEOUT_SECONDS + 30
CELERY_TASK_SOFT_TIME_LIMIT = MAX_EXECUTION_TIMEOUT_SECONDS
CELERY_RESULT_EXPIRES = 3600
CELERY_BEAT_SCHEDULE = {
    "dispatch-due-schedules-every-minute": {
        "task": "apps.schedules.tasks.dispatch_due_schedules",
        "schedule": 60.0,
    },
    "recover-stale-executions-every-5-minutes": {
        "task": "apps.executions.tasks.recover_stale_executions",
        "schedule": 300.0,
    },
}

# Explicit scheduling mode distinguishes native Celery Beat, external HTTP cron (e.g. cron-job.org),
# and disabled scheduling. Defaults to "celery" when EXECUTION_MODE=celery, else "disabled".
_raw_scheduler_mode = os.getenv("SCHEDULER_MODE", "").strip().lower()
if not _raw_scheduler_mode:
    SCHEDULER_MODE = "celery" if EXECUTION_MODE == "celery" else "disabled"
elif _raw_scheduler_mode in {"celery", "external", "disabled"}:
    SCHEDULER_MODE = _raw_scheduler_mode
else:
    raise ImproperlyConfigured(
        f"Invalid SCHEDULER_MODE={_raw_scheduler_mode!r}. Expected 'celery', 'external', or 'disabled'."
    )
EXTERNAL_SCHEDULER_SECRET = os.getenv("EXTERNAL_SCHEDULER_SECRET", "").strip()
EXTERNAL_SCHEDULER_MAX_PER_REQUEST = max(
    1, min(int(os.getenv("EXTERNAL_SCHEDULER_MAX_PER_REQUEST", "5")), 25)
)

if validate_redis_url(REDIS_URL):
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [REDIS_URL]},
        }
    }
else:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    }

# External integrations (optional; non-AI workflows work without them)
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_DEFAULT_MODEL = (
    os.getenv("GEMINI_DEFAULT_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
)
GOOGLE_GMAIL_CLIENT_ID = os.getenv("GOOGLE_GMAIL_CLIENT_ID", "").strip()
GOOGLE_GMAIL_CLIENT_SECRET = os.getenv("GOOGLE_GMAIL_CLIENT_SECRET", "").strip()
GOOGLE_GMAIL_REFRESH_TOKEN = os.getenv("GOOGLE_GMAIL_REFRESH_TOKEN", "").strip()

# Restrict shared backend .env credentials (Gmail OAuth2 / Gemini) to authorized accounts.
# Staff/superusers and emails in ENV_CREDENTIAL_ALLOWED_EMAILS are authorized.
ENV_CREDENTIAL_ALLOWED_EMAILS = [
    email.lower() for email in env_list("ENV_CREDENTIAL_ALLOWED_EMAILS", "")
]
ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = env_bool("ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV", False)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": os.getenv("DJANGO_LOG_LEVEL", "INFO"),
    },
}
