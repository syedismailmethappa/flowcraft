from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("schedules", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="schedule",
            name="created_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="created_schedules",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="schedule",
            name="last_error",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="schedule",
            name="last_execution_id",
            field=models.UUIDField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="schedule",
            name="last_status",
            field=models.CharField(blank=True, max_length=24),
        ),
        migrations.AddField(
            model_name="schedule",
            name="missed_run_policy",
            field=models.CharField(
                choices=[
                    ("skip", "Skip missed runs"),
                    ("run_once", "Run once when recovered"),
                ],
                default="skip",
                max_length=20,
            ),
        ),
    ]
