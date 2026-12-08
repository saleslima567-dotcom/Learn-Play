ALTER TABLE assessment ADD COLUMN editor_write_id TEXT;
CREATE INDEX IF NOT EXISTS course_by_instructor ON course(instructor_id);
CREATE INDEX IF NOT EXISTS assessment_question_position ON assessment_question(assessment_id,position);
