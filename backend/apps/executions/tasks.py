from celery import shared_task
from apps.executions.models import WorkflowExecution
from apps.executions.services import execute_existing_record


@shared_task(bind=True, max_retries=0)
def execute_workflow_task(self, execution_id: str) -> str:
    execution = WorkflowExecution.objects.select_related("workflow").get(pk=execution_id)
    finished = execute_existing_record(execution)
    return finished.status
