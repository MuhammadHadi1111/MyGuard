-- MyGuard migration 0004: link the main phone to the admin account
--
-- The main phone created with "Create the main phone key" used to be saved with
-- user_id NULL, so the app showed "No account on this phone (PIN lock only)".
-- Give that admin email a user row when it is missing, and attach every device
-- that has no account to that row.

INSERT INTO users (username, email, pass_hash, disabled, sess_ver, created_at)
SELECT 'workforme903@gmail.com', 'workforme903@gmail.com', '', 0, 1,
       CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE NOT EXISTS (
  SELECT 1 FROM users
  WHERE (email IS NOT NULL AND lower(email) = 'workforme903@gmail.com')
     OR (email IS NULL AND lower(username) = 'workforme903@gmail.com')
);

UPDATE devices
SET user_id = (
  SELECT id FROM users
  WHERE (email IS NOT NULL AND lower(email) = 'workforme903@gmail.com')
     OR (email IS NULL AND lower(username) = 'workforme903@gmail.com')
  LIMIT 1
)
WHERE user_id IS NULL;
