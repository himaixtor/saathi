# SAATHI · Gujarat Police

**SAATHI - Smart AI Assistant for Task Handling & Information.**
One assistant for the whole force: officers ask in plain language and get answers from official documents and FIR records, with sources shown and every question logged. Everything runs inside the Gujarat Police secure environment.

---

## ▶️ Run it (one command)

Requirements: **Docker Desktop** (running) and **Node.js 18+**.

```bash
npm run docker:start
```

That single command:

1. creates `.env` with random passwords and keys if it is missing,
2. prepares the SAATHI AI image (see below),
3. builds and starts the database, Redis, AI service, backend and admin portal,
4. creates the **`saathi`** database, all its tables, and the first admin user.

When it finishes:

| What | Where |
|------|-------|
| Admin portal | http://localhost:8090 |
| Backend API | http://localhost:5001 |
| AI service | http://localhost:8011 |
| Database | `localhost:15432` (`SAATHI_DB_PORT` in `.env`), database `saathi`, user `saathi` |
| First login | `SAATHI_ADMIN_EMAIL` / `SAATHI_ADMIN_PASSWORD` from `.env` |

Change the admin password after the first login. Add more portal users from **Users** in the admin portal.

---

> 📘 Simple guides: [docs/HOW-TO-RUN.md](docs/HOW-TO-RUN.md) (run it) · [docs/OFFICE-SERVER-DEPLOY.md](docs/OFFICE-SERVER-DEPLOY.md) (office server hosting)

## 🤖 SAATHI AI server

SAATHI uses the AI server set in `.env`:

```
SAATHI_AI_URL=http://172.16.1.67:8004
SAATHI_API_KEY=<X-API-Key for chat>
SAATHI_ADMIN_API_KEY=<X-API-Key for documents/admin>
```

API list: `SAATHI_AI_URL` + `/docs`. Chat goes to `/api/v1/chat`, knowledge-base documents to `/api/v1/rag/documents`, website links to `/api/v1/ingest/url`, usage stats to `/api/v1/admin/usage/summary` (fetched by the backend, so the key stays on the server).

Leave `SAATHI_AI_URL` empty to run the AI as a local container instead (next section).

## 🤖 Local AI container (optional)

The AI service is delivered as a prebuilt Docker image (no source code in this project).
`npm run docker:start` looks for it in this order:

1. an image already loaded as `saathi-ai-app:latest`,
2. the vendor's original tag `citadel-app:latest` (re-tagged to `saathi-ai-app:latest` automatically),
3. any `.tar` image file placed in `docker_air_gapped/` (loaded with `docker load`).

If none is found the portal still starts, without the AI service: chat shows placeholder replies and document training is unavailable until the image is added and the command is run again.

---

## 🧰 Everyday commands

```bash
npm run docker:start                       # start / update everything
docker compose --profile ai ps             # status
docker compose --profile ai logs -f backend
docker compose --profile ai down           # stop (data is kept)
docker compose --profile ai down -v        # stop and DELETE all data (fresh database next start)
```

## 💾 Backup and restore

```bash
docker compose exec postgres pg_dump -U saathi -d saathi > saathi-backup.sql
docker compose exec -T postgres psql -U saathi -d saathi < saathi-backup.sql
```

## 🗄️ Database

- PostgreSQL 16 + pgvector, database **`saathi`**, stored in the Docker volume `saathi_postgres_data`.
- The backend runs `prisma migrate deploy` on every start, so new migrations are applied automatically.
- The first admin is created only when the database has no users.
- Schema: `database/prisma/schema.prisma`. Optional demo data: `cd database && npm install && npm run seed` (add `SEED_SAMPLE_DATA=true` for sample chats).

## 💻 Local development (without Docker for the apps)

Start the stack once with `npm run docker:start` (for the database), then:

```bash
cd backend && npm install && npm run dev            # API on :5001 (uses backend/.env)
cd chatbot-admin && npm install && npm run dev      # portal on :5174
cd chatbot && npm install && npx webpack --watch    # chat widget
```

## 🔐 Security notes

- `.env` files hold real passwords and keys and are ignored by git. Never commit them.
- The admin portal, chat widget and backend make no calls to outside services (no IP lookup, weather, exchange-rate or tracing calls).
- `docker_air_gapped/.env` holds model-provider keys used by the AI service. Replace them with the department's own keys, or remove them if the AI runs fully on local models.

## 📁 Layout

| Folder | What |
|--------|------|
| `backend/` | Node/Express API (Prisma) |
| `chatbot-admin/` | React admin portal |
| `chatbot/` | Embeddable chat widget (built into `chatbot-admin/public/widget/`) |
| `database/` | Prisma schema, migrations, seed |
| `docker/postgres/` | Database init script (enables pgvector) |
| `docker_air_gapped/` | AI service settings, and where the AI image `.tar` goes |
| `scripts/` | Start/stop helpers |
