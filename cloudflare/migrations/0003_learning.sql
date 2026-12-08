-- Register outbox notifications once per enrollment/finished course.
-- The Worker does not send notifications to real users from staging.
CREATE TRIGGER d1_enrollment_needs_confirmation_new
AFTER INSERT ON enrollment
WHEN NEW.status = 'active'
BEGIN
  INSERT INTO notification_outbox(id,event_key,recipient_id,event_type,payload,status,attempts,created_at)
  VALUES(lower(hex(randomblob(16))),'enrollment:'||NEW.id,NEW.student_id,'enrollment_confirmed',
         json_object('course_id',NEW.course_id),'pending',0,NEW.created_at)
  ON CONFLICT(event_key) DO NOTHING;
END;
CREATE TRIGGER d1_enrollment_needs_confirmation_activate
AFTER UPDATE OF status ON enrollment
WHEN NEW.status='active' AND OLD.status<>'active'
BEGIN
  INSERT INTO notification_outbox(id,event_key,recipient_id,event_type,payload,status,attempts,created_at)
  VALUES(lower(hex(randomblob(16))),'enrollment:'||NEW.id,NEW.student_id,'enrollment_confirmed',
         json_object('course_id',NEW.course_id),'pending',0,NEW.activated_at)
  ON CONFLICT(event_key) DO NOTHING;
END;
CREATE TRIGGER d1_lesson_progress_notification
AFTER INSERT ON lesson_completion
BEGIN
  INSERT INTO notification_outbox(id,event_key,recipient_id,event_type,payload,status,attempts,created_at)
  SELECT lower(hex(randomblob(16))),'course-complete:'||NEW.student_id||':'||s.course_id,NEW.student_id,
         'course_completed',json_object('course_id',s.course_id),'pending',0,NEW.completed_at
    FROM lesson l JOIN section s ON s.id=l.section_id
   WHERE l.id=NEW.lesson_id AND l.status='published'
     AND NOT EXISTS (
      SELECT 1 FROM lesson l2 JOIN section s2 ON s2.id=l2.section_id
       WHERE s2.course_id=s.course_id AND l2.status='published' AND NOT EXISTS (
        SELECT 1 FROM lesson_completion done WHERE done.student_id=NEW.student_id AND done.lesson_id=l2.id
       )
     )
  ON CONFLICT(event_key) DO NOTHING;
END;
CREATE INDEX IF NOT EXISTS ix_d1_enrollment_student_sort ON enrollment(student_id,created_at);
