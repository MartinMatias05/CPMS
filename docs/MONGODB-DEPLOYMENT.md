# CPMS MongoDB deployment (initial release)

Apply this patch to the existing project root. It adds a MongoDB repository adapter while retaining the PostgreSQL and memory adapters. It does not modify the frontend, domain workflows, approval rules or local `.env` files. The existing `pg` dependency should stay installed for the retained adapter.

From the project root install the official MongoDB Node.js driver and update the real npm workspace lockfile:

    npm install mongodb@6 --workspace @cpms/server --save-exact
    npm --prefix server run check
    npm --prefix server test
    npm --prefix client run build
    npm audit

The MongoDB integration test is optional and skipped unless CPMS_TEST_MONGODB_URI is set. For Kim: use a new empty dedicated database named `cpms_test_<suffix>` and a test user with access to that database; set CPMS_TEST_MONGODB_DB to the same name. The test leaves test records for inspection; delete the test database only after verifying its name. Do not test against the live database. Live Atlas connectivity was not tested when generating this patch.

Storage layout: `cpms_records` holds individual domain records distinguished by `kind` (`users`, `projects`, `clips`, `threads`, `messages`, `notifications`, `logs`, `events`, `saved`). Each has a stable composite `_id` and `data` object. `cpms_sessions` stores hashed tokens, user IDs and expiration dates, with TTL and user indexes. `cpms_meta` contains schema/demo metadata and a transaction serialization revision. The adapter serializes domain operations using MongoDB replica-set transactions and an atomic metadata lock. It does not store uploaded video bytes. Seed runs once, with production demo disabled; existing PostgreSQL/local memory data are not migrated automatically. Presence remains process-local. No existing Atlas records are imported; do not use a database containing an incompatible CPMS schema.

This is an initial single-instance compatibility adapter, not a scalable redesign: the existing domain layer loads a complete state snapshot for each operation, and writes are serialized. Pool max is five; queue max 64. For larger usage, Kim must implement query-scoped repositories, indexed per-role reads and pagination, verify contention/latency under load, and set up shared presence and permanent object storage. Do not accept real client work until persistence, permissions, capacity, backups and production security are verified. Direct media uploads remain disabled in production; external HTTPS links remain available.

Render: use Node, branch main, Singapore, repository root, build `npm ci`, start `npm --prefix server start`, health `/api/health`. Add variables from `server/mongodb.env.example` with real URI and strong unique admin password. Allow the Render service's outbound IP ranges in Atlas; use the database-specific `cpms` user with `readWrite@cpms`. The URI must contain a URL-encoded password and use verified TLS. Do not change `NODE_ENV` to development or bypass the network/TLS policy. If the first deploy fails before outbound IPs are available, create the service, allow its IP ranges, and redeploy. No passwords should be sent in chat or committed.

After Render starts, verify `/api/health`, then configure Netlify `client/public/_redirects` using the actual Render URL: `/api/* https://<actual-render-host>/api/:splat 200` followed by `/* /index.html 200`. Commit and push the redirect. Verify Netlify `/api/health` and `/api/bootstrap`, then test login, logout, registration, staff provisioning, conversation, approval, restart persistence and all privacy rules.
