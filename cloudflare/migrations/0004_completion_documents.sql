CREATE UNIQUE INDEX IF NOT EXISTS assessment_attempt_revision_number
  ON assessment_attempt(assessment_id, student_id, revision, attempt_number);
