from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.common.security import decrypt_payload, encrypt_payload, redact_secrets
from apps.common.workspace import get_user_workspace
from apps.executions.services import run_workflow_execution
from apps.webhooks.models import WebhookEndpoint, WebhookEvent, generate_webhook_secret
from apps.workflows.models import Workflow

logger = logging.getLogger(__name__)

# Grace window allowing old secret during rotation so in-flight deliveries succeed.
SECRET_ROTATION_GRACE_SECONDS = 3600


def compute_webhook_signature(secret: str, raw_body: bytes, *, timestamp: str = "") -> str:
    """Compute lowercase hex HMAC-SHA256 signature.

    If `timestamp` is provided, signs `f"{timestamp}.".encode() + raw_body` for replay protection.
    Otherwise signs `raw_body` directly.
    """
    message = f"{timestamp}.".encode("utf-8") + raw_body if timestamp else raw_body
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def _normalize_signature_header(raw_sig: str) -> str:
    sig = (raw_sig or "").strip()
    if sig.lower().startswith("sha256="):
        sig = sig[7:].strip()
    return sig.lower()


def _active_webhook_secrets(endpoint: WebhookEndpoint) -> list[str]:
    secrets_list: list[str] = []
    if endpoint.encrypted_secret:
        primary = str(decrypt_payload(endpoint.encrypted_secret).get("secret", ""))
        if primary:
            secrets_list.append(primary)
    if endpoint.previous_encrypted_secret and endpoint.secret_rotated_at:
        grace_cutoff = timezone.now() - timedelta(seconds=SECRET_ROTATION_GRACE_SECONDS)
        if endpoint.secret_rotated_at >= grace_cutoff:
            try:
                prev = str(decrypt_payload(endpoint.previous_encrypted_secret).get("secret", ""))
                if prev:
                    secrets_list.append(prev)
            except Exception:
                pass
    return secrets_list


