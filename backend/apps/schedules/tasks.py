from celery import shared_task
from django.utils import timezone
from apps.executions.services import run_workflow_execution
from apps.schedules.models import Schedule
from apps.schedules.views import compute_next_run


@shared_task
def dispatch_due_schedules() -> int:
    """Called periodically by Celery Beat to run due schedules with duplicate protection."""
    now = timezone.now()
    due = Schedule.objects.select_related("workflow").filter(
        is_enabled=True, next_run_at__lte=now, workflow__status="active"
    )
    count = 0
    for schedule in due:
        slot_key = f"sched:{schedule.id}:{schedule.next_run_at.isoformat()}"
        run_workflow_execution(
            workflow=schedule.workflow,
            trigger_type="schedule",
            trigger_input={"schedule_id": str(schedule.id), "cron": schedule.cron_expression},
            idempotency_key=slot_key,
        )
        schedule.last_run_at = now
        schedule.next_run_at = compute_next_run(schedule.cron_expression, schedule.timezone)
        schedule.save(update_fields=["last_run_at", "next_run_at"])
        count += 1
    return count
