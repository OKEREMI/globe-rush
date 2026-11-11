-- Up Migration

-- Password handling for staff (owner, 2026-11-11). A temporary password (a
-- new login, or one an admin reset) must be changed at the first sign-in
-- before anything else works.
ALTER TABLE staff_users ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE staff_users ADD COLUMN password_changed_at timestamptz;

-- Down Migration

ALTER TABLE staff_users DROP COLUMN password_changed_at;
ALTER TABLE staff_users DROP COLUMN must_change_password;
