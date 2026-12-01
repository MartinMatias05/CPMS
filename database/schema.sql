-- CPMS relational record store. JSONB holds versioned domain fields; indexed keys and FKs enforce relationships.
-- All statements are idempotent for fresh deployment. Application serializes domain transitions in a transaction.
CREATE TABLE IF NOT EXISTS cpms_meta (id integer PRIMARY KEY CHECK (id=1), schema_version integer NOT NULL CHECK(schema_version=1), demo boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS cpms_users (id text PRIMARY KEY, data jsonb NOT NULL, email text GENERATED ALWAYS AS (data->>'email') STORED UNIQUE NOT NULL, role text GENERATED ALWAYS AS (data->>'role') STORED NOT NULL CHECK (role IN ('admin','manager','editor','client')), CHECK(data->>'id'=id), CHECK(jsonb_typeof(data)='object'));
CREATE TABLE IF NOT EXISTS cpms_projects (id text PRIMARY KEY, data jsonb NOT NULL, client_id text GENERATED ALWAYS AS (data->>'clientId') STORED NOT NULL REFERENCES cpms_users(id), editor_id text GENERATED ALWAYS AS (data->>'editorId') STORED NOT NULL REFERENCES cpms_users(id), status text GENERATED ALWAYS AS (data->>'status') STORED NOT NULL CHECK(status IN ('requested','pending','in_progress','for_review','revision','client_approved','completed','declined')), CHECK(data->>'id'=id));
CREATE TABLE IF NOT EXISTS cpms_clips (id text PRIMARY KEY, data jsonb NOT NULL, project_id text GENERATED ALWAYS AS (data->>'projectId') STORED UNIQUE REFERENCES cpms_projects(id), editor_id text GENERATED ALWAYS AS (data->>'editorId') STORED NOT NULL REFERENCES cpms_users(id), status text GENERATED ALWAYS AS (data->>'status') STORED NOT NULL CHECK(status IN ('draft','published','archived')), CHECK(data->>'id'=id));
CREATE TABLE IF NOT EXISTS cpms_threads (id text PRIMARY KEY, data jsonb NOT NULL, client_id text GENERATED ALWAYS AS (data->>'clientId') STORED NOT NULL REFERENCES cpms_users(id), editor_id text GENERATED ALWAYS AS (data->>'editorId') STORED NOT NULL REFERENCES cpms_users(id), project_id text GENERATED ALWAYS AS (data->>'projectId') STORED UNIQUE REFERENCES cpms_projects(id), CHECK(data->>'id'=id));
CREATE TABLE IF NOT EXISTS cpms_messages (id text PRIMARY KEY, data jsonb NOT NULL, thread_id text GENERATED ALWAYS AS (data->>'threadId') STORED NOT NULL REFERENCES cpms_threads(id), sender_id text GENERATED ALWAYS AS (data->>'senderId') STORED NOT NULL REFERENCES cpms_users(id), CHECK(data->>'id'=id));
CREATE TABLE IF NOT EXISTS cpms_notifications (id text PRIMARY KEY, data jsonb NOT NULL, user_id text GENERATED ALWAYS AS (data->>'userId') STORED NOT NULL REFERENCES cpms_users(id), CHECK(data->>'id'=id));
CREATE TABLE IF NOT EXISTS cpms_logs (id text PRIMARY KEY, data jsonb NOT NULL, actor_id text GENERATED ALWAYS AS (data->>'actorId') STORED NOT NULL REFERENCES cpms_users(id), CHECK(data->>'id'=id));
CREATE TABLE IF NOT EXISTS cpms_saved (user_id text NOT NULL REFERENCES cpms_users(id), clip_id text NOT NULL REFERENCES cpms_clips(id) ON DELETE CASCADE, PRIMARY KEY(user_id,clip_id));
CREATE TABLE IF NOT EXISTS cpms_events (id text PRIMARY KEY, data jsonb NOT NULL, CHECK(data->>'id'=id));
CREATE TABLE IF NOT EXISTS cpms_sessions (token_hash char(64) PRIMARY KEY, user_id text NOT NULL REFERENCES cpms_users(id) DEFERRABLE INITIALLY DEFERRED, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, absolute_expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS cpms_session_expiry ON cpms_sessions(expires_at);
CREATE INDEX IF NOT EXISTS cpms_session_user ON cpms_sessions(user_id);
CREATE INDEX IF NOT EXISTS cpms_project_client ON cpms_projects(client_id);
CREATE INDEX IF NOT EXISTS cpms_project_editor ON cpms_projects(editor_id);
CREATE INDEX IF NOT EXISTS cpms_project_status ON cpms_projects(status);
CREATE INDEX IF NOT EXISTS cpms_message_thread ON cpms_messages(thread_id);
CREATE INDEX IF NOT EXISTS cpms_notification_user ON cpms_notifications(user_id);
