from __future__ import annotations

import hmac
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

from croniter import croniter
from django.conf import settings
from rest_framework import serializers, status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.common.workspace import get_user_workspace
from apps.schedules.models import Schedule
from apps.workflows.models import Workflow

_FORBIDDEN_QUERY_SECRET_KEYS = {"secret", "token", "key", "scheduler_secret", "api_key"}


def compute_next_run(expr: str, tz_name: str, *, base_dt: datetime | None = None):
    """Compute the next timezone-aware cron fire time strictly after base_dt (or now)."""
    tz = ZoneInfo(tz_name)
    base = base_dt.astimezone(tz) if base_dt is not None else datetime.now(tz)
    return croniter(expr, base).get_next(datetime)


def _get_effective_scheduler_mode() -> str:
    mode = str(getattr(settings, "SCHEDULER_MODE", "") or "").strip().lower()
    if mode in {"celery", "external", "disabled"}:
        return mode
    return "celery" if getattr(settings, "EXECUTION_MODE", "sync") == "celery" else "disabled"


class ScheduleSerializer(serializers.ModelSerializer):
    workflow_id = serializers.UUIDField()
    workflow_name = serializers.CharField(source="workflow.name", read_only=True)

    class Meta:
        model = Schedule
        fields = [
            "id",
            "workflow_id",
            "workflow_name",
            "cron_expression",
            "timezone",
            "is_enabled",
            "missed_run_policy",
            "description",
            "next_run_at",
            "last_run_at",
            "last_status",
            "last_error",
            "last_execution_id",
            "created_at",
        ]
        read_only_fields = [
            "next_run_at",
            "last_run_at",
            "last_status",
            "last_error",
            "last_execution_id",
        ]

    def validate_cron_expression(self, value: str) -> str:
        cleaned = (value or "").strip()
        parts = cleaned.split()
        if len(parts) != 5 or not croniter.is_valid(cleaned):
            raise serializers.ValidationError("Invalid 5-part cron expression (e.g. '*/5 * * * *').")
        return cleaned

    def validate_timezone(self, value: str) -> str:
        cleaned = (value or "").strip()
        try:
            ZoneInfo(cleaned)
        except Exception as exc:
            raise serializers.ValidationError(f"Unknown IANA timezone '{cleaned}'.") from exc
        return cleaned

    def validate(self, attrs):
        is_enabled = attrs.get("is_enabled", getattr(self.instance, "is_enabled", True))
        if not is_enabled:
            return attrs

        scheduler_mode = _get_effective_scheduler_mode()
        if scheduler_mode == "celery":
            if getattr(settings, "EXECUTION_MODE", "sync") != "celery":
                raise serializers.ValidationError(
                    {
                        "is_enabled": (
                            "Active cron schedules in celery mode require EXECUTION_MODE=celery with Redis, "
                            "Celery worker, and Celery Beat running."
                        )
                    }
                )
            return attrs

        if scheduler_mode == "external":
            ext_secret = str(getattr(settings, "EXTERNAL_SCHEDULER_SECRET", "") or "").strip()
            if len(ext_secret) < 16:
                raise serializers.ValidationError(
                    {
                        "is_enabled": (
                            "External scheduling mode requires EXTERNAL_SCHEDULER_SECRET (16+ chars) "
                            "configured on the backend before enabling schedules."
                        )
                    }
                )
            return attrs

        raise serializers.ValidationError(
            {
                "is_enabled": (
                    "Scheduling is currently disabled (SCHEDULER_MODE=disabled). "
                    "Enable SCHEDULER_MODE=external (cron-job.org) or SCHEDULER_MODE=celery, "
                    "or save the schedule disabled (is_enabled=false)."
                )
            }
        )


class ScheduleViewSet(viewsets.ModelViewSet):
    serializer_class = ScheduleSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Schedule.objects.select_related("workflow").filter(
            workspace=get_user_workspace(self.request.user)
        )

    def perform_create(self, serializer):
        ws = get_user_workspace(self.request.user)
        wf_id = serializer.validated_data.pop("workflow_id")
        wf = Workflow.objects.filter(id=wf_id, workspace=ws).first()
        if not wf:
            raise serializers.ValidationError({"workflow_id": "Workflow not found in your workspace."})
        tz = serializer.validated_data.get("timezone", "Asia/Kolkata")
        cron = serializer.validated_data["cron_expression"]
        serializer.save(
            workspace=ws,
            workflow=wf,
            created_by=self.request.user,
            next_run_at=compute_next_run(cron, tz),
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        tz = serializer.validated_data.get("timezone", instance.timezone)
        cron = serializer.validated_data.get("cron_expression", instance.cron_expression)
        wf_id = serializer.validated_data.pop("workflow_id", None)
        kwargs = {"next_run_at": compute_next_run(cron, tz)}
        if wf_id is not None:
            wf = Workflow.objects.filter(id=wf_id, workspace=instance.workspace).first()
            if not wf:
                raise serializers.ValidationError({"workflow_id": "Workflow not found in your workspace."})
            kwargs["workflow"] = wf
        serializer.save(**kwargs)


class ExternalScheduleDispatchView(APIView):
    """Protected POST endpoint called by external cron services (e.g., cron-job.org).

    Authenticates via constant-time secret check on X-FlowCraft-Scheduler-Secret (or Bearer header).
    Never accepts secrets in URL query parameters.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "scheduler"

    def post(self, request):
        # Explicitly reject secrets placed in URL query strings so credentials are never logged in access logs.
        query_keys = {k.lower() for k in request.query_params.keys()}
        if query_keys & _FORBIDDEN_QUERY_SECRET_KEYS:
            return Response(
                {"detail": "Do not pass scheduler secrets in URL query parameters. Use X-FlowCraft-Scheduler-Secret header."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        scheduler_mode = _get_effective_scheduler_mode()
        if scheduler_mode != "external":
            return Response(
                {"detail": "External scheduling is disabled on this server."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        expected_secret = str(getattr(settings, "EXTERNAL_SCHEDULER_SECRET", "") or "").strip()
        if len(expected_secret) < 16:
            return Response(
                {"detail": "EXTERNAL_SCHEDULER_SECRET is not properly configured on this server."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        provided = (request.headers.get("X-FlowCraft-Scheduler-Secret") or "").strip()
        if not provided:
            auth_header = (request.headers.get("Authorization") or "").strip()
            if auth_header.lower().startswith("bearer "):
                provided = auth_header[7:].strip()

        if not provided or not hmac.compare_digest(provided, expected_secret):
            return Response(
                {"detail": "Invalid or missing scheduler secret."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        schedule_id = None
        raw_sid = request.data.get("schedule_id") if isinstance(request.data, dict) else None
        if raw_sid not in (None, ""):
            try:
                schedule_id = str(uuid.UUID(str(raw_sid)))
            except (ValueError, TypeError):
                return Response(
                    {"detail": "schedule_id must be a valid UUID."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        max_runs = int(getattr(settings, "EXTERNAL_SCHEDULER_MAX_PER_REQUEST", 5))
        from apps.schedules.tasks import dispatch_due_schedules_core

        result = dispatch_due_schedules_core(
            max_runs=max_runs,
            schedule_id=schedule_id,
            source="external",
        )
        return Response(
            {
                "status": "ok",
                "scheduler_mode": "external",
                **result,
            },
            status=status.HTTP_200_OK,
        )
