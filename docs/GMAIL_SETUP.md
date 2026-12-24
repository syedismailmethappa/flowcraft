# Gmail API (OAuth2) Setup

The Gmail Send node sends emails from the Django backend using the official Google API client libraries and an OAuth2 **refresh token** scoped strictly to `https://www.googleapis.com/auth/gmail.send`.

> **Optional for local testing:** If Gmail OAuth2 is not configured, use the **Email Notification (Console)** node to print emails straight to the Django terminal with zero setup.

## Step 1: Create a Google Cloud Project & Enable Gmail API

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (e.g., `FlowCraft AI Local`).
3. Go to **APIs & Services -> Library**, search for **Gmail API**, and click **Enable**.

## Step 2: Configure the OAuth Consent Screen

1. Go to **APIs & Services -> OAuth consent screen**.
2. Choose **External** (for personal Gmail accounts).
3. Fill in app name (`FlowCraft AI`), user support email, and developer contact email.
4. Under **Scopes**, add:
   - `https://www.googleapis.com/auth/gmail.send`
5. Under **Test users**, add your own Gmail address (required while app status is **Testing**).

## Step 3: Create an OAuth 2.0 Client ID

1. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**.
2. Application type: **Web application**.
3. Under **Authorized redirect URIs**, add:
   - `https://developers.google.com/oauthplayground`
4. Copy the **Client ID** and **Client Secret**. Never commit downloaded JSON files (`*client_secret*.json` is gitignored).

## Step 4: Generate a Refresh Token via OAuth Playground

1. Open [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground).
2. Click the gear icon (Settings) in the top right:
   - Check **Use your own OAuth credentials**.
   - Paste your **OAuth Client ID** and **OAuth Client secret**.
3. In Step 1 (Select & authorize APIs), enter:
   `https://www.googleapis.com/auth/gmail.send`
4. Click **Authorize APIs**, sign in with your test Gmail account, and approve access.
5. In Step 2, click **Exchange authorization code for tokens**.
6. Copy the **Refresh token**.

> **Note:** While your OAuth consent screen stays in **Testing** mode, Google expires refresh tokens after **7 days**. Publish the app or re-authorize when `invalid_grant` occurs.

## Step 5: Configure Local & Production Environment Variables

Add to `backend/.env` (local) or `.env.production` on Oracle Cloud (production):

```env
GOOGLE_GMAIL_CLIENT_ID=your_client_id.apps.googleusercontent.com
GOOGLE_GMAIL_CLIENT_SECRET=your_client_secret
GOOGLE_GMAIL_REFRESH_TOKEN=your_refresh_token
```

Alternatively, save those three fields inside the **Credentials Vault** (`gmail_oauth2`) per workspace.

## Step 6: Verify Without Sending Email

Open **Integrations** in FlowCraft AI and click **Test Connection** on **Gmail API (OAuth2)** (or click **Test** on your vault credential). The backend refreshes an access token via `https://oauth2.googleapis.com/token` to confirm validity **without sending any email**.
