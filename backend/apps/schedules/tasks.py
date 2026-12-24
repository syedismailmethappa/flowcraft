from __future__ import annotations

import logging
from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.utils import timezone

from apps.executions.services import run_workflow_execution
from apps.schedules.models import Schedule
from apps.schedules.views import compute_next_run

logger = logging.getLogger(__name__)

# Slots older than this threshold are treated as missed runs when missed_run_policy == "skip".
MISSED_RUN_GRACE_SECONDS = 120


# Heartbeat key written on every Beat cycle so /api/v1/system/diagnostics/ reports live status.
SCHEDULER_HEARTBEAT_KEY = "flowcraft:beat:heartbeat"
SCHEDULER_HEARTBEAT_TTL_SECONDS = 180


def _record_scheduler_heartbeat() -> None:
    redis_url = str(getattr(settings, "REDIS_URL", "") or "").strip()
    if not redis_url:
        return
    try:
        import redis

        client = redis.Redis.from_url(redis_url, socket_connect_timeout=1.5, socket_timeout=1.5)
        client.set(SCHEDULER_HEARTBEAT_KEY, timezone.now().isoformat(), ex=SCHEDULER_HEARTBEAT_TTL_SECONDS)
    except Exception:
        logger.debug("Could not write scheduler heartbeat to Redis.")


@shared_task
def dispatch_due_schedules() -> int:
    """Called periodically by Celery Beat to dispatch due schedules atomically without duplicates."""
    if getattr(settings, "EXECUTION_MODE", "sync") != "celery":
        return 0

    _record_scheduler_heartbeat()
    now = timezone.now()
    due_ids = list(
        Schedule.objects.filter(
            is_enabled=True,
            next_run_at__lte=now,
            workflow__status="active",
        ).values_list("id", flat=True)
    )

    dispatched = 0
    for sched_id in due_ids:
        schedule = (
            Schedule.objects.select_related("workflow", "workspace", "workspace__owner", "created_by")
            .filter(pk=sched_id, is_enabled=True)
            .first()
        )
        if not schedule or not schedule.next_run_at or schedule.workflow.status != "active":
            continue

        due_at = schedule.next_run_at
        try:
            next_run = compute_next_run(schedule.cron_expression, schedule.timezone, base_dt=now)
        except Exception as exc:
            Schedule.objects.filter(pk=schedule.pk).update(
                last_status="failed",
                last_error=f"Invalid schedule configuration: {str(exc)[:300]}",
            )
            logger.error("Invalid cron/timezone on schedule %s: %s", schedule.id, exc)
            continue

        # Atomic slot claim: only one scheduler instance can advance this exact due_at value.
        claimed = Schedule.objects.filter(
            pk=schedule.pk,
            is_enabled=True,
            next_run_at=due_at,
        ).update(
            next_run_at=next_run,
            last_run_at=now,
        )
        if claimed != 1:
            continue

        is_missed = (now - due_at) > timedelta(seconds=MISSED_RUN_GRACE_SECONDS)
        if is_missed and schedule.missed_run_policy == "skip":
            Schedule.objects.filter(pk=schedule.pk).update(
                last_status="skipped",
                last_error=f"Skipped missed run slot {due_at.isoformat()} (older than {MISSED_RUN_GRACE_SECONDS}s).",
            )
            continue

        actor = schedule.created_by or schedule.workspace.owner
        slot_key = f"sched:{schedule.id}:{due_at.isoformat()}"
        try:
            execution = run_workflow_execution(
                workflow=schedule.workflow,
                trigger_type="schedule",
                trigger_input={
                    "schedule_id": str(schedule.id),
                    "cron": schedule.cron_expression,
                    "scheduled_for": due_at.isoformat(),
                },
                idempotency_key=slot_key,
                actor_user=actor,
                actor_type="schedule",
            )
            Schedule.objects.filter(pk=schedule.pk).update(
                last_status="dispatched",
                last_error="",
                last_execution_id=execution.id,
            )
            dispatched += 1
        except Exception as exc:
            Schedule.objects.filter(pk=schedule.pk).update(
                last_status="failed",
                last_error=f"Failed to dispatch schedule: {str(exc)[:400]}",
            )
            logger.exception("Failed to dispatch schedule id=%s", schedule.id)

    return dispatched
