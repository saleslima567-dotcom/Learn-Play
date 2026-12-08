-- A successful password change consumes all reset links and revokes that account's
-- sessions in the same SQLite transaction, including concurrent reset attempts.
CREATE TRIGGER auth_password_changed
AFTER UPDATE OF password_hash ON "user"
WHEN OLD.password_hash <> NEW.password_hash
BEGIN
  DELETE FROM password_reset WHERE user_id=NEW.id;
  UPDATE server_session SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE user_id=NEW.id AND revoked_at IS NULL;
END;
CREATE INDEX IF NOT EXISTS ix_d1_server_session_user_active ON server_session(user_id, revoked_at);
CREATE INDEX IF NOT EXISTS ix_d1_server_session_expiry ON server_session(expires_at);
CREATE INDEX IF NOT EXISTS ix_d1_rate_limit_window ON rate_limit_bucket("window");
