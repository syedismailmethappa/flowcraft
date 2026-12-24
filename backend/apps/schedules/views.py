from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from croniter import croniter
from django.conf import settings
from rest_framework import serializers, viewsets
from rest_framework.permissions import IsAuthenticated

from apps.common.workspace import get_user_workspace
from apps.schedules.models import Schedule
from apps.workflows.models import Workflow


def compute_next_run(expr: str, tz_name: str, *, base_dt: datetime | None = None):
    """Compute the next timezone-aware cron fire time strictly after base_dt (or now)."""
    tz = ZoneInfo(tz_name)
    base = base_dt.astimezone(tz) if base_dt is not None else datetime.now(tz)
    return croniter(expr, base).get_next(datetime)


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
        if is_enabled and getattr(settings, "EXECUTION_MODE", "sync") != "celery":
            raise serializers.ValidationError(
                {
                    "is_enabled": (
                        "Active cron schedules require EXECUTION_MODE=celery with Redis, Celery worker, "
                        "and Celery Beat running. Create it disabled (is_enabled=false) while in sync mode."
                    )
                }
            )
        return attrs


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
