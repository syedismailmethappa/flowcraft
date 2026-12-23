from django.conf import settings
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.security import decrypt_payload
from apps.common.workspace import get_user_workspace
from apps.credentials.models import Credential
from apps.integrations.services import test_gemini_connection, test_gmail_connection


class IntegrationStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        gmail_ready = bool(
            settings.GOOGLE_GMAIL_CLIENT_ID
            and settings.GOOGLE_GMAIL_CLIENT_SECRET
            and settings.GOOGLE_GMAIL_REFRESH_TOKEN
        )
        return Response(
            [
                {
                    "key": "gemini",
                    "name": "Google Gemini API",
                    "configured": bool(settings.GEMINI_API_KEY),
                    "default_model": settings.GEMINI_DEFAULT_MODEL,
                },
                {
                    "key": "gmail_oauth2",
                    "name": "Gmail API (OAuth2)",
                    "configured": gmail_ready,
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

        secret: dict = {}
        if credential_id:
            ws = get_user_workspace(request.user)
            cred = Credential.objects.filter(id=credential_id, workspace=ws).first()
            if not cred:
                return Response(
                    {"ok": False, "status": "not_found", "detail": "Credential not found in your workspace."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            try:
                secret = decrypt_payload(cred.encrypted_payload)
            except Exception:
                return Response(
                    {"ok": False, "status": "invalid", "detail": "Stored credential could not be decrypted."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if integration == "gemini":
            api_key = str(secret.get("api_key") or settings.GEMINI_API_KEY or "").strip()
            model = str(request.data.get("model") or settings.GEMINI_DEFAULT_MODEL or "gemini-helium").strip()
            result = test_gemini_connection(api_key, model=model)
            return Response(result, status=status.HTTP_200_OK if result["ok"] else status.HTTP_400_BAD_REQUEST)

        client_id = str(secret.get("client_id") or settings.GOOGLE_GMAIL_CLIENT_ID or "").strip()
        client_secret = str(secret.get("client_secret") or settings.GOOGLE_GMAIL_CLIENT_SECRET or "").strip()
        refresh_token = str(secret.get("refresh_token") or settings.GOOGLE_GMAIL_REFRESH_TOKEN or "").strip()
        result = test_gmail_connection(client_id, client_secret, refresh_token)
        return Response(result, status=status.HTTP_200_OK if result["ok"] else status.HTTP_400_BAD_REQUEST)

