# SAATHI: Office Local Server Deploy Guide

This guide shows how to put SAATHI on the office's **local server** so that everyone on the office network can open the portal at `http://<server-ip>:8090`.

> Example: the server IP is `172.16.1.50`. Use your own server's IP in its place.

---

## 1. Server requirements

| Item | Minimum |
|---|---|
| OS | Ubuntu 22.04/24.04 LTS (recommended) or Windows Server 2019+ / Windows 10/11 |
| CPU / RAM | 4 cores / 8 GB RAM (16 GB is better) |
| Disk | 50 GB free (DB + uploaded files) |
| Network | a fixed (static) LAN IP, and access to the SAATHI AI server `172.16.1.67:8004` |
| Software | Docker + Docker Compose v2, Node.js 18+, Git |

---

## 2. Install Docker + Node

### Ubuntu (Linux)
```bash
# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER      # then log out and back in
docker --version && docker compose version

# Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs git
node --version
```

### Windows server
1. Install Docker Desktop (WSL2 backend) and enable **"Start Docker Desktop when you sign in"** in its settings.
2. Install Node.js 20 LTS (from nodejs.org).
3. Install Git for Windows (optional).

> If the server has no internet: build the images on the laptop, save them with `docker save`, copy them to the server and `docker load` them (see section 9).

---

## 3. Copy the project to the server

**Option A: Git (best, makes updates easy)**
```bash
sudo mkdir -p /opt/saathi && sudo chown $USER /opt/saathi
git clone https://github.com/himaixtor/saathi.git /opt/saathi
cd /opt/saathi
```

**Option B: Zip / pen drive**
1. On the laptop, zip the `D:\Projects\Saathi\saathi` folder. **Leave out** `node_modules`, `.env` and `backend/.env`.
2. Copy it to the server (WinSCP / shared folder / pen drive) and extract it, e.g. `/opt/saathi` or `D:\Saathi`.

> Don't copy `.env` straight over. Make a new one on the server (next step), so the laptop and the server have different secrets.

---

## 4. Set up the `.env` file

```bash
cd /opt/saathi
cp .env.example .env
nano .env          # Windows: notepad .env
```

Fill in or change these values:

```env
# --- SAATHI AI server ---
SAATHI_AI_URL=http://172.16.1.67:8004
SAATHI_API_KEY=<chat key>
SAATHI_ADMIN_API_KEY=<admin key>

# --- First admin login ---
SAATHI_ADMIN_EMAIL=admin@saathi.local
SAATHI_ADMIN_PASSWORD=<a strong new password>

# --- Server IP so the browser can reach the backend ---
CORS_ORIGIN=http://172.16.1.50:8090,http://localhost:8090

# --- Database ---
AI_POSTGRES_USER=saathi
AI_POSTGRES_DB=saathi
AI_POSTGRES_PASSWORD=<a strong new password>
SAATHI_DB_PORT=15432
```

- Change every `change-me` value, including the JWT secrets, to long random text. A quick way to make one: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- **Tip:** if you delete the `.env` file and run `npm run docker:start`, it creates a new `.env` with all the random secrets automatically. Then you only need to add the AI keys and `CORS_ORIGIN`.

---

## 5. Open the firewall

Only these ports need to be open on the office network:

| Port | What | Who needs it |
|---|---|---|
| **8090** | Admin portal | office users |
| **5001** | Backend API + chat widget | office users (the portal calls it from the browser) |
| 15432 | Database | **don't open it** (only the server needs it) |

**Ubuntu**
```bash
sudo ufw allow 8090/tcp
sudo ufw allow 5001/tcp
sudo ufw enable
```

**Windows (PowerShell as Administrator)**
```powershell
New-NetFirewallRule -DisplayName "SAATHI Portal" -Direction Inbound -Protocol TCP -LocalPort 8090 -Action Allow
New-NetFirewallRule -DisplayName "SAATHI API"    -Direction Inbound -Protocol TCP -LocalPort 5001 -Action Allow
```

