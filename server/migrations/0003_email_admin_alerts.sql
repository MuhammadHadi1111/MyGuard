-- MyGuard migration 0003: email logins, admin passwords, admin sign-in alerts

-- Users sign in with an email. Old rows keep email NULL and fall back to
-- their username (the code compares lower(username) with the typed email).
ALTER TABLE users ADD COLUMN email TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(lower(email));

-- Passwords chosen by the two admin emails on their first sign in.
CREATE TABLE IF NOT EXISTS admin_passwords (
  email TEXT PRIMARY KEY,
  pass_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Every sign in attempt for an admin email (good or bad password, or the
-- GitHub backup). status: accepted | pending | refused | notice.
CREATE TABLE IF NOT EXISTS sign_in_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  email TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  country TEXT,
  agent TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'password',
  result TEXT NOT NULL,
  status TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sign_in_alerts_at ON sign_in_alerts(at);
