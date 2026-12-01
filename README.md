# CPMS — Content Production Management System

**Version 0.2.0 · Hardened MVP · React + Vite / Express + Swagger / Render PostgreSQL**

This is a replacement for the earlier vanilla-JavaScript / JSON-store demo. The four role workspaces, task lifecycle, and agreed black cinematic theme are preserved. The backend owns all permissions and production transitions; the browser never connects to the database directly. There is no JSON-file fallback.

## 1. Run in VS Code (Windows)

### Prerequisites
- Node.js **22.12 or newer**, npm, and VS Code.
- An empty PostgreSQL database (PostgreSQL 14+ recommended). A Render PostgreSQL development database works. Use a separate database for real deployment and tests.
- Internet access for installing packages and connecting to the database.

### Terminal commands
Extract the ZIP, open the **CPMS-Hardened** folder in VS Code, then use a Command Prompt terminal (or PowerShell where noted).

```cmd
node -v
npm -v
npm install
copy server\.env.example server\.env
code server\.env
```

For PowerShell, replace the `copy` line with `Copy-Item server/.env.example server/.env`.

### Render database configuration
In your Render dashboard, create or select a **development PostgreSQL** database. Copy its **External Database URL** into `server/.env` as `DATABASE_URL`. Allow the machine's IP in the database's network access settings if needed. Do not use a production database for testing. The app creates its schema automatically on first startup, or you can initialize it explicitly with `npm run db:init`.

```dotenv
DATABASE_URL=postgresql://<user>:<password>@<external-host>:5432/<database>
DATABASE_SSL=require
PORT=5000
HOST=127.0.0.1
PUBLIC_ORIGIN=http://localhost:5173
CPMS_DEMO=1
ENABLE_DOCS=1
```

Replace the placeholders with your actual URL. For a local development PostgreSQL server that does not use TLS, set `DATABASE_SSL=disable`. Never disable certificate verification to work around an external database TLS error.

Start both the client and API from the root:

```cmd
npm run dev
```

- Frontend: **http://localhost:5173**
- Swagger UI (through the same-origin Vite proxy): **http://localhost:5173/docs/**
- Database/API health: **http://localhost:5173/api/health**
- The API listens on port 5000. Use the frontend origin exactly as specified in `PUBLIC_ORIGIN` so cookies and CSRF checks work.

Stop with Ctrl+C. Do not use Live Server to open `index.html` directly.

### Review a submission in Swagger

In Swagger UI, use `POST /login` to sign in as the project customer. Run `GET /bootstrap` and find the project under `projects`. In `PATCH /projects/{id}`, use the project ID for the path and the reviewed entry's `submissions[].id` as `submissionId` in the **Approve the reviewed submission** or **Request a revision of the reviewed submission** example. A stale submission returns `409`. Fetch the project again and review the current video before retrying. Sign in as Admin to send `{"action":"confirm"}` for the approved project.

## 2. Local demo accounts

Only available when **CPMS_DEMO=1** on an empty development database.

| Role | Email | Password |
|---|---|---|
| Admin | admin@cpms.local | DemoAdmin123! |
| Modifier / Manager | manager@cpms.local | DemoManager123! |
| Editor | editor@cpms.local | DemoEditor123! |
| Client / Customer | client@cpms.local | DemoClient123! |
| Second editor (collaboration) | editor2@cpms.local | DemoEditor123! |

A database remembers its seed mode. Do not toggle a populated demo database into production; initialize a new empty database with demo mode off. Demo footage consists of motion samples and covers from the design references; it is not genuine editor work or cleared production media. Non-demo installations do not seed the samples. Replace/remove these assets before releasing real content.

## 3. Production flow

1. Customer browses cover-only Discover or the cinematic Home preview (portrait 9:16 / landscape 16:9).
2. Request This Style opens confirmation and sends a clip reference to the assigned editor in a conversation. Direct chat also works.
3. Customer creates a formal request, attaches HTTPS raw footage links and defines a deadline. Editor accepts/declines, then starts production.
4. Editor manages subtasks, works with authorized collaborators and submits edited output via Finish Work. Admin, Manager and Customer receive notifications.
5. Customer approves or requests revisions. Revised submissions retain old versions. The Admin confirms completion after client approval.
6. If the customer authorizes public showcase, the completed project appears in the Manager's publication queue. Manager creates/edits/publishes/unpublishes/deletes the post. Revoked consent immediately hides linked posts. A private completed project remains private.

## 4. Verification

```cmd
npm test
npm run check
npm run build
npm audit
```

The domain tests run without a database. The live Express/PostgreSQL integration test is skipped unless explicitly configured. Use a separate disposable TEST database URL with a role permitted to create schemas:

```powershell
$env:CPMS_TEST_DATABASE_URL = 'postgresql://<test-user>:<password>@<host>:5432/<test-db>'
$env:CPMS_TEST_DATABASE_SSL = 'require'
npm test
Remove-Item Env:CPMS_TEST_DATABASE_URL
Remove-Item Env:CPMS_TEST_DATABASE_SSL
```

