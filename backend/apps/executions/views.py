from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.workspace import get_user_workspace
from apps.executions.models import WorkflowExecution
from apps.executions.serializers import WorkflowExecutionSerializer


class WorkflowExecutionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = WorkflowExecutionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ws = get_user_workspace(self.request.user)
        qs = WorkflowExecution.objects.filter(workspace=ws).prefetch_related("node_executions")
        status_param = self.request.query_params.get("status")
        if status_param in {"pending", "running", "completed", "failed", "cancelled"}:
            qs = qs.filter(status=status_param)
        return qs

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        execution = self.get_object()
        now = timezone.now()
        # Atomically cancel pending executions; flag running executions for graceful stop between nodes.
        cancelled_pending = WorkflowExecution.objects.filter(
            pk=execution.pk, status="pending"
        ).update(
            cancel_requested=True,
            status="cancelled",
            error_summary="Execution cancelled by user before starting.",
            finished_at=now,
            duration_ms=0,
        )
        if not cancelled_pending:
            WorkflowExecution.objects.filter(pk=execution.pk, status="running").update(
                cancel_requested=True
            )
        execution.refresh_from_db()
        return Response(WorkflowExecutionSerializer(execution).data)
