from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("webhooks", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="webhookendpoint",
            name="max_timestamp_skew_seconds",
            field=models.PositiveIntegerField(default=300),
        ),
        migrations.AddField(
            model_name="webhookendpoint",
            name="previous_encrypted_secret",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="webhookendpoint",
            name="require_timestamp",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="webhookendpoint",
            name="secret_rotated_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
