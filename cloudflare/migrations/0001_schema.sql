-- Observed LearnPlay application schema, adapted to SQLite/D1. No production rows.

CREATE TABLE "assessment" (
  "id" TEXT NOT NULL,
  "course_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "passing_score" INTEGER NOT NULL,
  "max_attempts" INTEGER NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "assessment_course_id_fkey" FOREIGN KEY (course_id) REFERENCES course(id),
  CONSTRAINT "assessment_course_id_key" UNIQUE (course_id),
  CONSTRAINT "assessment_pkey" PRIMARY KEY (id)
);

CREATE TABLE "assessment_attempt" (
  "id" TEXT NOT NULL,
  "assessment_id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "attempt_number" INTEGER NOT NULL,
  "score" INTEGER NOT NULL,
  "submitted_at" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "assessment_attempt_assessment_id_fkey" FOREIGN KEY (assessment_id) REFERENCES assessment(id),
  CONSTRAINT "assessment_attempt_pkey" PRIMARY KEY (id),
  CONSTRAINT "assessment_attempt_student_id_fkey" FOREIGN KEY (student_id) REFERENCES "user"(id)
);

CREATE TABLE "assessment_question" (
  "id" TEXT NOT NULL,
  "assessment_id" TEXT NOT NULL,
  "prompt" TEXT NOT NULL,
  "options" TEXT NOT NULL CHECK ("options" IS NULL OR json_valid("options")),
  "correct_option" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,
  CONSTRAINT "assessment_question_assessment_id_fkey" FOREIGN KEY (assessment_id) REFERENCES assessment(id) ON DELETE CASCADE,
  CONSTRAINT "assessment_question_pkey" PRIMARY KEY (id)
);

CREATE TABLE "course" (
  "id" TEXT NOT NULL,
  "instructor_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "level" TEXT NOT NULL,
  "price" NUMERIC NOT NULL,
  "status" TEXT NOT NULL,
  "cover_color" TEXT NOT NULL,
  CONSTRAINT "course_instructor_id_fkey" FOREIGN KEY (instructor_id) REFERENCES "user"(id),
  CONSTRAINT "course_pkey" PRIMARY KEY (id)
);

CREATE TABLE "course_resume" (
  "id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "course_id" TEXT NOT NULL,
  "lesson_id" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL,
  CONSTRAINT "course_resume_course_id_fkey" FOREIGN KEY (course_id) REFERENCES course(id),
  CONSTRAINT "course_resume_lesson_id_fkey" FOREIGN KEY (lesson_id) REFERENCES lesson(id),
  CONSTRAINT "course_resume_pkey" PRIMARY KEY (id),
  CONSTRAINT "course_resume_student_id_fkey" FOREIGN KEY (student_id) REFERENCES "user"(id),
  CONSTRAINT "uq_resume_student_course" UNIQUE (student_id, course_id)
);

CREATE TABLE "demo_payment" (
  "enrollment_id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "amount" NUMERIC NOT NULL,
  "course_title" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "approved_at" TEXT,
  CONSTRAINT "demo_payment_enrollment_id_fkey" FOREIGN KEY (enrollment_id) REFERENCES enrollment(id) ON DELETE CASCADE,
  CONSTRAINT "demo_payment_pkey" PRIMARY KEY (enrollment_id),
  CONSTRAINT "demo_payment_reference_key" UNIQUE (reference)
);

CREATE TABLE "enrollment" (
  "id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "course_id" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  "activated_at" TEXT,
  CONSTRAINT "enrollment_course_id_fkey" FOREIGN KEY (course_id) REFERENCES course(id),
  CONSTRAINT "enrollment_pkey" PRIMARY KEY (id),
  CONSTRAINT "enrollment_student_id_fkey" FOREIGN KEY (student_id) REFERENCES "user"(id),
  CONSTRAINT "uq_enrollment_student_course" UNIQUE (student_id, course_id)
);

CREATE TABLE "favorite" (
  "id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "course_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  CONSTRAINT "favorite_course_id_fkey" FOREIGN KEY (course_id) REFERENCES course(id),
  CONSTRAINT "favorite_pkey" PRIMARY KEY (id),
  CONSTRAINT "favorite_student_id_fkey" FOREIGN KEY (student_id) REFERENCES "user"(id),
  CONSTRAINT "uq_favorite_student_course" UNIQUE (student_id, course_id)
);

CREATE TABLE "issued_certificate" (
  "enrollment_id" TEXT NOT NULL,
  "holder_name" TEXT NOT NULL,
  "course_title" TEXT NOT NULL,
  "duration_minutes" INTEGER NOT NULL,
  "issued_at" TEXT NOT NULL,
  CONSTRAINT "issued_certificate_enrollment_id_fkey" FOREIGN KEY (enrollment_id) REFERENCES enrollment(id) ON DELETE CASCADE,
  CONSTRAINT "issued_certificate_pkey" PRIMARY KEY (enrollment_id)
);

CREATE TABLE "lesson" (
  "id" TEXT NOT NULL,
  "section_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "duration_seconds" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "media_key" TEXT,
  CONSTRAINT "lesson_pkey" PRIMARY KEY (id),
  CONSTRAINT "lesson_section_id_fkey" FOREIGN KEY (section_id) REFERENCES section(id) ON DELETE CASCADE
);

