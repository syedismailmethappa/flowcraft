from __future__ import annotations

import logging
import time
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.common.security import redact_secrets
from apps.executions.models import NodeExecution, WorkflowExecution
from apps.workflows.models import Workflow
from apps.workspaces.models import WorkspaceMembership
from engine.executor import execute_workflow_graph

logger = logging.getLogger(__name__)


def infer_actor_type(trigger_type: str) -> str:
    tt = str(trigger_type or "").strip().lower()
    if tt == "schedule":
        return "schedule"
    if tt.startswith("webhook"):
        return "webhook"
    if tt == "system":
        return "system"
    return "user"


def user_has_workspace_access(user, workspace_id) -> bool:
    """Verify the user is active and still owns or belongs to the workspace."""
    if user is None or not getattr(user, "is_active", False):
        return False
    return (
        WorkspaceMembership.objects.filter(workspace_id=workspace_id, user=user).exists()
        or str(getattr(user, "id", "")) == str(
            Workflow.objects.filter(workspace_id=workspace_id)
            .values_list("workspace__owner_id", flat=True)
            .first()
            or ""
        )
    )


def resolve_execution_actor(execution: WorkflowExecution, *, explicit_actor=None):
    """Resolve and strictly re-validate the execution identity at runtime.

    Rules:
    - Never grants staff/admin privileges.
    - Never silently falls back to a workspace owner when a user-initiated actor was
      deleted, deactivated, or removed from the workspace (fail closed).
    - Schedule/webhook executions run under the recorded creator or workspace owner
      only while that account remains active and authorized for the workspace.
    """
    actor = explicit_actor if explicit_actor is not None else execution.initiated_by
    actor_type = execution.actor_type or infer_actor_type(execution.trigger_type)

    if actor_type == "user":
        if actor is None:
            raise PermissionError(
                "Initiating user account is missing or has been deleted. Execution aborted."
            )
        if not getattr(actor, "is_active", False):
            raise PermissionError("Initiating user account is inactive. Execution aborted.")
        if not _is_member_or_owner(actor, execution.workspace):
            raise PermissionError(
                "Initiating user no longer has access to this workspace. Execution aborted."
            )
        return actor

    # Schedule or webhook background run: use recorded creator (schedule) or workspace owner.
    if actor is None and actor_type in {"schedule", "webhook"}:
        actor = getattr(execution.workspace, "owner", None)

    if actor is None:
        raise PermissionError(
            f"No active execution identity is available for {actor_type} workflow run."
        )
    if not getattr(actor, "is_active", False):
        raise PermissionError(
            f"Execution identity for {actor_type} workflow run is inactive."
        )
    if not _is_member_or_owner(actor, execution.workspace):
        raise PermissionError(
            f"Execution identity for {actor_type} workflow run no longer belongs to this workspace."
        )
    return actor


def _is_member_or_owner(user, workspace) -> bool:
    if workspace is None or user is None:
        return False
    if str(getattr(workspace, "owner_id", "")) == str(getattr(user, "id", "")):
        return True
    return WorkspaceMembership.objects.filter(workspace_id=workspace.id, user=user).exists()


def claim_execution(execution: WorkflowExecution, *, worker_name: str = "") -> bool:
    """Atomically transition a pending execution to running.

    Returns True only for the single caller that successfully claimed the record,
    preventing duplicate execution under redelivered Celery tasks.
    """
    now = timezone.now()
    updated = WorkflowExecution.objects.filter(
        pk=execution.pk,
        status="pending",
        cancel_requested=False,
    ).update(
        status="running",
        started_at=now,
        claimed_at=now,
        worker_name=(worker_name or "")[:160],
    )
    if updated == 1:
        execution.status = "running"
        execution.started_at = now
        execution.claimed_at = now
        execution.worker_name = (worker_name or "")[:160]
        return True
    return False


