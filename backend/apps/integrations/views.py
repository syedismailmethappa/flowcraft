from django.conf import settings
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.security import decrypt_payload
from apps.common.workspace import get_user_workspace
from apps.credentials.models import Credential
from apps.integrations.services import (
    is_gemini_env_configured,
    is_gmail_env_configured,
    test_gemini_connection,
    test_gmail_connection,
    user_can_use_env_credentials,
)


class IntegrationStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        can_use_env = user_can_use_env_credentials(request.user)
        gemini_ready = is_gemini_env_configured()
        gmail_ready = is_gmail_env_configured()
        return Response(
            [
                {
                    "key": "gemini",
                    "name": "Google Gemini API",
                    "configured": gemini_ready,
                    "can_use_env": gemini_ready and can_use_env,
                    "default_model": settings.GEMINI_DEFAULT_MODEL,
                },
                {
                    "key": "gmail_oauth2",
                    "name": "Gmail API (OAuth2)",
                    "configured": gmail_ready,
                    "can_use_env": gmail_ready and can_use_env,
                },
                {
                    "key": "console_email",
                    "name": "Django Console Email",
                    "configured": True,
                    "backend": settings.EMAIL_BACKEND,
                },
                {
                    "key": "http_ssrf",
                    "name": "HTTP Request (SSRF Protected)",
                    "configured": True,
                    "dev_allowlist": settings.HTTP_DEV_ALLOWLIST,
                },
            ]
        )


class IntegrationTestConnectionView(APIView):
    """Run a lightweight real connection check for Gemini or Gmail OAuth2 without side effects."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        integration = str(request.data.get("integration", "")).strip()
        credential_id = request.data.get("credential_id")

        if integration not in {"gemini", "gmail_oauth2"}:
            return Response(
                {"ok": False, "status": "invalid_request", "detail": "Integration must be 'gemini' or 'gmail_oauth2'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        expected_type = "gemini_api_key" if integration == "gemini" else "gmail_oauth2"
        secret: dict = {}
        if credential_id:
            ws = get_user_workspace(request.user)
            cred = Credential.objects.filter(id=credential_id, workspace=ws).first()
            if not cred:
                return Response(
                    {"ok": False, "status": "not_found", "detail": "Credential not found in your workspace."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if cred.credential_type != expected_type:
                return Response(
                    {
                        "ok": False,
                        "status": "invalid_type",
                        "detail": f"Credential type mismatch: expected '{expected_type}'.",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                secret = decrypt_payload(cred.encrypted_payload)
            except Exception:
                return Response(
                    {"ok": False, "status": "invalid", "detail": "Stored credential could not be decrypted."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            if not user_can_use_env_credentials(request.user):
                return Response(
                    {
                        "ok": False,
                        "status": "forbidden",
                        "detail": (
                            "You are not authorized to use shared backend environment credentials. "
                            "Add your own credential in the Credentials Vault."
                        ),
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        if integration == "gemini":
            api_key = str(secret.get("api_key") if credential_id else settings.GEMINI_API_KEY).strip()
            model = str(request.data.get("model") or settings.GEMINI_DEFAULT_MODEL or "gemini-helium").strip()
            result = test_gemini_connection(api_key, model=model)
            return Response(result, status=status.HTTP_200_OK if result["ok"] else status.HTTP_400_BAD_REQUEST)

        if credential_id:
            client_id = str(secret.get("client_id", "")).strip()
            client_secret = str(secret.get("client_secret", "")).strip()
            refresh_token = str(secret.get("refresh_token", "")).strip()
        else:
            client_id = str(settings.GOOGLE_GMAIL_CLIENT_ID or "").strip()
            client_secret = str(settings.GOOGLE_GMAIL_CLIENT_SECRET or "").strip()
            refresh_token = str(settings.GOOGLE_GMAIL_REFRESH_TOKEN or "").strip()
        result = test_gmail_connection(client_id, client_secret, refresh_token)
        return Response(result, status=status.HTTP_200_OK if result["ok"] else status.HTTP_400_BAD_REQUEST)

