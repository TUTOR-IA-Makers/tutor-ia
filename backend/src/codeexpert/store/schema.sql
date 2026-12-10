-- Applied idempotently when a PostgresStore starts. See docs/adr/0012.

CREATE TABLE IF NOT EXISTS runs (
    run_id       text PRIMARY KEY,
    status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'complete')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS run_artifacts (
    run_id     text NOT NULL REFERENCES runs (run_id) ON DELETE CASCADE,
    name       text NOT NULL,
    content    text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, name)
);

-- The library lists finished questions, newest first.
CREATE INDEX IF NOT EXISTS runs_complete_idx ON runs (completed_at DESC) WHERE status = 'complete';

-- Additive upgrade of the G0-4 schema; legacy artifacts remain readable.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS constraints jsonb;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS input_quantity integer;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS reviewed boolean NOT NULL DEFAULT false;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS steps jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS input_tokens bigint CHECK (input_tokens >= 0);
ALTER TABLE runs ADD COLUMN IF NOT EXISTS output_tokens bigint CHECK (output_tokens >= 0);
ALTER TABLE runs ADD COLUMN IF NOT EXISTS cost numeric(20, 10) CHECK (cost >= 0);

CREATE TABLE IF NOT EXISTS questions (
    run_id text PRIMARY KEY REFERENCES runs (run_id) ON DELETE CASCADE,
    name text NOT NULL,
    statement text NOT NULL,
    reference_solution text NOT NULL,
    constraints jsonb,
    difficulty text CHECK (difficulty IN ('muito facil', 'facil', 'medio', 'dificil', 'muito dificil')),
    axis text CHECK (axis IN ('fundamentos', 'controle de fluxo',
                             'estruturas de dados e ponteiros', 'modularizacao'))
);

-- The question lifecycle (G3-1, docs/adr/0015). It lives on runs, not questions:
-- a question is GERANDO or FALHOU_VERIFICACAO before its snapshot row exists.
-- The CHECK lists QuestionState; tests/unit/test_question_classification.py
-- fails when the two disagree.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS
    state text CHECK (state IN ('GERANDO', 'GERADA', 'FALHOU_VERIFICACAO', 'APROVADA', 'REJEITADA'))
    NOT NULL DEFAULT 'GERANDO';
-- Runs completed before the lifecycle existed are generated questions nobody has
-- reviewed. Also repairs a run whose process died between completing and
-- recording GERADA, so it is safe to repeat on every start.
UPDATE runs SET state = 'GERADA' WHERE status = 'complete' AND state = 'GERANDO';
-- Who approved and when (G3-2, docs/adr/0016). Written in the same statement that
-- sets state = 'APROVADA'; NULL on every question nobody has approved.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS approved_by text;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS approved_at timestamptz;
-- The G1-2 placeholder only ever held 'draft'; the state now lives on runs.
ALTER TABLE questions DROP COLUMN IF EXISTS state;

CREATE TABLE IF NOT EXISTS test_cases (
    run_id text NOT NULL REFERENCES questions (run_id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position >= 0),
    input text NOT NULL,
    output text NOT NULL,
    PRIMARY KEY (run_id, position)
);
-- Category and visibility of each case (G1-4, #74). NULL visibility marks a row
-- written before the column existed; it is read with the positional default
-- (codeexpert.domain.load_testcases). The CHECKs list CaseCategory and CaseVisibility.
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS
    category text CHECK (category IN ('tipico', 'limite', 'borda', 'invalido'));
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS
    visibility text CHECK (visibility IN ('publico', 'privado'));

-- The background generation job (G0-8, docs/adr/0017). On runs, beside the
-- question state and independent of it: INTERROMPIDO describes the process that
-- generates, not the question. NULL on runs no background job ever started (the
-- RPC routes, and runs from before G0-8). The CHECK lists JobState;
-- tests/unit/test_question_classification.py fails when the two disagree.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS
    job_state text CHECK (job_state IN ('EM_ANDAMENTO', 'INTERROMPIDO', 'FALHOU', 'CONCLUIDO'));
ALTER TABLE runs ADD COLUMN IF NOT EXISTS job_step text;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS job_failure_reason text;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS job_error text;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS job_updated_at timestamptz;