The integration suite creates and drops a random `cpms_test_...` schema, not your application tables. Use `disable` only for trusted local PostgreSQL with no TLS. Run `npm audit` after dependency installation; review findings before updating pinned versions. Commit the generated root `package-lock.json` after the first successful install. No fake lockfile is supplied.

### Verification performed when packaging
- 17/17 dependency-free domain tests passed.
- Frontend source parsed through a JSX/TypeScript transpiler; Node.js backend syntax checked.
- OpenAPI YAML parsed and all 19 operations matched their Express routes.
- Full `npm install` / `vite build`, live PostgreSQL schema execution, and browser interaction/visual tests were **not** run in the authoring environment because npm registry access and a database connection were unavailable. Run the above checks before deployment.

## 5. Deploy on Render (after local validation)

Recommended deployment: one Render Web Service serving the Vite production build and Express API on the same HTTPS origin, plus a separate Render PostgreSQL database. Same-origin serving avoids cross-origin session cookies and broad CORS allowances. No resources are provisioned automatically by this ZIP.

1. Push this project to your own GitHub repository after verifying `.env` is ignored. Commit the lockfile.
2. Create a fresh Render PostgreSQL database in the same region as the web service. Use an appropriate current plan; check pricing and retention yourself.
3. Create a Render **Web Service**, select the repository, choose Node, and keep the repository root as the root directory.
4. Build command: `npm ci --include=dev && npm run build` (use `npm install --include=dev && npm run build` only until a real lockfile exists). Start command: `npm start`.
5. Health check path: `/api/health`. Set environment variables in Render, never commit them:

| Variable | Value |
|---|---|
| NODE_VERSION | 22 (or a supported 22.x release) |
| NODE_ENV | production |
| HOST | 0.0.0.0 |
| PORT | Render supplies this automatically |
| PUBLIC_ORIGIN | Exact HTTPS service origin, e.g. `https://your-service.onrender.com` (no trailing slash) |
| DATABASE_URL | Internal Render PostgreSQL URL (same region/private network) |
| DATABASE_SSL | `require` for verified TLS; `disable` only if the trusted Render private endpoint does not support TLS |
| CPMS_DEMO | 0 |
| CPMS_ADMIN_EMAIL | Your actual administrator email |
| CPMS_ADMIN_PASSWORD | Strong, unique secret, 12–128 characters; required for initial bootstrap |
| ENABLE_DOCS | 0 (keep Swagger disabled on public production service) |

The server initializes empty tables and the first admin account. Set the real administrator password in Render's environment variables. Never use the demo passwords in production. After first successful initialization, the database retains the administrator hash; change passwords through the app rather than expecting a changed env variable to rotate an existing account. Test the complete workflow on a staging database before accepting real users.

## 6. Source layout

```text
CPMS-Hardened/
├── client/                   React + Vite
│   ├── public/assets/         Local demo media
│   └── src/
│       ├── components/       Layout, reusable UI, dialogs
│       ├── lib/              API client, shared state, adaptive tint
│       ├── pages/            Customer, Projects, Conversations, Supervision
│       └── main.jsx          React application entry point
├── server/                   Express / REST / Swagger
│   ├── src/                  config, app, domain, validation, repository, sessions
│   ├── tests/                Domain and optional PostgreSQL API integration tests
│   ├── .env.example
│   └── openapi.yaml
├── database/schema.sql       PostgreSQL tables, constraints, indexes
├── docs/                     Architecture notes and acceptance checklist
├── .vscode/                  Suggested editor setup
├── package.json              npm workspaces and common commands
└── README.md
```

## 7. Security and scope

Server-side role/membership checks; strict JSON schemas; HTTPS-only links; hashed scrypt passwords with per-password salts; hashed session tokens in PostgreSQL; secure/HttpOnly/SameSite cookies in production; 30-minute idle and 12-hour absolute session expiration; origin/header checks; login/register throttling; restricted JSON body size; security headers; prepared SQL queries; transaction-serialized domain writes; immutable publication workflow boundaries; scoped conversations; no hidden screen monitoring.

The repository uses relational top-level records with indexed foreign keys and JSONB for nested versioned project data. It loads a small workspace domain snapshot and serializes transitions using an advisory transaction lock. This is intentionally a small-system consistency approach, not a high-throughput or fully normalized enterprise architecture. Sessions persist across restarts, but rate limiting is per process; multiple instances need a shared limiter and an optimized repository. Video file bytes and editing remain external; HTTPS direct MP4/WebM/Ogg links play in-app when browser-compatible. Cloud-storage sharing pages open externally. Consent here controls the showcase, not external storage permissions. Notifications/chat refresh by polling, not WebSockets. No payment or video-editing engine is included.

**Do not regard this package as production security certification.** Complete dependency audit, real database integration, browser QA, deployment hardening, backup/restore and client acceptance testing first. See `docs/ACCEPTANCE.md` for a concrete checklist.
