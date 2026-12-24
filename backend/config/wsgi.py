import os
from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")
from config.env import load_backend_env  # noqa: E402

load_backend_env()
application = get_wsgi_application()