def _finalize_execution(
    execution: WorkflowExecution,
    *,
    status: str,
    error_summary: str | None = None,
    final_output: Any = None,
    duration_ms: int | None = None,
) -> WorkflowExecution:
    finished_at = timezone.now()
    if duration_ms is None and execution.started_at:
        duration_ms = max(0, int((finished_at - execution.started_at).total_seconds() * 1000))

    # Atomically finalize only non-terminal executions so cancellation is never overwritten.
    redacted_output = redact_secrets(final_output) if final_output is not None else None
    updated = (
        WorkflowExecution.objects.filter(pk=execution.pk)
        .exclude(status__in=["completed", "failed", "cancelled"])
        .update(
            status=status,
            error_summary=error_summary,
            final_output=redacted_output,
            finished_at=finished_at,
            duration_ms=duration_ms,
        )
    )
    if updated == 0:
        execution.refresh_from_db()
        return execution

    execution.status = status
    execution.error_summary = error_summary
    execution.final_output = redacted_output
    execution.finished_at = finished_at
    execution.duration_ms = duration_ms

    workflow = execution.workflow
    workflow.last_execution_at = execution.finished_at
    workflow.last_execution_status = execution.status
    workflow.save(update_fields=["last_execution_at", "last_execution_status"])
    return execution


def execute_existing_record(
    execution: WorkflowExecution,
    *,
    actor_user=None,
    worker_name: str = "",
) -> WorkflowExecution:
    if not claim_execution(execution, worker_name=worker_name):
        execution.refresh_from_db()
        if execution.status == "pending" and execution.cancel_requested:
            return _finalize_execution(
                execution,
                status="cancelled",
                error_summary="Execution cancelled before starting.",
                duration_ms=0,
            )
        logger.info(
            "Skipping duplicate/non-pending execution id=%s status=%s",
            execution.id,
            execution.status,
        )
        return execution

    t0 = time.perf_counter()
    try:
        resolved_actor = resolve_execution_actor(execution, explicit_actor=actor_user)
    except PermissionError as exc:
        return _finalize_execution(
            execution,
            status="failed",
            error_summary=str(exc),
            duration_ms=int((time.perf_counter() - t0) * 1000),
        )

    workflow = execution.workflow

    def is_cancelled() -> bool:
        execution.refresh_from_db(fields=["cancel_requested"])
        return bool(execution.cancel_requested)

    def on_node_start(rec: dict[str, Any]) -> None:
        NodeExecution.objects.update_or_create(
            execution=execution,
            node_id=rec["node_id"],
            defaults={
                "node_name": rec["node_name"],
                "node_type": rec["node_type"],
                "status": "running",
                "started_at": rec["started_at"],
                "input_data": rec.get("input_data"),
                "error_message": None,
            },
        )

    def on_node_record(rec: dict[str, Any]) -> None:
        NodeExecution.objects.update_or_create(
            execution=execution,
            node_id=rec["node_id"],
            defaults={
                "node_name": rec["node_name"],
                "node_type": rec["node_type"],
                "status": rec["status"],
                "started_at": rec["started_at"],
                "finished_at": rec["finished_at"],
                "duration_ms": rec["duration_ms"],
                "retry_count": rec["retry_count"],
                "input_data": rec["input_data"],
                "output_data": rec["output_data"],
                "error_message": rec["error_message"],
            },
        )

    try:
        result = execute_workflow_graph(
            workflow_id=str(workflow.id),
            workspace_id=str(workflow.workspace_id),
            execution_id=str(execution.id),
            nodes=workflow.graph_nodes or [],
            edges=workflow.graph_edges or [],
            trigger_input=execution.trigger_input or {},
            actor_user=resolved_actor,
            is_cancelled=is_cancelled,
            on_node_start=on_node_start,
            on_node_record=on_node_record,
        )
    except Exception as exc:
        logger.exception("Unhandled error executing workflow execution_id=%s", execution.id)
        return _finalize_execution(
            execution,
            status="failed",
            error_summary=f"Unexpected execution error: {str(exc)[:400]}",
            duration_ms=int((time.perf_counter() - t0) * 1000),
        )

    duration_ms = int((time.perf_counter() - t0) * 1000)
    final_status = result.get("status", "failed")
    if final_status not in {"completed", "failed", "cancelled"}:
        final_status = "failed"
    return _finalize_execution(
        execution,
        status=final_status,
        error_summary=result.get("error_summary"),
        final_output=result.get("final_output"),
        duration_ms=duration_ms,
    )


