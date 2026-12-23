-- Classes, enrolments, lists, materials, activities and submissions (docs/adr/0027, 0028). Applied on
-- every start, so every statement is idempotent.
--
-- No foreign key to `teachers`: that table belongs to the account store, which
-- may create its schema after this one. Ids are checked by the API instead.

CREATE TABLE IF NOT EXISTS classrooms (
    id text PRIMARY KEY,
    name text NOT NULL,
    teacher_id text NOT NULL,
    teacher_name text NOT NULL,
    join_code text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS classrooms_teacher ON classrooms (teacher_id);

CREATE TABLE IF NOT EXISTS enrollments (
    classroom_id text NOT NULL REFERENCES classrooms (id) ON DELETE CASCADE,
    student_id text NOT NULL,
    student_name text NOT NULL,
    enrolled_at timestamptz NOT NULL,
    PRIMARY KEY (classroom_id, student_id)
);

CREATE INDEX IF NOT EXISTS enrollments_student ON enrollments (student_id);

CREATE TABLE IF NOT EXISTS activities (
    id text PRIMARY KEY,
    classroom_id text NOT NULL REFERENCES classrooms (id) ON DELETE CASCADE,
    title text NOT NULL,
    published_at timestamptz NOT NULL,
    -- RN-ARQ-01: what every submission is graded against, frozen at publication.
    snapshot jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS activities_classroom ON activities (classroom_id);

-- Sections, and the lists of questions inside them (docs/adr/0028). An
-- activity published before lists existed keeps a null unit_id and is shown apart.
CREATE TABLE IF NOT EXISTS sections (
    id text PRIMARY KEY,
    classroom_id text NOT NULL REFERENCES classrooms (id) ON DELETE CASCADE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    position integer NOT NULL,
    created_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS sections_classroom ON sections (classroom_id, position);

-- position: within the section, shared with its materials.
CREATE TABLE IF NOT EXISTS units (
    id text PRIMARY KEY,
    classroom_id text NOT NULL REFERENCES classrooms (id) ON DELETE CASCADE,
    section_id text NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    position integer NOT NULL,
    created_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS units_section ON units (section_id, position);

ALTER TABLE activities ADD COLUMN IF NOT EXISTS unit_id text REFERENCES units (id) ON DELETE CASCADE;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS activities_unit ON activities (unit_id, position);

CREATE TABLE IF NOT EXISTS materials (
    id text PRIMARY KEY,
    classroom_id text NOT NULL REFERENCES classrooms (id) ON DELETE CASCADE,
    section_id text NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
    title text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('link', 'texto', 'arquivo')),
    url text,
    body text NOT NULL DEFAULT '',
    file jsonb,
    position integer NOT NULL,
    created_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS materials_section ON materials (section_id, position);

-- The bytes of uploaded files, apart from the row so listing materials never
-- reads them. Sized by CODEEXPERT_MATERIAL_MAX_BYTES (docs/adr/0028).
CREATE TABLE IF NOT EXISTS material_files (
    material_id text PRIMARY KEY REFERENCES materials (id) ON DELETE CASCADE,
    data bytea NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
    id text PRIMARY KEY,
    activity_id text NOT NULL REFERENCES activities (id) ON DELETE CASCADE,
    classroom_id text NOT NULL,
    student_id text NOT NULL,
    student_name text NOT NULL,
    -- A student's code is personal data (LGPD): deleted after the retention
    -- period by the retention sweep (startup, then daily). See docs/adr/0027.
    source text NOT NULL,
    submitted_at timestamptz NOT NULL,
    state text NOT NULL CHECK (state IN ('ENFILEIRADA', 'AVALIANDO', 'AVALIADA', 'FALHA_INFRA')),
    updated_at timestamptz NOT NULL,
    result jsonb,
    failure_reason text
);

CREATE INDEX IF NOT EXISTS submissions_activity ON submissions (activity_id, student_id);
CREATE INDEX IF NOT EXISTS submissions_pending ON submissions (state)
    WHERE state IN ('ENFILEIRADA', 'AVALIANDO');

-- Optional practice: the student predicted a public example's output
-- (docs/adr/0029). Never part of the grade.
CREATE TABLE IF NOT EXISTS practices (
    activity_id text NOT NULL REFERENCES activities (id) ON DELETE CASCADE,
    classroom_id text NOT NULL,
    student_id text NOT NULL,
    solved_at timestamptz NOT NULL,
    PRIMARY KEY (activity_id, student_id)
);

CREATE INDEX IF NOT EXISTS practices_student ON practices (student_id);
