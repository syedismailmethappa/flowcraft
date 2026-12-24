from __future__ import annotations

from django.conf import settings
from django.db import connection
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from config.env import validate_redis_url


def check_redis_connectivity(timeout_seconds: float = 1.5) -> tuple[bool, str]:
    """Run a bounded Redis PING without exposing connection credentials or URLs."""
    redis_url = str(getattr(settings, "REDIS_URL", "") or "").strip()
    if not redis_url:
        return False, "not configured"
    if not validate_redis_url(redis_url):
        return False, "invalid configuration"
    try:
        import redis

        client = redis.Redis.from_url(
            redis_url,
            socket_connect_timeout=timeout_seconds,
            socket_timeout=timeout_seconds,
        )
        ok = bool(client.ping())
        return ok, "connected" if ok else "unreachable"
    except Exception:
        return False, "unreachable"


def _effective_scheduler_mode() -> str:
    mode = str(getattr(settings, "SCHEDULER_MODE", "") or "").strip().lower()
    if mode in {"celery", "external", "disabled"}:
        return mode
    return "celery" if getattr(settings, "EXECUTION_MODE", "sync") == "celery" else "disabled"


class HealthCheckView(APIView):
    """Public readiness endpoint distinguishing configured services from verified connections."""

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
        redis_configured = validate_redis_url(str(getattr(settings, "REDIS_URL", "") or ""))
        redis_connected, redis_status = check_redis_connectivity(timeout_seconds=1.5)

        execution_mode = getattr(settings, "EXECUTION_MODE", "sync")
        scheduler_mode = _effective_scheduler_mode()
        external_scheduler_configured = len(str(getattr(settings, "EXTERNAL_SCHEDULER_SECRET", "") or "").strip()) >= 16
        healthy = db_ok and (execution_mode != "celery" or redis_connected)

        payload = {
            "status": "ok" if healthy else "degraded" if db_ok else "unhealthy",
            "service": "flowcraft-django",
            "version": "1.0.0",
            "database": "connected" if db_ok else "unavailable",
            "database_engine": db_engine,
            "execution_mode": execution_mode,
            "scheduler_mode": scheduler_mode,
            "external_scheduler_configured": external_scheduler_configured,
            "gemini_configured": gemini_configured,
            "gmail_configured": gmail_configured,
            "redis_configured": redis_configured,
            "redis_connected": redis_connected,
            "redis": redis_status,
            "time_zone": settings.TIME_ZONE,
        }
        if not db_ok:
            payload["detail"] = "Database connection is unavailable."
        elif execution_mode == "celery" and not redis_connected:
            payload["detail"] = "EXECUTION_MODE=celery requires a reachable Redis broker."

        return Response(payload, status=200 if db_ok else 503)


class SystemDiagnosticsView(APIView):
    """Authenticated diagnostics for Celery Worker and scheduler status (zero secrets)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.executions.models import WorkflowExecution
        from apps.schedules.models import Schedule

        execution_mode = getattr(settings, "EXECUTION_MODE", "sync")
        scheduler_mode = _effective_scheduler_mode()
        external_scheduler_configured = len(str(getattr(settings, "EXTERNAL_SCHEDULER_SECRET", "") or "").strip()) >= 16
        redis_connected, redis_status = check_redis_connectivity(timeout_seconds=1.5)

        worker_available = False
        worker_count = 0
        worker_status = (
            "disabled (sync mode)" if execution_mode != "celery" else "redis unreachable"
        )
        if execution_mode == "celery" and redis_connected:
            try:
                from config.celery import app as celery_app

                pings = celery_app.control.inspect(timeout=1.5).ping() or {}
                worker_count = len(pings)
                worker_available = worker_count > 0
                worker_status = "online" if worker_available else "offline"
            except Exception:
                worker_status = "unreachable"

        pending_count = WorkflowExecution.objects.filter(status="pending").count()
        running_count = WorkflowExecution.objects.filter(status="running").count()
        enabled_schedules = Schedule.objects.filter(is_enabled=True).count()

        scheduler_heartbeat_at = None
        if scheduler_mode == "external":
            scheduler_status = (
                "external (configured)" if external_scheduler_configured else "external (secret missing)"
            )
            scheduler_supported = external_scheduler_configured
        elif scheduler_mode == "disabled":
            scheduler_status = "disabled"
            scheduler_supported = False
        else:
            scheduler_supported = execution_mode == "celery" and redis_connected
            if not redis_connected:
                scheduler_status = "redis unreachable"
            else:
                try:
                    import redis
                    from apps.schedules.tasks import SCHEDULER_HEARTBEAT_KEY

                    rclient = redis.Redis.from_url(
                        str(getattr(settings, "REDIS_URL", "") or ""),
                        socket_connect_timeout=1.5,
                        socket_timeout=1.5,
                    )
                    hb = rclient.get(SCHEDULER_HEARTBEAT_KEY)
                    if hb:
                        scheduler_heartbeat_at = hb.decode("utf-8") if isinstance(hb, bytes) else str(hb)
                        scheduler_status = "online"
                    else:
                        scheduler_status = "no recent heartbeat"
                except Exception:
                    scheduler_status = "unknown"

        return Response(
            {
                "execution_mode": execution_mode,
                "scheduler_mode": scheduler_mode,
                "external_scheduler_configured": external_scheduler_configured,
                "redis_connected": redis_connected,
                "redis": redis_status,
                "celery_worker_available": worker_available,
                "celery_worker_count": worker_count,
                "celery_worker_status": worker_status,
                "scheduler_supported": scheduler_supported,
                "scheduler_status": scheduler_status,
                "scheduler_heartbeat_at": scheduler_heartbeat_at,
                "enabled_schedules": enabled_schedules,
                "pending_executions": pending_count,
                "running_executions": running_count,
                "time_zone": settings.TIME_ZONE,
            }
        )
