CREATE TRIGGER admin_access_change_revoke_sessions
AFTER UPDATE OF role,status ON "user"
WHEN OLD.role<>NEW.role OR OLD.status<>NEW.status
BEGIN
  UPDATE server_session SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE user_id=NEW.id AND revoked_at IS NULL;
END;

CREATE TRIGGER delete_student_dependencies
BEFORE DELETE ON "user"
WHEN OLD.role='student'
BEGIN
  DELETE FROM payment_event WHERE enrollment_id IN (SELECT id FROM enrollment WHERE student_id=OLD.id);
  DELETE FROM assessment_attempt WHERE student_id=OLD.id;
  DELETE FROM course_resume WHERE student_id=OLD.id;
  DELETE FROM lesson_completion WHERE student_id=OLD.id;
  DELETE FROM favorite WHERE student_id=OLD.id;
  DELETE FROM notification_outbox WHERE recipient_id=OLD.id;
  DELETE FROM server_session WHERE user_id=OLD.id;
  DELETE FROM enrollment WHERE student_id=OLD.id;
END;
