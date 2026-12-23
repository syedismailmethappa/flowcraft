import time
from typing import Any
from django.conf import settings
from django.utils import timezone
from apps.common.security import redact_secrets
from apps.executions.models import NodeExecution, WorkflowExecution
from apps.workflows.models import Workflow
from engine.executor import execute_workflow_graph


def execute_existing_record(execution: WorkflowExecution, *, actor_user=None) -> WorkflowExecution:
    workflow = execution.workflow
    execution.status = "running"
    execution.started_at = timezone.now()
    execution.save(update_fields=["status", "started_at"])
    t0 = time.perf_counter()

    def is_cancelled() -> bool:
        execution.refresh_from_db(fields=["cancel_requested"])
        return execution.cancel_requested

    def on_node_record(rec: dict[str, Any]) -> None:
        NodeExecution.objects.create(
            execution=execution,
            node_id=rec["node_id"],
            node_name=rec["node_name"],
            node_type=rec["node_type"],
            status=rec["status"],
            started_at=rec["started_at"],
            finished_at=rec["finished_at"],
            duration_ms=rec["duration_ms"],
            retry_count=rec["retry_count"],
            input_data=rec["input_data"],
            output_data=rec["output_data"],
            error_message=rec["error_message"],
        )

    result = execute_workflow_graph(
        workflow_id=str(workflow.id),
        workspace_id=str(workflow.workspace_id),
        execution_id=str(execution.id),
        nodes=workflow.graph_nodes or [],
        edges=workflow.graph_edges or [],
        trigger_input=execution.trigger_input or {},
        actor_user=actor_user,
        is_cancelled=is_cancelled,
        on_node_record=on_node_record,
    )

    execution.status = result["status"]
    execution.error_summary = result.get("error_summary")
    execution.final_output = result.get("final_output")
    execution.finished_at = timezone.now()
    execution.duration_ms = int((time.perf_counter() - t0) * 1000)
    execution.save(update_fields=["status", "error_summary", "final_output", "finished_at", "duration_ms"])

    workflow.last_execution_at = execution.finished_at
    workflow.last_execution_status = execution.status
    workflow.save(update_fields=["last_execution_at", "last_execution_status"])
    return execution


def run_workflow_execution(
    *,
    workflow: Workflow,
    trigger_type: str = "manual",
    trigger_input: dict[str, Any] | None = None,
    idempotency_key: str = "",
    actor_user=None,
) -> WorkflowExecution:
    if idempotency_key:
        existing = WorkflowExecution.objects.filter(
            workspace=workflow.workspace, idempotency_key=idempotency_key
        ).first()
        if existing:
            return existing

    execution = WorkflowExecution.objects.create(
        workspace=workflow.workspace,
        workflow=workflow,
        workflow_name=workflow.name,
        workflow_version=workflow.current_version,
        trigger_type=trigger_type,
        status="pending",
        idempotency_key=idempotency_key,
        trigger_input=redact_secrets(trigger_input or {}),
    )

    if settings.EXECUTION_MODE == "celery":
        from apps.executions.tasks import execute_workflow_task
        execute_workflow_task.delay(str(execution.id))
        return execution

    return execute_existing_record(execution, actor_user=actor_user)
