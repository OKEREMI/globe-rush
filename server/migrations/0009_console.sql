-- Up Migration

-- Admin console upgrade (M5). Approved by the owner on 2026-11-10.

-- Last 4 digits of the sign-up phone, so staff can find a player by them.
-- The full number stays encrypted; this column is filled at sign-up and, for
-- players who joined earlier, by the server at start-up (it holds the key).
ALTER TABLE users ADD COLUMN phone_last4 char(4) CHECK (phone_last4 ~ '^[0-9]{4}$');
CREATE INDEX users_phone_last4 ON users (phone_last4) WHERE phone_last4 IS NOT NULL;

-- Staff notes on a player. Add-only: the app login can insert and read but
-- never change or delete a note, and every note is also in the audit log.
CREATE TABLE staff_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id),
  staff_id    uuid NOT NULL REFERENCES staff_users (id),
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 3 AND 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staff_notes_user ON staff_notes (user_id, created_at DESC);
GRANT SELECT, INSERT ON staff_notes TO globerush_app;

-- Idle sign-out after 15 minutes (enforced by the server).
ALTER TABLE staff_sessions ADD COLUMN last_active_at timestamptz NOT NULL DEFAULT now();

-- Down Migration

ALTER TABLE staff_sessions DROP COLUMN last_active_at;
DROP TABLE staff_notes;
DROP INDEX users_phone_last4;
ALTER TABLE users DROP COLUMN phone_last4;
