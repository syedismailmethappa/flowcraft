# Oracle Cloud Production Deployment Guide

Deploy **FlowCraft AI** continuously on a single **Oracle Cloud Infrastructure (OCI)** Ubuntu Linux Compute instance using **Docker Compose v2**, **Nginx**, **PostgreSQL 16**, **Redis 7**, **Celery Worker**, **Celery Beat**, and **HTTPS**.

> **Availability Notice:** Oracle Cloud Always Free eligibility, regional Ampere A1 ARM64 capacity, boot volume quotas, and idle-instance reclamation policies are controlled by Oracle. Verify current terms and limits in your OCI Console before provisioning.

---

## Architecture Overview

Only **Nginx** exposes public ports (`80` and `443`). All other containers stay strictly on the private `flowcraft_net` Docker bridge network:

- **`nginx`** (`nginx:1.27-alpine`) — Reverse proxy (`/` -> frontend, `/api/` & `/admin/` -> Django, `/ws/` -> Django Channels, `/static/` & `/media/` -> read-only shared volumes).
- **`frontend`** (multi-stage `node:22-alpine` -> `nginx:1.27-alpine`, internal `:8080`) — React + Vite SPA served same-origin with SPA fallback.
- **`backend`** (multi-stage `python:3.12-slim`, non-root user `flowcraft`, internal `:8000`) — Uvicorn ASGI serving HTTP & WebSockets.
- **`migrate`** (same backend image, one-shot `restart: "no"`) — Runs `manage.py check`, `migrate`, `collectstatic`, and `seed_templates` before app services start.
- **`celery-worker`** (same backend image) — Executes async workflows, webhooks, Gemini AI, and Gmail tasks.
- **`celery-beat`** (same backend image, single replica) — Dispatches scheduled workflows in `Asia/Kolkata` timezone with persistent schedule state (`celerybeat_data` volume).
- **`postgres`** (`postgres:16-alpine`) — Primary database persisted in `postgres_data`.
- **`redis`** (`redis:7-alpine`, `appendonly yes`, `noeviction`) — Celery broker, result backend, and Channels layer persisted in `redis_data`.

---

## Step 1–7: Provision the Oracle Cloud Ubuntu VM