---

## 6. Start it

```bash
cd /opt/saathi
npm run docker:start
```

It creates the database, schema and admin user, then builds and starts everything. When it's done, check:

```bash
docker compose ps        # postgres, redis, backend, admin should all be "healthy"
```

Open this from another office PC: **http://172.16.1.50:8090**

1. Activate the license (the License Activation screen appears first).
2. Log in with `SAATHI_ADMIN_EMAIL` / `SAATHI_ADMIN_PASSWORD`.
3. Create the other users from **Users**.

---

## 7. Start automatically after a server restart

Every service in the compose file has `restart: unless-stopped`, so once Docker starts, SAATHI comes back up by itself.

- Ubuntu: `sudo systemctl enable docker`
- Windows: in Docker Desktop's settings, turn on **"Start Docker Desktop when you sign in"** and set up auto-login for the server user (or use Windows Server + Docker Engine).

---

## 8. Embed the chat widget on another site (optional)

To put SAATHI chat on an internal website:

```html
<link rel="stylesheet" href="http://172.16.1.50:8090/widget/chatbot.css" />
<script src="http://172.16.1.50:8090/widget/chatbot.min.js"></script>
<script>
  window.ChatbotWidget.init({ apiEndpoint: 'http://172.16.1.50:5001' });
</script>
```
Full-page chat: `http://172.16.1.50:8090/widget/embed.html`. Also add the other site's address to `CORS_ORIGIN`.

---

## 9. Server with no internet (air-gapped)

On a laptop that has internet:
```powershell
npm run docker:start                               # build once
docker save -o saathi-images.tar saathi-backend saathi-admin pgvector/pgvector:pg16 redis:7-alpine
```
Check the exact image names with `docker images`. Copy the `.tar` + the project folder to the server, then:
```bash
docker load -i saathi-images.tar
docker compose up -d
```

---

## 10. Updates (new code)

```bash
cd /opt/saathi
docker compose exec postgres pg_dump -U saathi -d saathi > backup-$(date +%F).sql   # back up first
git pull                         # with a zip: replace the files (leave .env alone)
npm run docker:start             # rebuild + migrations run automatically
```

---

## 11. Backup / restore

```bash
# Backup (take one every day)
docker compose exec -T postgres pg_dump -U saathi -d saathi > saathi-backup.sql

# Restore
docker compose exec -T postgres psql -U saathi -d saathi < saathi-backup.sql
```

Ubuntu daily auto-backup (cron, 2 AM):
```bash
crontab -e
0 2 * * * cd /opt/saathi && docker compose exec -T postgres pg_dump -U saathi -d saathi > /opt/saathi-backups/saathi-$(date +\%F).sql
```
(Create the folder first: `mkdir -p /opt/saathi-backups`.)

---

## 12. Security checklist ✅

- [ ] Strong new passwords/secrets in `.env`, different from the laptop's
- [ ] `.env` is not in Git and not shared anywhere
- [ ] Only ports 8090 and 5001 are open; 15432 stays closed
- [ ] Admin password changed after the first login
- [ ] Daily DB backups set up
- [ ] The server can reach the SAATHI AI server (`curl http://172.16.1.67:8004/docs`)

---

## 13. Problems?

| Problem | Fix |
|---|---|
| The portal won't open from another PC | check firewall ports 8090/5001, and the server IP |
| The portal opens but login/data shows "Network Error" | port 5001 is blocked, or the server IP isn't in `CORS_ORIGIN` |
| "SAATHI AI server not reachable" | run `curl http://172.16.1.67:8004/docs` on the server. If it fails, ask the network team |
| "rejected the API key" | `SAATHI_ADMIN_API_KEY` / `SAATHI_API_KEY` is wrong in `.env`, then `npm run docker:start` |
| Port already in use | `docker ps` → stop the old container, or change the port in `.env` |
| Logs | `docker compose logs -f backend` / `docker compose logs admin` |
