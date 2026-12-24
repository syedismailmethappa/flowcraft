from __future__ import annotations

import logging

from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from django.utils import timezone

from apps.executions.models import NodeExecution, WorkflowExecution
from apps.executions.services import (
    _finalize_execution,
    execute_existing_record,
    recover_stale_executions_records,
)

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=0, acks_late=True, reject_on_worker_lost=False)
def execute_workflow_task(self, execution_id: str) -> str:
    """Execute a persisted workflow execution safely with identity re-validation."""
    execution = (
        WorkflowExecution.objects.select_related(
            "workflow",
            "workspace",
            "workspace__owner",
            "initiated_by",
        )
        .filter(pk=execution_id)
        .first()
    )
    if not execution:
        logger.warning("Execution %s not found; ignoring task delivery.", execution_id)
        return "missing"

    worker_name = str(getattr(self.request, "hostname", "") or "")
    try:
        finished = execute_existing_record(execution, worker_name=worker_name)
        return finished.status
    except SoftTimeLimitExceeded:
        logger.error("Soft time limit exceeded for execution_id=%s", execution_id)
        execution.refresh_from_db()
        if execution.status in {"pending", "running"}:
            _finalize_execution(
                execution,
                status="failed",
                error_summary="Execution exceeded the configured time limit and was stopped.",
            )
            NodeExecution.objects.filter(execution=execution, status="running").update(
                status="failed",
                finished_at=timezone.now(),
                error_message="Node exceeded execution time limit.",
            )
        return "failed"


@shared_task(max_retries=0)
def recover_stale_executions() -> int:
    """Periodic task marking interrupted/stuck running executions as failed."""
    return recover_stale_executions_records()