CREATE TABLE "lesson_completion" (
  "id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "lesson_id" TEXT NOT NULL,
  "completed_at" TEXT NOT NULL,
  CONSTRAINT "lesson_completion_lesson_id_fkey" FOREIGN KEY (lesson_id) REFERENCES lesson(id),
  CONSTRAINT "lesson_completion_pkey" PRIMARY KEY (id),
  CONSTRAINT "lesson_completion_student_id_fkey" FOREIGN KEY (student_id) REFERENCES "user"(id),
  CONSTRAINT "uq_completion_student_lesson" UNIQUE (student_id, lesson_id)
);

CREATE TABLE "notification_outbox" (
  "id" TEXT NOT NULL,
  "event_key" TEXT NOT NULL,
  "recipient_id" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "payload" TEXT NOT NULL CHECK ("payload" IS NULL OR json_valid("payload")),
  "status" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL,
  CONSTRAINT "notification_outbox_event_key_key" UNIQUE (event_key),
  CONSTRAINT "notification_outbox_pkey" PRIMARY KEY (id),
  CONSTRAINT "notification_outbox_recipient_id_fkey" FOREIGN KEY (recipient_id) REFERENCES "user"(id)
);

CREATE TABLE "password_reset" (
  "token_digest" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL,
  CONSTRAINT "password_reset_pkey" PRIMARY KEY (token_digest),
  CONSTRAINT "password_reset_user_id_fkey" FOREIGN KEY (user_id) REFERENCES "user"(id) ON DELETE CASCADE
);

CREATE TABLE "payment_event" (
  "id" TEXT NOT NULL,
  "provider_event_id" TEXT NOT NULL,
  "enrollment_id" TEXT NOT NULL,
  "payload_digest" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "received_at" TEXT NOT NULL,
  CONSTRAINT "payment_event_enrollment_id_fkey" FOREIGN KEY (enrollment_id) REFERENCES enrollment(id),
  CONSTRAINT "payment_event_pkey" PRIMARY KEY (id),
  CONSTRAINT "payment_event_provider_event_id_key" UNIQUE (provider_event_id)
);

CREATE TABLE "project_achievement" (
  "student_id" TEXT NOT NULL,
  "course_id" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  CONSTRAINT "project_achievement_course_id_fkey" FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE CASCADE,
  CONSTRAINT "project_achievement_pkey" PRIMARY KEY (student_id, course_id),
  CONSTRAINT "project_achievement_student_id_fkey" FOREIGN KEY (student_id) REFERENCES "user"(id) ON DELETE CASCADE
);

CREATE TABLE "rate_limit_bucket" (
  "key" TEXT NOT NULL,
  "window" INTEGER NOT NULL,
  "count" INTEGER NOT NULL,
  CONSTRAINT "rate_limit_bucket_pkey" PRIMARY KEY (key, "window")
);

CREATE TABLE "registration_email" (
  "email" TEXT NOT NULL,
  "token_digest" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL,
  CONSTRAINT "registration_email_pkey" PRIMARY KEY (email),
  CONSTRAINT "registration_email_token_digest_key" UNIQUE (token_digest)
);

CREATE TABLE "section" (
  "id" TEXT NOT NULL,
  "course_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  CONSTRAINT "section_course_id_fkey" FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE CASCADE,
  CONSTRAINT "section_pkey" PRIMARY KEY (id)
);

CREATE TABLE "server_session" (
  "id" TEXT NOT NULL,
  "user_id" TEXT,
  "csrf_hash" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL,
  "revoked_at" TEXT,
  CONSTRAINT "server_session_pkey" PRIMARY KEY (id),
  CONSTRAINT "server_session_user_id_fkey" FOREIGN KEY (user_id) REFERENCES "user"(id)
);

CREATE TABLE "shared_certificate" (
  "enrollment_id" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "holder_name" TEXT NOT NULL,
  "course_title" TEXT NOT NULL,
  "issued_at" TEXT NOT NULL,
  CONSTRAINT "shared_certificate_enrollment_id_fkey" FOREIGN KEY (enrollment_id) REFERENCES enrollment(id) ON DELETE CASCADE,
  CONSTRAINT "shared_certificate_pkey" PRIMARY KEY (enrollment_id),
  CONSTRAINT "shared_certificate_token_key" UNIQUE (token)
);

CREATE TABLE "user" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  CONSTRAINT "user_pkey" PRIMARY KEY (id)
);

CREATE INDEX ix_course_resume_course_id ON course_resume (course_id);
CREATE INDEX ix_course_resume_student_id ON course_resume (student_id);
CREATE INDEX ix_favorite_course_id ON favorite (course_id);
CREATE INDEX ix_favorite_student_id ON favorite (student_id);
CREATE INDEX ix_password_reset_expires_at ON password_reset (expires_at);
CREATE INDEX ix_password_reset_user_id ON password_reset (user_id);
CREATE INDEX ix_registration_email_expires_at ON registration_email (expires_at);
CREATE UNIQUE INDEX ix_user_email ON "user" (email);
CREATE INDEX IF NOT EXISTS ix_d1_course_status_order ON course(status,title,id);
CREATE INDEX IF NOT EXISTS ix_d1_section_course_order ON section(course_id,position);
CREATE INDEX IF NOT EXISTS ix_d1_lesson_section_status ON lesson(section_id,status,position);
