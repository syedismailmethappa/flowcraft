from django.utils import timezone
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.security import decrypt_payload, encrypt_payload, mask_secret
from apps.common.workspace import get_user_workspace
from apps.credentials.models import Credential
from apps.workspaces.models import ActivityLog


class CredentialSerializer(serializers.ModelSerializer):
    secret_payload = serializers.DictField(write_only=True, required=False)

    class Meta:
        model = Credential
        fields = [
            "id",
            "name",
            "credential_type",
            "masked_identifier",
            "status",
            "last_used_at",
            "last_tested_at",
            "created_at",
            "updated_at",
            "secret_payload",
        ]
        read_only_fields = ["masked_identifier", "status", "last_used_at", "last_tested_at"]


class CredentialViewSet(viewsets.ModelViewSet):
    serializer_class = CredentialSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Credential.objects.filter(workspace=get_user_workspace(self.request.user))

    def perform_create(self, serializer):
        ws = get_user_workspace(self.request.user)
        payload = serializer.validated_data.pop("secret_payload", {})
        if not payload:
            raise serializers.ValidationError({"secret_payload": "Secret payload is required."})
        sample_val = str(next(iter(payload.values()), ""))
        cred = serializer.save(
            workspace=ws,
            encrypted_payload=encrypt_payload(payload),
            masked_identifier=mask_secret(sample_val),
        )
        ActivityLog.objects.create(
            workspace=ws,
            actor_email=self.request.user.email,
            action="credential.created",
            target_type="credential",
            target_name=cred.name,
        )

    def perform_update(self, serializer):
        payload = serializer.validated_data.pop("secret_payload", None)
        kwargs = {}
        if payload:
            sample_val = str(next(iter(payload.values()), ""))
            kwargs["encrypted_payload"] = encrypt_payload(payload)
            kwargs["masked_identifier"] = mask_secret(sample_val)
            kwargs["status"] = "untested"
        serializer.save(**kwargs)

    @action(detail=True, methods=["post"])
    def test(self, request, pk=None):
        from django.conf import settings
        from apps.integrations.services import test_gemini_connection, test_gmail_connection

        cred = self.get_object()
        try:
            data = decrypt_payload(cred.encrypted_payload)
            if not data or not all(str(v).strip() for v in data.values()):
                cred.status = "invalid"
                cred.last_tested_at = timezone.now()
                cred.save(update_fields=["status", "last_tested_at"])
                return Response(
                    {"status": "invalid", "detail": "One or more credential fields are empty."},
                    status=400,
                )

            if cred.credential_type == "gemini_api_key":
                result = test_gemini_connection(
                    str(data.get("api_key", "")),
                    model=getattr(settings, "GEMINI_DEFAULT_MODEL", "gemini-helium"),
                )
                cred.status = "valid" if result["ok"] else "invalid"
                cred.last_tested_at = timezone.now()
                cred.save(update_fields=["status", "last_tested_at"])
                return Response(
                    {"status": cred.status, "detail": result["detail"]},
                    status=200 if result["ok"] else 400,
                )

            if cred.credential_type == "gmail_oauth2":
                result = test_gmail_connection(
                    str(data.get("client_id", "")),
                    str(data.get("client_secret", "")),
                    str(data.get("refresh_token", "")),
                )
                cred.status = "valid" if result["ok"] else "invalid"
                cred.last_tested_at = timezone.now()
                cred.save(update_fields=["status", "last_tested_at"])
                return Response(
                    {"status": cred.status, "detail": result["detail"]},
                    status=200 if result["ok"] else 400,
                )

            cred.status = "valid"
            cred.last_tested_at = timezone.now()
            cred.save(update_fields=["status", "last_tested_at"])
            return Response(
                {
                    "status": cred.status,
                    "detail": "Credential decrypted and verified non-empty structure.",
                }
            )
        except Exception:
            cred.status = "invalid"
            cred.last_tested_at = timezone.now()
            cred.save(update_fields=["status", "last_tested_at"])
            return Response({"status": "invalid", "detail": "Stored credential could not be decrypted."}, status=400)
