-- Up Migration

-- Background music has its own switch, separate from sound effects ("sound").
ALTER TABLE user_settings ADD COLUMN music boolean NOT NULL DEFAULT true;

-- Down Migration

ALTER TABLE user_settings DROP COLUMN music;