1. **Create an Oracle Cloud account** at [cloud.oracle.com](https://www.oracle.com/cloud/).
2. **Choose a Compute shape (Always Free eligible if available):**
   - **Preferred (ARM64):** `VM.Standard.A1.Flex` (e.g., 2 OCPUs, 12 GB RAM, 50–100 GB boot volume within your free allowance).
   - **AMD64 Fallback (if ARM64 capacity is out of stock):** `VM.Standard.E2.1.Micro` (1 GB RAM — set `UVICORN_WORKERS=1`, `CELERY_WORKER_CONCURRENCY=1`, `REDIS_MAXMEMORY=128mb`, and add a 2 GB Linux swap file before building images).
3. **Select OS image:** **Ubuntu 24.04 LTS** (or Ubuntu 22.04 LTS). Choose the matching **aarch64/ARM64** image for Ampere A1 or **x86_64/AMD64** image for E2.
4. **Virtual Cloud Network (VCN):** Create a new VCN with a public subnet and assign a **Public IPv4 address** to the instance.
5. **SSH Key:** Generate and **download the private SSH key** (`.key`). Never commit it to Git.

## Step 8–9: Connect from Windows PowerShell & Update Ubuntu

```powershell
ssh -i "$env:USERPROFILE\Downloads\oracle-ssh-key.key" ubuntu@<YOUR_ORACLE_PUBLIC_IP>
```

Once connected:
```bash
sudo apt-get update && sudo apt-get upgrade -y
```

*(Optional for 1 GB AMD64 VMs only)* Add swap space to prevent out-of-memory errors during Docker builds:
```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## Step 10–11: Install Docker Engine & Docker Compose v2

Clone your repository first (or run after cloning):
```bash
sudo apt-get install -y git
git clone https://github.com/<YOUR_USER>/<YOUR_REPO>.git flowcraft
cd flowcraft
chmod +x scripts/oracle/*.sh
./scripts/oracle/install-docker.sh
```
Log out and reconnect via SSH so your `ubuntu` user picks up the `docker` group.

## Step 12–13: Firewall & Security Rules (Critical)

### A. Oracle Cloud Security List / Network Security Group (Ingress Rules)
Open your VCN Subnet -> Security List -> **Ingress Rules**:
- Allow TCP **`22`** (SSH) — restrict Source CIDR to `<YOUR_IP>/32` if possible.
- Allow TCP **`80`** (HTTP) from `0.0.0.0/0` (needed for Stage A testing & Let's Encrypt renewal).
- Allow TCP **`443`** (HTTPS) from `0.0.0.0/0`.
- **Never allow** `5432` (PostgreSQL), `6379` (Redis), `8000` (Django), or Celery ports.

### B. Ubuntu Host Firewall
Oracle Ubuntu images include `iptables` rules by default. Keep existing SSH rules intact before enabling anything:
```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save 2>/dev/null || true
```
> **Docker Firewall Note:** Published Docker container ports bypass `ufw` rules. FlowCraft mitigates this by binding **only Nginx (`80`/`443`)** to host ports in `docker-compose.prod.yml`; PostgreSQL, Redis, Django, and the frontend container publish zero host ports.

### C. Safe SSH Hardening
Keep a second SSH session open while testing changes to `/etc/ssh/sshd_config`:
- Keep `PubkeyAuthentication yes`.
- Set `PasswordAuthentication no` and `PermitRootLogin no`.
- Test with `sudo sshd -t` before running `sudo systemctl reload ssh`.

## Step 14–16: Create `.env.production` & Generate Secrets

```bash
cd ~/flowcraft
./scripts/oracle/generate-secrets.sh
```
This safely creates `.env.production` (`chmod 600`) and populates `DJANGO_SECRET_KEY`, `FIELD_ENCRYPTION_KEY`, URL-safe `POSTGRES_PASSWORD`/`DATABASE_URL`, and `REDIS_PASSWORD`/`REDIS_URL` **only when empty**.

Edit `.env.production` (`nano .env.production`):

**Stage A (initial testing with Oracle public IP):**
```env
DJANGO_ALLOWED_HOSTS=<YOUR_ORACLE_PUBLIC_IP>
FRONTEND_URL=http://<YOUR_ORACLE_PUBLIC_IP>
CORS_ALLOWED_ORIGINS=http://<YOUR_ORACLE_PUBLIC_IP>
CSRF_TRUSTED_ORIGINS=http://<YOUR_ORACLE_PUBLIC_IP>
SECURE_SSL_REDIRECT=False
COOKIE_SECURE=False
```

**Optional integrations (never grant shared keys to every registered user):**
```env
GEMINI_API_KEY=<your-gemini-key>
GEMINI_DEFAULT_MODEL=gemini-3.5-flash-lite
GOOGLE_GMAIL_CLIENT_ID=<your-client-id>
GOOGLE_GMAIL_CLIENT_SECRET=<your-client-secret>
GOOGLE_GMAIL_REFRESH_TOKEN=<your-refresh-token>
ENV_CREDENTIAL_ALLOWED_EMAILS=you@example.com
```
> **Gmail OAuth2 Note:** If your Google OAuth consent screen remains in **Testing** mode, refresh tokens expire every **7 days**. Publish the app (or re-authorize when `invalid_grant` occurs) to avoid unexpected email failures.

## Step 17–20: Build, Migrate, Create Superuser & Start

```bash
./scripts/oracle/deploy.sh
```
Create your admin/owner account:
```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec backend python manage.py createsuperuser
```
Verify everything is healthy:
```bash
./scripts/oracle/check-health.sh
```
Open `http://<YOUR_ORACLE_PUBLIC_IP>` in your browser for Stage A verification.

---

## Step 21: Stage B — Domain & HTTPS (Let's Encrypt + Auto-Renewal)

> **Security Requirement:** Enable HTTPS before using FlowCraft for real accounts, credentials, or production webhooks.

1. Point your domain's DNS **`A` record** (e.g., `flowcraft.example.com`) to `<YOUR_ORACLE_PUBLIC_IP>`.
2. Wait until `nslookup flowcraft.example.com` resolves to your server IP.
3. Obtain a TLS certificate using Certbot (mounted against the shared `certbot_webroot` and `certbot_certs` volumes):
   ```bash
   docker run --rm \
     -v flowcraft_certbot_webroot:/var/www/certbot \
     -v flowcraft_certbot_certs:/etc/letsencrypt \
     certbot/certbot certonly --webroot -w /var/www/certbot \
     -d flowcraft.example.com \
     --email you@example.com --agree-tos --no-eff-email
   ```
   *(Check exact volume prefix with `docker volume ls | grep certbot` if your folder is not named `flowcraft`.)*
4. Switch Nginx to Stage B HTTPS config:
   ```bash
   sed 's/__DOMAIN__/flowcraft.example.com/g' nginx/https.conf.template > nginx/conf.d/default.conf
   docker compose --env-file .env.production -f docker-compose.prod.yml exec nginx nginx -t
   docker compose --env-file .env.production -f docker-compose.prod.yml exec nginx nginx -s reload
   ```
5. Update `.env.production`:
   ```env
   DJANGO_ALLOWED_HOSTS=flowcraft.example.com
   FRONTEND_URL=https://flowcraft.example.com
   CORS_ALLOWED_ORIGINS=https://flowcraft.example.com
   CSRF_TRUSTED_ORIGINS=https://flowcraft.example.com
   SECURE_SSL_REDIRECT=True
   COOKIE_SECURE=True
   ```
6. Recreate app services so updated environment variables apply:
   ```bash
   docker compose --env-file .env.production -f docker-compose.prod.yml up -d backend celery-worker celery-beat
   ```
7. **Automate Certificate Renewal** via cron (`crontab -e`):
   ```cron
   0 3 * * * docker run --rm -v flowcraft_certbot_webroot:/var/www/certbot -v flowcraft_certbot_certs:/etc/letsencrypt certbot/certbot renew --quiet && docker compose --env-file /home/ubuntu/flowcraft/.env.production -f /home/ubuntu/flowcraft/docker-compose.prod.yml exec -T nginx nginx -s reload
   ```

---

## Step 22–23: Verify Webhooks, WebSockets & Scheduled Workflows

- Public webhooks now use `https://<YOUR_DOMAIN>/api/v1/webhooks/wh_<ID>/` (exact raw body and `X-FlowCraft-Signature` forwarded unmodified by Nginx).
- WebSockets connect automatically over `wss://<YOUR_DOMAIN>/ws/executions/<uuid>/`.
- Check live Celery worker & Beat heartbeat (authenticated JWT required):
  ```bash
  curl -H "Authorization: Bearer <ACCESS_TOKEN>" https://<YOUR_DOMAIN>/api/v1/system/diagnostics/
  ```
- Create a cron schedule (e.g., `*/2 * * * *`, timezone `Asia/Kolkata`) and confirm it continues executing even when your laptop is powered off.

## Step 24: Updating After GitHub Changes

```bash
cd ~/flowcraft
./scripts/oracle/update.sh
```
This script backs up PostgreSQL/media first, pulls `--ff-only`, rebuilds updated images, runs safe migrations via `migrate`, restarts services, and prints health status.

## Step 25: Backup, Restore & Retention

```bash
# Manual backup (saved to ./backups/ with chmod 600)
./scripts/oracle/backup.sh

# Restore (prompts for explicit 'YES' confirmation)
./scripts/oracle/restore.sh backups/flowcraft-db-YYYYMMDD-HHMMSS.sql.gz
```
- **Retention:** Schedule a daily backup cron job and copy encrypted archives off-server (e.g., OCI Object Storage or local download). Keep at least 7 daily and 4 weekly backups.
- **PostgreSQL Major Version Upgrades:** Always run `backup.sh` before changing the Postgres image tag, test restoring into a temporary container with the new major version, then switch the image tag after verification. Never run `docker compose down -v`.

---

## Optional: Migrating Data from Local SQLite to Production PostgreSQL

> Never import local data automatically. Always back up both databases and preserve the **exact local `FIELD_ENCRYPTION_KEY`** in `.env.production` so encrypted Credentials Vault entries and webhook secrets remain readable!

1. Export from local SQLite (on Windows/WSL):
   ```bash
   python manage.py dumpdata --natural-foreign --natural-primary \
     -e contenttypes -e auth.Permission -e admin.LogEntry -e sessions.Session \
     --indent 2 > local-dump.json
   ```
2. Copy `local-dump.json` securely via `scp` to the Oracle server and set your existing `FIELD_ENCRYPTION_KEY` in `.env.production`.
3. Load into PostgreSQL after migrations complete:
   ```bash
   docker compose --env-file .env.production -f docker-compose.prod.yml exec -T backend python manage.py loaddata - < local-dump.json
   ```
4. Delete `local-dump.json` from the server once verified (it contains user records and encrypted credentials).

---

## Monitoring & Logs

```bash
./scripts/oracle/check-health.sh          # container status, /api/health/, disk, memory
./scripts/oracle/logs.sh                  # tail all services
./scripts/oracle/logs.sh celery-worker    # tail worker
./scripts/oracle/logs.sh celery-beat      # tail scheduler
docker stats --no-stream                  # live CPU/RAM usage per container
```

## Production Smoke-Test Checklist

- [ ] `GET /api/health/` returns HTTP `200`, `"status": "ok"`, `database_engine: "postgresql"`, `redis_connected: true`, `execution_mode: "celery"`, and zero secrets.
- [ ] `GET /api/v1/system/diagnostics/` returns `401` unauthenticated and shows `celery_worker_available: true` + `scheduler_status: "online"` authenticated.
- [ ] Register & log in over HTTPS; verify cookies have `Secure`, `HttpOnly`, and `SameSite=Lax`.
- [ ] Create and execute a manual workflow; confirm live polling/WebSocket updates reach `completed`.
- [ ] Run a Gemini AI workflow (`gemini-3.5-flash-lite`) and verify real output.
- [ ] Run a Gmail OAuth2 workflow to your test inbox (authorized email only).
- [ ] Send a valid and an invalid HMAC-SHA256 webhook to `https://<domain>/api/v1/webhooks/wh_.../`.
- [ ] Test conditional branching and inspect execution history.
- [ ] Verify a scheduled workflow runs automatically with your laptop turned off.
- [ ] Reboot the Ubuntu server (`sudo reboot`) and confirm all containers auto-restart with persisted data.
