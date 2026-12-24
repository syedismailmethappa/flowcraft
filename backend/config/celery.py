import os
from celery import Celery
from config.env import load_backend_env

# Load backend/.env relative to config/env.py before reading DJANGO_SETTINGS_MODULE or broker URLs.
# Existing OS environment variables always take precedence (override=False).
load_backend_env()

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.local")

app = Celery("flowcraft")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
