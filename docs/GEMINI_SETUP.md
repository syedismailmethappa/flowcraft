# Google Gemini API Setup

Gemini nodes (`gemini_ai`, `text_summarizer`, `text_classifier`, `text_generator`, `information_extractor`, `sentiment_analysis`, `structured_json`) run exclusively on the Django backend using the official `google-genai` Python SDK.

## Option 1: Backend Environment Variable (Recommended for Personal / Single Workspace)

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and create an API key.
2. Add it to `backend/.env` (local) or `.env.production` on Oracle Cloud (production):
   ```env
   GEMINI_API_KEY=your_api_key_here
   GEMINI_DEFAULT_MODEL=gemini-3.5-flash-lite
   ```
3. Restart Django (or run `./scripts/oracle/update.sh` on Oracle Cloud).

## Option 2: Encrypted Credentials Vault (Per Workspace)

1. Sign in to FlowCraft AI and go to **Credentials**.
2. Click **Add Credential** -> select **Google Gemini API Key**.
3. Paste your API key (it is encrypted with Fernet using `FIELD_ENCRYPTION_KEY` before saving).
4. Select that credential on any Gemini workflow node.

## Test the Connection

- From the **Integrations** page, click **Test Connection** on the **Google Gemini API** card.
- Or from **Credentials**, click **Test** on your saved Gemini credential.
- The backend runs a lightweight `client.models.get(model=...)` call via `POST /api/v1/integrations/test/` without sending prompts or exposing the key.

## Common Errors

| Status | Meaning | Fix |
|---|---|---|
| `unconfigured` | Key is blank in `.env` and no credential selected | Set `GEMINI_API_KEY` or add a Vault credential |
| `invalid` (401/403) | Key rejected or restricted | Verify the key in Google AI Studio |
| `quota_exceeded` (429) | Free-tier rate limit or quota reached | Wait and retry, or check billing/limits |
| `model_not_found` (404) | Configured model name unavailable for your key | Verify `GEMINI_DEFAULT_MODEL` |
| `timeout` | Outbound network blocked or timed out | Check firewall/proxy settings |
