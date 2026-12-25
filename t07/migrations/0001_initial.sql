-- The Morgan Times / PDS diary schema v2
-- Apply only to the new, empty D1 database via migrations.
-- No sample plans, tasks, executions or reviews are inserted.

CREATE TABLE id_sequences (
    name TEXT NOT NULL PRIMARY KEY CHECK (name = 'plan'),
    last_value INTEGER NOT NULL DEFAULT 0 CHECK (last_value >= 0)
) STRICT;

INSERT INTO id_sequences (name, last_value) VALUES ('plan', 0);

CREATE TABLE plans (
    id TEXT NOT NULL PRIMARY KEY,
    plan_no INTEGER NOT NULL UNIQUE CHECK (plan_no > 0),
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 60),
    start_date TEXT NOT NULL CHECK (date(start_date, '+0 days') IS start_date),
    end_date TEXT NOT NULL CHECK (date(end_date, '+0 days') IS end_date AND end_date >= start_date),
    priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 3),
    success_criteria TEXT NOT NULL CHECK (length(trim(success_criteria)) BETWEEN 1 AND 160),
    estimated_minutes INTEGER NOT NULL CHECK (estimated_minutes >= 0),
    carried_improvement TEXT CHECK (carried_improvement IS NULL OR length(trim(carried_improvement)) BETWEEN 1 AND 80),
    source_review_id TEXT REFERENCES reviews(id) ON DELETE RESTRICT,
    current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
    last_todo_no INTEGER NOT NULL DEFAULT 0 CHECK (last_todo_no >= 0),
    created_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', created_at) IS created_at),
    updated_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) IS updated_at AND updated_at >= created_at),
    CHECK (id = 'PLN-' || plan_no),
    CHECK ((source_review_id IS NULL) = (carried_improvement IS NULL))
) STRICT;

CREATE TABLE plan_versions (
    id TEXT NOT NULL PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
    version INTEGER NOT NULL CHECK (version > 0),
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 60),
    start_date TEXT NOT NULL CHECK (date(start_date, '+0 days') IS start_date),
    end_date TEXT NOT NULL CHECK (date(end_date, '+0 days') IS end_date AND end_date >= start_date),
    priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 3),
    success_criteria TEXT NOT NULL CHECK (length(trim(success_criteria)) BETWEEN 1 AND 160),
    estimated_minutes INTEGER NOT NULL CHECK (estimated_minutes >= 0),
    carried_improvement TEXT CHECK (carried_improvement IS NULL OR length(trim(carried_improvement)) BETWEEN 1 AND 80),
    source_review_id TEXT REFERENCES reviews(id) ON DELETE RESTRICT,
    saved_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', saved_at) IS saved_at),
    UNIQUE (plan_id, version),
    CHECK (id = 'VER-' || substr(plan_id, 5) || '.' || version),
    CHECK ((source_review_id IS NULL) = (carried_improvement IS NULL))
) STRICT;

CREATE TABLE todos (
    id TEXT NOT NULL PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
    todo_no INTEGER NOT NULL CHECK (todo_no > 0),
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
    due_date TEXT CHECK (due_date IS NULL OR date(due_date, '+0 days') IS due_date),
    priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 3),
    tag TEXT NOT NULL DEFAULT '' CHECK (length(tag) <= 20),
    estimated_minutes INTEGER NOT NULL CHECK (estimated_minutes >= 0),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
    last_execution_no INTEGER NOT NULL DEFAULT 0 CHECK (last_execution_no >= 0),
    last_completion_no INTEGER NOT NULL DEFAULT 0 CHECK (last_completion_no >= 0),
    created_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', created_at) IS created_at),
    updated_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) IS updated_at AND updated_at >= created_at),
    deleted_at TEXT CHECK (deleted_at IS NULL OR (strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at) IS deleted_at AND deleted_at >= created_at)),
    UNIQUE (plan_id, todo_no),
    CHECK (id = 'TDO-' || substr(plan_id, 5) || '.' || todo_no)
) STRICT;

CREATE TABLE executions (
    id TEXT NOT NULL PRIMARY KEY,
    todo_id TEXT NOT NULL REFERENCES todos(id) ON DELETE RESTRICT,
    execution_no INTEGER NOT NULL CHECK (execution_no > 0),
    started_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', started_at) IS started_at AND substr(started_at, 18, 6) = '00.000'),
    ended_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', ended_at) IS ended_at AND substr(ended_at, 18, 6) = '00.000' AND ended_at > started_at),
    actual_minutes INTEGER NOT NULL CHECK (actual_minutes > 0 AND actual_minutes = (unixepoch(ended_at) - unixepoch(started_at)) / 60),
    blocked_reason TEXT NOT NULL DEFAULT '' CHECK (length(blocked_reason) <= 120),
    created_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', created_at) IS created_at),
    updated_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) IS updated_at AND updated_at >= created_at),
    UNIQUE (todo_id, execution_no),
    CHECK (id = 'EXE-' || substr(todo_id, 5) || '.' || execution_no)
) STRICT;

CREATE TABLE completions (
    id TEXT NOT NULL PRIMARY KEY,
    todo_id TEXT NOT NULL REFERENCES todos(id) ON DELETE RESTRICT,
    completion_no INTEGER NOT NULL CHECK (completion_no > 0),
    idempotency_key TEXT NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 1 AND 128),
    completed_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', completed_at) IS completed_at),
    canceled_at TEXT CHECK (canceled_at IS NULL OR (strftime('%Y-%m-%dT%H:%M:%fZ', canceled_at) IS canceled_at AND canceled_at >= completed_at)),
    UNIQUE (todo_id, completion_no),
    CHECK (id = 'CMP-' || substr(todo_id, 5) || '.' || completion_no)
) STRICT;

CREATE TABLE reviews (
    id TEXT NOT NULL PRIMARY KEY,
    plan_id TEXT NOT NULL UNIQUE REFERENCES plans(id) ON DELETE RESTRICT,
    improvement TEXT NOT NULL CHECK (length(trim(improvement)) BETWEEN 1 AND 80),
    created_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', created_at) IS created_at),
    updated_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) IS updated_at AND updated_at >= created_at),
    CHECK (id = 'REV-' || substr(plan_id, 5))
) STRICT;

-- Only one non-canceled completion per todo, even with concurrent requests.
CREATE UNIQUE INDEX uq_active_completion ON completions(todo_id) WHERE canceled_at IS NULL;
CREATE INDEX idx_todos_plan_due ON todos(plan_id, deleted_at, due_date, todo_no);
CREATE INDEX idx_todos_plan_priority ON todos(plan_id, deleted_at, priority DESC, todo_no);
CREATE INDEX idx_executions_todo_start ON executions(todo_id, started_at DESC, execution_no);
CREATE INDEX idx_plans_source_review ON plans(source_review_id);
CREATE INDEX idx_versions_source_review ON plan_versions(source_review_id);
