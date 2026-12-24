from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any

from celery import shared_task
from django.conf import settings
from django.utils import timezone

from apps.executions.services import run_workflow_execution
from apps.schedules.models import Schedule

logger = logging.getLogger(__name__)

# Slots older than this threshold are treated as missed runs when missed_run_policy == "skip".
MISSED_RUN_GRACE_SECONDS = 120

# Heartbeat key written on every native Beat cycle so /api/v1/system/diagnostics/ reports live status.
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


def dispatch_due_schedules_core(
    *,
    max_runs: int | None = None,
    schedule_id: str | None = None,
    source: str = "celery",
) -> dict[str, Any]:
    """Dispatch due schedules atomically without requiring Redis or Celery Beat.

    Reused by both native Celery Beat (`dispatch_due_schedules`) and the protected
    external cron endpoint (`POST /api/v1/schedules/external-dispatch/`).
    """
    from apps.schedules.views import compute_next_run

    now = timezone.now()
    qs = Schedule.objects.filter(
        is_enabled=True,
        next_run_at__lte=now,
        workflow__status="active",
    ).order_by("next_run_at")
    if schedule_id:
        qs = qs.filter(pk=schedule_id)
    due_ids = list(qs.values_list("id", flat=True))
    if max_runs is not None and max_runs > 0:
        due_ids = due_ids[:max_runs]

    summary: dict[str, Any] = {
        "source": source,
        "checked": len(due_ids),
        "dispatched": 0,
        "skipped": 0,
        "failed": 0,
        "results": [],
    }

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
            summary["failed"] += 1
            summary["results"].append({"schedule_id": str(schedule.id), "status": "failed"})
            continue

        # Atomic slot claim: only one caller (Beat or concurrent external cron) can advance this exact due_at.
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
            summary["skipped"] += 1
            summary["results"].append({"schedule_id": str(schedule.id), "status": "skipped"})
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
                    "scheduler_source": source,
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
            summary["dispatched"] += 1
            summary["results"].append(
                {
                    "schedule_id": str(schedule.id),
                    "status": "dispatched",
                    "execution_id": str(execution.id),
                    "execution_status": execution.status,
                }
            )
        except Exception as exc:
            Schedule.objects.filter(pk=schedule.pk).update(
                last_status="failed",
                last_error=f"Failed to dispatch schedule: {str(exc)[:400]}",
            )
            logger.exception("Failed to dispatch schedule id=%s", schedule.id)
            summary["failed"] += 1
            summary["results"].append({"schedule_id": str(schedule.id), "status": "failed"})

    return summary


@shared_task
def dispatch_due_schedules() -> int:
    """Called periodically by Celery Beat to dispatch due schedules atomically without duplicates."""
    if getattr(settings, "EXECUTION_MODE", "sync") != "celery":
        return 0
    if getattr(settings, "SCHEDULER_MODE", "celery") != "celery":
        return 0

    _record_scheduler_heartbeat()
    result = dispatch_due_schedules_core(source="celery")
    return int(result["dispatched"])