class WebhookEventSerializer(serializers.ModelSerializer):
    webhook_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = WebhookEvent
        fields = [
            "id",
            "webhook_id",
            "idempotency_key",
            "status_code",
            "signature_valid",
            "execution_id",
            "received_at",
        ]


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
            "require_timestamp",
            "max_timestamp_skew_seconds",
            "secret_rotated_at",
            "total_events",
            "last_triggered_at",
            "created_at",
            "secret",
        ]
        read_only_fields = [
            "public_webhook_id",
            "secret_rotated_at",
            "total_events",
            "last_triggered_at",
        ]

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

    def perform_update(self, serializer):
        instance = self.get_object()
        wf_id = serializer.validated_data.pop("workflow_id", None)
        new_secret = serializer.validated_data.pop("secret", None)
        kwargs: dict = {}
        if wf_id is not None:
            wf = Workflow.objects.filter(id=wf_id, workspace=instance.workspace).first()
            if not wf:
                raise serializers.ValidationError({"workflow_id": "Workflow not found in your workspace."})
            kwargs["workflow"] = wf
        if new_secret is not None:
            cleaned = new_secret.strip()
            if cleaned:
                kwargs["previous_encrypted_secret"] = instance.encrypted_secret
                kwargs["encrypted_secret"] = encrypt_payload({"secret": cleaned})
                kwargs["secret_rotated_at"] = timezone.now()
            else:
                kwargs["previous_encrypted_secret"] = ""
                kwargs["encrypted_secret"] = ""
                kwargs["secret_rotated_at"] = timezone.now()
        serializer.save(**kwargs)

    @action(detail=True, methods=["post"], url_path="rotate-secret")
    def rotate_secret(self, request, pk=None):
        """Rotate the webhook HMAC secret securely and return the new secret once."""
        endpoint = self.get_object()
        supplied = str(request.data.get("secret", "") or "").strip()
        new_secret = supplied or generate_webhook_secret()
        if len(new_secret) < 16:
            return Response(
                {"detail": "Webhook secret must be at least 16 characters long."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        endpoint.previous_encrypted_secret = endpoint.encrypted_secret
        endpoint.encrypted_secret = encrypt_payload({"secret": new_secret})
        endpoint.secret_rotated_at = timezone.now()
        endpoint.save(
            update_fields=["previous_encrypted_secret", "encrypted_secret", "secret_rotated_at"]
        )
        return Response(
            {
                "id": str(endpoint.id),
                "has_secret": True,
                "secret_rotated_at": endpoint.secret_rotated_at,
                "grace_seconds": SECRET_ROTATION_GRACE_SECONDS,
                "secret": new_secret,
                "detail": "Webhook secret rotated. Store this secret safely; it will not be shown again.",
            }
        )

    @action(detail=True, methods=["get"])
    def events(self, request, pk=None):
        endpoint = self.get_object()
        qs = endpoint.events.all()[:50]
        return Response(WebhookEventSerializer(qs, many=True).data)


class PublicWebhookReceiverView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "webhook"

    def post(self, request, public_webhook_id: str):
        max_bytes = int(getattr(settings, "MAX_PAYLOAD_BYTES", 1_048_576))
        content_length = request.META.get("CONTENT_LENGTH")
        if content_length:
            try:
                if int(content_length) > max_bytes:
                    return Response(
                        {"detail": "Payload exceeds maximum allowed size."},
                        status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    )
            except ValueError:
                return Response({"detail": "Invalid Content-Length header."}, status=status.HTTP_400_BAD_REQUEST)

        raw_body = request.body or b""
        if len(raw_body) > max_bytes:
            return Response(
                {"detail": "Payload exceeds maximum allowed size."},
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )

        endpoint = (
            WebhookEndpoint.objects.select_related("workflow__workspace__owner")
            .filter(public_webhook_id=public_webhook_id, is_active=True)
            .first()
        )
        if not endpoint:
            return Response({"detail": "Webhook endpoint not found or inactive."}, status=status.HTTP_404_NOT_FOUND)

        if endpoint.mode == "production" and endpoint.workflow.status != "active":
            return Response(
                {"detail": "Production webhook accepts events only for active workflows."},
                status=status.HTTP_409_CONFLICT,
            )

        # HMAC SHA-256 signature verification and optional timestamp replay protection
        signature_valid = True
        if endpoint.encrypted_secret:
            try:
                active_secrets = _active_webhook_secrets(endpoint)
            except Exception:
                logger.error("Failed to decrypt secret for webhook_id=%s", endpoint.public_webhook_id)
                return Response(
                    {"detail": "Webhook signature verification is temporarily unavailable."},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            provided_sig = _normalize_signature_header(request.headers.get("X-FlowCraft-Signature", ""))
            if not provided_sig:
                return Response({"detail": "Missing X-FlowCraft-Signature header."}, status=status.HTTP_401_UNAUTHORIZED)

            timestamp_hdr = request.headers.get("X-FlowCraft-Timestamp", "").strip()
            if endpoint.require_timestamp and not timestamp_hdr:
                return Response(
                    {"detail": "Missing X-FlowCraft-Timestamp header."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )

            if timestamp_hdr:
                try:
                    req_ts = int(timestamp_hdr)
                except ValueError:
                    return Response(
                        {"detail": "Invalid X-FlowCraft-Timestamp header."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                skew = abs(int(time.time()) - req_ts)
                max_skew = int(endpoint.max_timestamp_skew_seconds or 300)
                if skew > max_skew:
                    return Response(
                        {"detail": "Webhook timestamp is outside the allowed replay window."},
                        status=status.HTTP_401_UNAUTHORIZED,
                    )

            matched = False
            for secret in active_secrets:
                if timestamp_hdr:
                    expected_ts_sig = compute_webhook_signature(secret, raw_body, timestamp=timestamp_hdr)
                    if hmac.compare_digest(provided_sig, expected_ts_sig):
                        matched = True
                        break
                if not endpoint.require_timestamp:
                    expected_raw_sig = compute_webhook_signature(secret, raw_body)
                    if hmac.compare_digest(provided_sig, expected_raw_sig):
                        matched = True
                        break

            if not matched:
                logger.warning("Rejected invalid webhook signature for %s", endpoint.public_webhook_id)
                return Response({"detail": "Invalid webhook signature."}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
        except (json.JSONDecodeError, UnicodeDecodeError):
            return Response({"detail": "Request body must be valid UTF-8 JSON."}, status=status.HTTP_400_BAD_REQUEST)

        # Idempotency protection against duplicate deliveries
        idem_key = (
            request.headers.get("Idempotency-Key", "").strip()
            or hashlib.sha256(raw_body).hexdigest()
        )[:128]
        existing = WebhookEvent.objects.filter(webhook=endpoint, idempotency_key=idem_key).first()
        if existing:
            return Response(
                {
                    "status": "duplicate_ignored",
                    "execution_id": str(existing.execution_id) if existing.execution_id else None,
                },
                status=status.HTTP_200_OK,
            )

        sanitized_payload = redact_secrets(payload if isinstance(payload, dict) else {"body": payload})
        try:
            event = WebhookEvent.objects.create(
                webhook=endpoint,
                idempotency_key=idem_key,
                status_code=200,
                signature_valid=signature_valid,
                payload_preview=sanitized_payload,
            )
        except IntegrityError:
            existing = WebhookEvent.objects.filter(webhook=endpoint, idempotency_key=idem_key).first()
            return Response(
                {
                    "status": "duplicate_ignored",
                    "execution_id": str(existing.execution_id) if existing and existing.execution_id else None,
                },
                status=status.HTTP_200_OK,
            )

        execution = run_workflow_execution(
            workflow=endpoint.workflow,
            trigger_type=f"webhook:{endpoint.mode}",
            trigger_input=payload if isinstance(payload, dict) else {"body": payload},
            idempotency_key=f"wh:{endpoint.id}:{idem_key}",
            # Trusted server-side identity only (never derived from webhook request body/headers)
            actor_user=endpoint.workflow.workspace.owner,
            actor_type="webhook",
        )

        event.execution_id = execution.id
        event.save(update_fields=["execution_id"])
        endpoint.total_events += 1
        endpoint.last_triggered_at = timezone.now()
        endpoint.save(update_fields=["total_events", "last_triggered_at"])

        return Response(
            {
                "status": execution.status,
                "execution_id": str(execution.id),
                "workflow_id": str(endpoint.workflow_id),
            },
            status=status.HTTP_200_OK,
        )
