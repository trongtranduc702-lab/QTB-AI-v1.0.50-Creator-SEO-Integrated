# QTB.AI — Single VPS Production Quickstart

For the complete first deployment, see `HUONG-DAN-DUA-QTB-AI-LEN-INTERNET.md` at the project root.

## 1. Server packages
Use Ubuntu 24.04 LTS. Install Docker Engine + Docker Compose plugin, Nginx and Certbot. Open SSH, HTTP and HTTPS in the firewall; do not expose port 3000 publicly.

## 2. App config
From the QTB.AI project directory:

```bash
cp deploy/production/single-vps.env.example .env
nano .env
```

Replace `YOUR_DOMAIN` and every `CHANGE_ME` value. Generate secrets on the VPS, for example:

```bash
openssl rand -base64 48
```

The first deployment intentionally uses `DATA_BACKEND=json` + `CACHE_BACKEND=memory` with a persistent Docker volume. PostgreSQL and Redis are optional scale-up steps, not launch blockers.

## 3. Build and validate

```bash
docker compose build
docker compose run --rm web node scripts/production-preflight-v108.js
docker compose up -d
docker compose ps
docker compose logs --tail=100 web
curl -fsS http://127.0.0.1:3000/api/health
```

The HTTP port is bound to VPS loopback only. Public traffic should come through Nginx/HTTPS.

## 4. Nginx + TLS
For a domain without a certificate, follow the HTTP bootstrap and Certbot steps in the root guide. The Nginx template with certificate paths can be used after the certificate exists.

## 5. Release gates
Before opening traffic, verify:

- `/api/health` returns OK.
- Home chỉ hiện mục **Admin** khi Gmail đăng nhập nằm trong `ADMIN_GOOGLE_EMAILS` (ít nhất một Gmail quản trị).
- `/admin.html` trả người không thuộc allowlist về Home; người thường không thấy liên kết Admin.
- A normal user cannot call `/api/admin/*`.
- `ADMIN_PASSWORD_LOGIN_ENABLED=0` giữ đường đăng nhập username/password tắt ở production.
- Upload, Creator Studio, audio, subtitle, render, preview and download each work once end-to-end.
- Restart with `docker compose restart` and confirm account/coin/history data remains.
- `docker compose logs` shows no repeated crash/restart loop.

## 6. Backup
The important persistent volume is `qtb-data`. Back it up before each release. Creator media/video/output volumes may also be backed up according to retention needs.

## Scale later
When real traffic justifies it, migrate to PostgreSQL (`DATA_BACKEND=postgres`) and Redis (`CACHE_BACKEND=redis`), then split the media worker to a second VPS. Do not add those moving parts before the single-VPS deployment is stable.
