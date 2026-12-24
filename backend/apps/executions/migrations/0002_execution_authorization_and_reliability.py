from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("executions", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="workflowexecution",
            name="actor_email_snapshot",
            field=models.EmailField(blank=True, max_length=254),
        ),
        migrations.AddField(
            model_name="workflowexecution",
            name="actor_type",
            field=models.CharField(
                choices=[
                    ("user", "User"),
                    ("schedule", "Schedule"),
                    ("webhook", "Webhook"),
                    ("system", "System"),
                ],
                default="user",
                max_length=24,
            ),
        ),
        migrations.AddField(
            model_name="workflowexecution",
            name="celery_task_id",
            field=models.CharField(blank=True, db_index=True, max_length=120),
        ),
        migrations.AddField(
            model_name="workflowexecution",
            name="claimed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="workflowexecution",
            name="initiated_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="initiated_executions",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="workflowexecution",
            name="worker_name",
            field=models.CharField(blank=True, max_length=160),
        ),
        migrations.AddIndex(
            model_name="workflowexecution",
            index=models.Index(
                fields=["status", "claimed_at"], name="executions__status_claimed_idx"
            ),
        ),
    ]
