from django.conf import settings
from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthCheckView(APIView):
    """Public readiness endpoint reporting actual status without exposing any secrets."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        db_engine = settings.DATABASES["default"]["ENGINE"].split(".")[-1]
        db_ok = True
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
        except Exception:
            db_ok = False

        gemini_configured = bool(getattr(settings, "GEMINI_API_KEY", ""))
        gmail_configured = bool(
            getattr(settings, "GOOGLE_GMAIL_CLIENT_ID", "")
            and getattr(settings, "GOOGLE_GMAIL_CLIENT_SECRET", "")
            and getattr(settings, "GOOGLE_GMAIL_REFRESH_TOKEN", "")
        )
        redis_configured = bool(getattr(settings, "REDIS_URL", ""))

        payload = {
            "status": "ok" if db_ok else "unhealthy",
            "service": "flowcraft-django",
            "version": "1.0.0",
            "database": "connected" if db_ok else "unavailable",
            "database_engine": db_engine,
            "execution_mode": settings.EXECUTION_MODE,
            "gemini_configured": gemini_configured,
            "gmail_configured": gmail_configured,
            "redis_configured": redis_configured,
            "redis": "configured" if redis_configured else "not configured",
            "time_zone": settings.TIME_ZONE,
        }
        if not db_ok:
            payload["detail"] = "Database connection is unavailable."

        return Response(payload, status=200 if db_ok else 503)
