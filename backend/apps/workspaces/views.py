from django.conf import settings
from django.db.models import Avg, Count
from django.db.models.functions import TruncDate
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.workspace import get_user_workspace
from apps.executions.models import NodeExecution, WorkflowExecution
from apps.workflows.models import Workflow
from apps.workspaces.models import ActivityLog, Notification


class ActivityLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = ActivityLog
        fields = ["id", "actor_email", "action", "target_type", "target_name", "metadata", "created_at"]


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "title", "message", "level", "is_read", "created_at"]


class DashboardStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        ws = get_user_workspace(request.user)
        if not ws:
            return Response({"detail": "Workspace not found."}, status=404)

        wf_qs = Workflow.objects.filter(workspace=ws)
        ex_qs = WorkflowExecution.objects.filter(workspace=ws)

        total_workflows = wf_qs.count()
        active_workflows = wf_qs.filter(status="active").count()
        total_executions = ex_qs.count()
        successful = ex_qs.filter(status="completed").count()
        failed = ex_qs.filter(status="failed").count()
        success_rate = round((successful / total_executions) * 100, 1) if total_executions else None
        avg_duration = ex_qs.aggregate(avg=Avg("duration_ms"))["avg"]
        ai_requests = NodeExecution.objects.filter(
            execution__workspace=ws,
            node_type__in=[
                "gemini_ai",
                "text_summarizer",
                "text_classifier",
                "text_generator",
                "information_extractor",
                "sentiment_analysis",
                "structured_json",
            ],
        ).count()

        daily_rows = (
            ex_qs.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(
                succeeded=Count("id", filter=models_q("completed")),
                failed=Count("id", filter=models_q("failed")),
            )
            .order_by("day")
        )
        daily_activity = [
            {"date": str(r["day"]), "succeeded": r["succeeded"], "failed": r["failed"]}
            for r in daily_rows
            if r["day"] is not None
        ]

        return Response(
            {
                "total_workflows": total_workflows,
                "active_workflows": active_workflows,
                "total_executions": total_executions,
                "successful_executions": successful,
                "failed_executions": failed,
                "success_rate": success_rate,
                "avg_duration_ms": int(avg_duration) if avg_duration is not None else None,
                "ai_requests": ai_requests,
                "daily_activity": daily_activity,
                "integration_status": [
                    {"name": "Google Gemini API", "key": "gemini", "configured": bool(settings.GEMINI_API_KEY), "note": "Set GEMINI_API_KEY or add vault credential"},
                    {"name": "Gmail OAuth2", "key": "gmail", "configured": bool(settings.GOOGLE_GMAIL_REFRESH_TOKEN), "note": "Optional (console email active)"},
                    {"name": "Redis / Celery", "key": "redis", "configured": bool(settings.REDIS_URL), "note": "Optional for sync local tests"},
                ],
                "system_health": {
                    "database": settings.DATABASES["default"]["ENGINE"].split(".")[-1],
                    "execution_mode": settings.EXECUTION_MODE,
                    "redis_configured": bool(settings.REDIS_URL),
                    "celery_note": "Start worker & beat for scheduled workflows.",
                },
            }
        )


def models_q(status_value: str):
    from django.db.models import Q

    return Q(status=status_value)


class ActivityLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ActivityLogSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return ActivityLog.objects.filter(workspace=get_user_workspace(self.request.user))


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(workspace=get_user_workspace(self.request.user)).order_by("-created_at")

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        notif = self.get_object()
        notif.is_read = True
        notif.save(update_fields=["is_read"])
        return Response({"status": "read"})
