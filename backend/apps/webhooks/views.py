import hashlib
import hmac
import json

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.common.security import decrypt_payload, encrypt_payload, redact_secrets
from apps.common.workspace import get_user_workspace
from apps.executions.services import run_workflow_execution
from apps.webhooks.models import WebhookEndpoint, WebhookEvent
from apps.workflows.models import Workflow


class WebhookEndpointSerializer(serializers.ModelSerializer):
    workflow_id = serializers.UUIDField()
    workflow_name = serializers.CharField(source="workflow.name", read_only=True)
    endpoint_url = serializers.SerializerMethodField()
    has_secret = serializers.SerializerMethodField()
    secret = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = WebhookEndpoint
        fields = [
            "id",
            "public_webhook_id",
            "workflow_id",
            "workflow_name",
            "endpoint_url",
            "mode",
            "is_active",
            "has_secret",
            "total_events",
            "last_triggered_at",
            "created_at",
            "secret",
        ]
        read_only_fields = ["public_webhook_id", "total_events", "last_triggered_at"]

    def get_endpoint_url(self, obj) -> str:
        req = self.context.get("request")
        base = req.build_absolute_uri("/").rstrip("/") if req else "http://127.0.0.1:8000"
        return f"{base}/api/v1/webhooks/{obj.public_webhook_id}/"

    def get_has_secret(self, obj) -> bool:
        return bool(obj.encrypted_secret)


class WebhookEndpointViewSet(viewsets.ModelViewSet):
    serializer_class = WebhookEndpointSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return WebhookEndpoint.objects.select_related("workflow").filter(
            workspace=get_user_workspace(self.request.user)
        )

    def perform_create(self, serializer):
        ws = get_user_workspace(self.request.user)
        wf_id = serializer.validated_data.pop("workflow_id")
        secret = serializer.validated_data.pop("secret", "").strip()
        wf = Workflow.objects.filter(id=wf_id, workspace=ws).first()
        if not wf:
            raise serializers.ValidationError({"workflow_id": "Workflow not found in your workspace."})
        serializer.save(
            workspace=ws,
            workflow=wf,
            encrypted_secret=encrypt_payload({"secret": secret}) if secret else "",
        )


class PublicWebhookReceiverView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "webhook"

    def post(self, request, public_webhook_id: str):
        raw_body = request.body or b""
        if len(raw_body) > getattr(settings, "MAX_PAYLOAD_BYTES", 1_048_576):
            return Response({"detail": "Payload exceeds maximum allowed size."}, status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)

        endpoint = (
            WebhookEndpoint.objects.select_related("workflow__workspace__owner")
            .filter(public_webhook_id=public_webhook_id, is_active=True)
            .first()
        )
        if not endpoint:
            return Response({"detail": "Webhook endpoint not found or inactive."}, status=404)

        if endpoint.mode == "production" and endpoint.workflow.status != "active":
            return Response({"detail": "Production webhook accepts events only for active workflows."}, status=409)

        # HMAC SHA-256 signature verification when a secret is configured
        signature_valid = True
        if endpoint.encrypted_secret:
            expected_secret = str(decrypt_payload(endpoint.encrypted_secret).get("secret", ""))
            provided_sig = request.headers.get("X-FlowCraft-Signature", "").strip()
            computed = hmac.new(expected_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
            if not hmac.compare_digest(provided_sig, computed):
                signature_valid = False
                return Response({"detail": "Invalid webhook signature."}, status=401)

        try:
            payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
        except json.JSONDecodeError:
            return Response({"detail": "Request body must be valid JSON."}, status=400)

        # Idempotency protection against duplicate deliveries
        idem_key = request.headers.get("Idempotency-Key") or hashlib.sha256(raw_body).hexdigest()
        existing = WebhookEvent.objects.filter(webhook=endpoint, idempotency_key=idem_key).first()
        if existing:
            return Response(
                {
                    "status": "duplicate_ignored",
                    "execution_id": str(existing.execution_id) if existing.execution_id else None,
                },
                status=200,
            )

        execution = run_workflow_execution(
            workflow=endpoint.workflow,
            trigger_type=f"webhook:{endpoint.mode}",
            trigger_input=payload if isinstance(payload, dict) else {"body": payload},
            idempotency_key=f"wh:{endpoint.id}:{idem_key}",
            # Trusted server-side identity only (never derived from webhook request body/headers)
            actor_user=endpoint.workflow.workspace.owner,
        )

        WebhookEvent.objects.create(
            webhook=endpoint,
            idempotency_key=idem_key,
            status_code=200,
            signature_valid=signature_valid,
            payload_preview=redact_secrets(payload if isinstance(payload, dict) else {"body": payload}),
            execution_id=execution.id,
        )
        endpoint.total_events += 1
        endpoint.last_triggered_at = timezone.now()
        endpoint.save(update_fields=["total_events", "last_triggered_at"])

        return Response(
            {
                "status": execution.status,
                "execution_id": str(execution.id),
                "workflow_id": str(endpoint.workflow_id),
            },
            status=200,
        )