def recover_stale_executions_records(*, max_age_seconds: int | None = None) -> int:
    """Mark stuck running executions as failed after exceeding timeout bounds."""
    timeout_s = max_age_seconds or max(int(getattr(settings, "MAX_EXECUTION_TIMEOUT_SECONDS", 120)) * 2, 300)
    cutoff = timezone.now() - timedelta(seconds=timeout_s)
    stale = WorkflowExecution.objects.select_related("workflow").filter(
        status="running",
        claimed_at__lt=cutoff,
    )
    count = 0
    for execution in stale:
        _finalize_execution(
            execution,
            status="failed",
            error_summary=(
                f"Execution timed out or worker was interrupted (exceeded {timeout_s}s without completion)."
            ),
        )
        NodeExecution.objects.filter(execution=execution, status="running").update(
            status="failed",
            finished_at=timezone.now(),
            error_message="Node interrupted because execution timed out or worker stopped.",
        )
        count += 1
    return count


def _enqueue_celery_execution(execution_id: str) -> None:
    """Submit a committed execution to Celery and record broker errors cleanly if submission fails."""
    from apps.executions.tasks import execute_workflow_task

    try:
        async_result = execute_workflow_task.delay(execution_id)
        WorkflowExecution.objects.filter(pk=execution_id).update(
            celery_task_id=str(getattr(async_result, "id", "") or "")
        )
    except Exception as exc:
        logger.exception("Failed to enqueue Celery task for execution_id=%s", execution_id)
        execution = WorkflowExecution.objects.select_related("workflow").filter(pk=execution_id).first()
        if execution and execution.status == "pending":
            _finalize_execution(
                execution,
                status="failed",
                error_summary=(
                    f"Failed to submit execution to Redis/Celery broker: {str(exc)[:300]}. "
                    "Verify Redis is running and REDIS_URL is reachable."
                ),
                duration_ms=0,
            )


def run_workflow_execution(
    *,
    workflow: Workflow,
    trigger_type: str = "manual",
    trigger_input: dict[str, Any] | None = None,
    idempotency_key: str = "",
    actor_user=None,
    actor_type: str | None = None,
) -> WorkflowExecution:
    if idempotency_key:
        existing = WorkflowExecution.objects.filter(
            workspace=workflow.workspace, idempotency_key=idempotency_key
        ).first()
        if existing:
            return existing

    resolved_actor_type = actor_type or infer_actor_type(trigger_type)
    persisted_actor = actor_user if getattr(actor_user, "pk", None) else None
    actor_email = str(getattr(persisted_actor, "email", "") or "") if persisted_actor else ""

    execution = WorkflowExecution.objects.create(
        workspace=workflow.workspace,
        workflow=workflow,
        workflow_name=workflow.name,
        workflow_version=workflow.current_version,
        trigger_type=trigger_type,
        status="pending",
        idempotency_key=idempotency_key,
        initiated_by=persisted_actor,
        actor_type=resolved_actor_type,
        actor_email_snapshot=actor_email,
        trigger_input=redact_secrets(trigger_input or {}),
    )

    if settings.EXECUTION_MODE == "celery":
        exec_id = str(execution.id)
        transaction.on_commit(lambda: _enqueue_celery_execution(exec_id))
        return execution

    return execute_existing_record(execution, actor_user=actor_user)
