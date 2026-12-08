# SAATHI rebrand: change list

Citadel Chatbot rebranded as **SAATHI - Smart AI Assistant for Task Handling & Information**, for Gujarat Police.

## Branding and UI
- Admin console: name SAATHI with a shield mark, "Gujarat Police · Admin Console" subtitle, browser title "SAATHI · Gujarat Police Admin", favicon `chatbot-admin/public/saathi-mark.svg`.
- Login page: "Gujarat Police" label, SAATHI title, full tagline, "Secure Admin Console", and a green "Inside Gujarat Police secure environment. No data leaves." note (as in the architecture sheet).
- Palette moved from teal/amber to the navy/blue of the architecture sheet (primary `#1B3A8C`, dark `#142B6B`, ink `#13213F`, surface `#E9EEF8`, page `#F3F5F9`, green `#1F7A4D` for "secure" accents). Applied to the admin CSS, the chat page, charts and the embeddable widget. Red, green and orange status colours are unchanged.
- Assistant persona "Jarvis from Citadel" replaced by "SAATHI, your Gujarat Police assistant" (admin chat, widget, backend welcome messages).
- Old client content removed: solar quick replies and quotation prompts in the widget, the "Ask Jarvis about solar energy..." placeholder, the "e.g., Solar Products" hint. New quick replies use the sample questions from the sheet (zero FIR procedure, FIR counts by city, circulars).
- Widget header shows "SAATHI / Gujarat Police" with an "S" avatar; default colour navy. `chatbot-admin/public/widget/chatbot.min.js` and `chatbot.css` rebuilt from source.
- License activation form pre-fills Client "Gujarat Police", Product "SAATHI", Deployment "On-Premise".
- Token cost shown in Indian Rupees (₹, fallback rate 1 USD ≈ 88 INR when the live rate can't be fetched) instead of AED.

## Names
- npm packages: `saathi-suite`, `saathi-backend`, `saathi-admin`, `saathi-widget`, `saathi-database` (lock files updated).
- Docker: compose project `saathi`; containers `saathi-backend`, `saathi-admin`, `saathi-postgres`, `saathi-redis`, `saathi-ai-app`; volumes `saathi_postgres_data`, `saathi_redis_data`.
- Env vars: `CITADEL_API_KEY` → `SAATHI_API_KEY`, `CITADEL_ADMIN_API_KEY` → `SAATHI_ADMIN_API_KEY` with new values.
- Migration folder `20260721123834_citadel_implement` → `20260721123834_saathi_implement` (safe because the database is new).

## New `saathi` database and one-command start
- `npm run docker:start` does everything: creates `.env` with random secrets if missing, prepares the AI image, builds and starts all services.
- Docker services renamed to `postgres`, `redis`, `ai-app`, `backend`, `admin` (containers `saathi-*`, compose project `saathi`, volumes `saathi_postgres_data`, `saathi_redis_data`).
- Database `saathi` / user `saathi`, published on `localhost:15432` (set `SAATHI_DB_PORT` in `.env` to change it).
- pgvector enabled by `docker/postgres/10-pgvector.sql` (was referenced but missing before).
- Backend container runs `prisma migrate deploy` on every start (`backend/docker-entrypoint.sh`), then `src/scripts/bootstrapAdmin.js` creates the first super admin if the database has no users.
- `database/seed.js`: admin is `admin@saathi.local`; demo chats only with `SEED_SAMPLE_DATA=true`.
- Tested end to end in Docker: all 19 migrations applied to an empty database, pgvector enabled, admin created, login works, portal and API healthy.

## Secrets
- All secrets regenerated: database password, JWT secrets, SAATHI API keys, admin password. They live only in `.env` files, which git now ignores. `docker-compose.yml` no longer contains any secret.
- Removed unused Citadel keys (reCAPTCHA secret, weather API key, LangSmith key) and the old remote server entries.

## Removed Citadel leftovers
- Hardcoded server IP `172.16.1.67` removed everywhere (dashboard, token usage, license service, CORS list, Vite proxy, scripts, env files). The AI server address is now only `SAATHI_AI_URL` in `.env`.
- Widget no longer asks for the user's location or calls IP-lookup/weather services, and the backend `/api/session/ip-location` route (called freeipapi.com) is gone. No seasonal/weather effects in the widget.
- Token cost uses a fixed rate (`VITE_USD_TO_INR_RATE`, default 88) instead of calling an outside exchange-rate API.
- Deleted: `backend/.env.docker` (unused), `docker_air_gapped/docker-compose.yml` (built the AI service from source that isn't here), `docker_air_gapped/citadel-images.tar` (incomplete archive, could not be loaded), and the old `Citadel-Chatbot-main.zip`.
- Widget embed page pointed at port 5000; fixed to 5001.
- `LANGCHAIN_TRACING_V2=false` so questions and answers are not sent to LangSmith.

## SAATHI AI server (172.16.1.67:8004)
- New setting `SAATHI_AI_URL` (default `http://172.16.1.67:8004`). Backend chat, training and usage calls all use it; the local AI container is only started when it is empty.
- Document training now uses the new `POST /api/v1/rag/documents` (one file, field `file`). Citadel used `/api/v1/ingest`, which on the SAATHI server is FIR intake.
- `AI_COLLECTION_NAME` is empty by default, so the AI server's own default collection is used.
- Dashboard/Token Usage get AI usage through the backend (`GET /api/admin/ai-usage`), which sends `SAATHI_ADMIN_API_KEY`. No AI address or key in the browser.
- Arabic language toggle and all Arabic text removed; the portal is English-only.

## Still pending
- **AI image**: the AI service is a prebuilt image with no source. The `.tar` that came with Citadel was incomplete. Put the full image `.tar` in `docker_air_gapped/` (or have `citadel-app:latest` loaded in Docker) and `npm run docker:start` re-tags it as `saathi-ai-app:latest`. Without it the portal runs, but chat gives placeholder replies.
- **Vector collection name** stays `citadel` (`AI_COLLECTION_NAME`) because the prebuilt AI service reads that collection by default. Change it only once the AI side is configured for `saathi`.
- **Model-provider keys** in `docker_air_gapped/.env` (OpenAI, HuggingFace, OpenRouter, LlamaParse, Resend) came from the previous project. Replace with the department's own, or remove if only local models are used.


## FIR Knowledge Base
- New admin page **FIR Knowledge Base** (`/fir-knowledge-base`, sidebar under Workspace, needs the Knowledge Base permission): upload FIR PDF/JPG/PNG files only (no URLs), list uploaded FIRs, check status, retry processing.
- Backend proxy `backend/src/routes/firRoutes.js` → SAATHI AI `POST /api/v1/ingest`, `GET /api/v1/ingest/uploads`, `GET /api/v1/ingest/{id}/status`, `POST /api/v1/ingest/{id}/extract` (X-API-Key = SAATHI_ADMIN_API_KEY, added by the backend).
- Guides: `docs/HOW-TO-RUN.md`, `docs/OFFICE-SERVER-DEPLOY.md`.
