-- MyGuard migration 0005: move the main phone to the muhammadfha86 account
--
-- Migration 0004 linked every device with user_id NULL to workforme903@gmail.com.
-- The owner created the main phone while signed in as muhammadfha86@gmail.com,
-- so move that one main phone to the muhammadfha86 user row when it exists.

INSERT INTO users (username, email, pass_hash, disabled, sess_ver, created_at)
SELECT 'muhammadfha86@gmail.com', 'muhammadfha86@gmail.com', '', 0, 1,
       CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE NOT EXISTS (
  SELECT 1 FROM users
  WHERE (email IS NOT NULL AND lower(email) = 'muhammadfha86@gmail.com')
     OR (email IS NULL AND lower(username) = 'muhammadfha86@gmail.com')
);

UPDATE devices
SET user_id = (
  SELECT id FROM users
  WHERE (email IS NOT NULL AND lower(email) = 'muhammadfha86@gmail.com')
     OR (email IS NULL AND lower(username) = 'muhammadfha86@gmail.com')
  LIMIT 1
)
WHERE name = 'Main phone'
  AND is_main = 1
  AND user_id = (
        SELECT id FROM users
        WHERE (email IS NOT NULL AND lower(email) = 'workforme903@gmail.com')
           OR (email IS NULL AND lower(username) = 'workforme903@gmail.com')
        LIMIT 1
      )
  AND EXISTS (
        SELECT 1 FROM users
        WHERE (email IS NOT NULL AND lower(email) = 'muhammadfha86@gmail.com')
           OR (email IS NULL AND lower(username) = 'muhammadfha86@gmail.com')
      );
