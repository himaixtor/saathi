# SAATHI: How to Run (simple steps)

SAATHI = *Smart AI Assistant for Task Handling & Information*, the Gujarat Police chatbot plus its admin portal.

This guide is for running it on **your own laptop/PC**. To put it on the office server, see [OFFICE-SERVER-DEPLOY.md](OFFICE-SERVER-DEPLOY.md).

---

## 1. Install these once

| Tool | Why | Check it with |
|---|---|---|
| **Docker Desktop** (Windows/Mac) or Docker Engine (Linux) | runs all the services | `docker --version` |
| **Node.js 18+** | only for the start command | `node --version` |
| Git (optional) | to pull updates | `git --version` |

> Windows: open Docker Desktop and wait until it says **"Engine running"**. Otherwise you'll get a `dockerDesktopLinuxEngine` error.

---

## 2. Start it (just one command)

Open PowerShell / a terminal in the project folder:

```powershell
cd D:\Projects\Saathi\saathi
npm run docker:start
```

This one command does all of the following:
- creates `.env` if it's missing (random passwords/secrets)
- creates the `saathi` database (PostgreSQL + pgvector) and Redis
- runs the database schema (Prisma migrations)
- creates the first admin user
- builds the backend + admin portal + chat widget and starts them

The first run takes 5 to 10 minutes because of the builds. Later runs are fast.

When it finishes, you'll see something like this:

| What | URL |
|---|---|
| Admin portal | http://localhost:8090 |
| Backend API | http://localhost:5001 |
| Database (from your PC) | localhost:15432 |

---

## 3. First login

- Email: the `SAATHI_ADMIN_EMAIL` value in `.env` (default `admin@saathi.local`)
- Password: the `SAATHI_ADMIN_PASSWORD` value in `.env`

Open `.env` in Notepad to see the password. **Never share this file.**

> The **License Activation** screen appears first. That's normal: upload or activate the license file and then the dashboard opens.

---

## 4. SAATHI AI server

The chat, Knowledge Base, FIR Knowledge Base and Token Usage pages all use the SAATHI AI server. Set these in `.env`:

```env
SAATHI_AI_URL=http://172.16.1.67:8004
SAATHI_API_KEY=<chat key>
SAATHI_ADMIN_API_KEY=<admin key>
```

These keys stay in the backend only and never go to the browser. If you change them, run `npm run docker:start` again.

---

## 5. Using the portal

| Page | What it does |
|---|---|
| **Chat** | talk to SAATHI |
| **Chat History** | old chats |
| **Knowledge Base** | upload documents/URLs for training |
| **FIR Knowledge Base** | upload FIR PDF/JPG/PNG files (files only, no URLs) and see the list + status |
| **Dashboard / Token Usage** | usage and cost (₹) |
| **Users** | create portal users and set their permissions |

FIR status meanings: *Uploaded* → *Processing* → *Processed* (or *Failed*). For a failed one, click the **⟲ Process again** button.

---

## 6. Everyday commands

```powershell
docker compose ps                 # what's running
docker compose logs -f backend    # backend logs (Ctrl+C to exit)
docker compose restart backend    # restart the backend
docker compose down               # stop everything (data stays safe)
npm run docker:start              # start again / after code changes
```

> Never run `docker compose down -v`: the `-v` **deletes the database**.

---

## 7. Common problems

| Error | Fix |
|---|---|
| `dockerDesktopLinuxEngine ... cannot find the file` | Docker Desktop isn't running: open it |
| `port is already allocated` (8090/5001/15432) | something else is using that port. Stop the old Citadel containers: `docker ps -q --filter "name=citadel" \| ForEach-Object { docker stop $_ }` |
| `bind: An attempt was made to access a socket...` | Windows has reserved the port: set `SAATHI_DB_PORT=15433` (or another port) in `.env` |
| Token Usage: "rejected the API key" | `SAATHI_ADMIN_API_KEY` is wrong in `.env` |
| "SAATHI AI server not reachable" | can you open `http://172.16.1.67:8004/docs` from this PC? Check the network/VPN |
| Admin container unhealthy | `docker compose logs admin`, then `npm run docker:start` again |
