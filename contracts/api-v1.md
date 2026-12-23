# API v1 — The Morgan Times
Base: /api. All request/response JSON uses snake_case. POST/PATCH/PUT require Content-Type: application/json. Error: {"error":{"code":"...","message":"..."}}. Success returns a row, array or documented object. Updates (PATCH) send all editable fields. IDs and counters are server generated. All times represent UTC ISO milliseconds; date-only fields are Seoul calendar dates. A local execution minute such as 2026-12-21T10:00 is interpreted as Asia/Seoul (UTC+09:00). No login in this assignment.

## Endpoints
|Method|Path|Body / query|Success|
|---|---|---|---|
|GET|/health|—|ok, database, schema_version, table_count, tables|
|GET|/state|—|consistent snapshot of six user tables, including deleted/canceled history|
|GET|/export|—|same data fields as state, downloadable JSON|
|GET|/plans|—|plans array|
|POST|/plans|plan fields + optional source_review_id|201 plan + initial version created|
|GET|/plans/:id|—|plan|
|PATCH|/plans/:id|plan fields|updated plan + new version|
|GET|/plans/:id/versions|—|version array, ascending|
|GET|/plans/:id/summary|—|aggregate, evidence and review|
|GET|/todos|plan_id required, q, status, priority, tag, sort optional|nondeleted todo array|
|POST|/todos|plan_id + todo fields|201 todo|
|GET|/todos/:id|—|todo|
|PATCH|/todos/:id|todo fields|updated todo|
|DELETE|/todos/:id|—|soft-deleted todo; active completion canceled|
|POST|/todos/:id/complete|idempotency_key, expected_completion_no|201 new or 200 replay/duplicate; todo, completion, created|
|POST|/todos/:id/reopen|completion_id|todo, completion, changed|
|GET|/executions|todo_id required|execution array|
|POST|/executions|todo_id + execution fields|201 execution|
|GET|/executions/:id|—|execution|
|PATCH|/executions/:id|execution fields|updated execution|
|PATCH|/executions/:id/reassign|todo_id + execution fields|updated execution with reassigned ID|
|GET|/reviews|plan_id required|review or null|
|GET|/reviews/:id|—|review|
|PUT|/reviews|plan_id, improvement|one review per plan, insert or update|

## Editable fields
- Plan: title (1–60), start_date, end_date (YYYY-MM-DD, end >= start), priority (1–3), success_criteria (1–160), estimated_minutes (integer 0–10000000). On creation optional source_review_id is a prior REV ID; server copies its improvement to carried_improvement. The copied value is immutable when that review is edited later. No client-supplied ID.
- Todo: title (1–80), due_date (YYYY-MM-DD or null), priority (1–3), tag (0–20, default empty), estimated_minutes (integer 0–10000000). Larger priority = higher.
- Execution: started_at and ended_at (Seoul local minute YYYY-MM-DDTHH:mm or canonical UTC YYYY-MM-DDTHH:mm:00.000Z); blocked_reason (0–120); actual_minutes computed by server. If supplied, must equal computed positive minutes.
- Review: improvement (1–80).
- Unknown fields are ignored; clients should send documented fields only.

## Task search and deterministic ordering
q: case-insensitive substring in title/tag. status: all/open/done/overdue/blocked. priority: all/1/2/3. tag: exact tag. sort: due (default, ascending, null last), priority (descending), created (newest first), estimated (descending). Ties by todo_no ascending. Blocked means at least one execution with a nonblank reason. Search/filters run on the server.

## Completion workflow
Read current todo.status and todo.last_completion_no. Only show complete action for open tasks. On click generate a UUID once per logical action; retain it across network retries. Send {"idempotency_key":"<uuid>","expected_completion_no":0} for a task whose current last_completion_no is 0. Same key returns original completion, including canceled history. Concurrent different keys for the same expected open generation return the one active completion. Old generation requests after cancellation fail 409 or replay existing canceled record without reopening it. For completed tasks use the active completion ID from response/state to POST reopen; canceled record remains in history. Never create a new key just because a request timed out. On 409 fetch state before offering another action, and render the returned current todo status, not just whether the historical completion exists.

## State and summary
State/export keys: schema_version, exported_at, plans, plan_versions, todos, executions, completions, reviews. State includes soft-deleted tasks and canceled completions for history; UI should exclude deleted tasks from active views and only use uncanceled completions for current status. The export does not include internal ID sequence metadata.

Summary for a plan: plan, today (Seoul), review, counts {planned,completed,overdue,blocked}, minutes {estimated,actual,difference}, evidence {planned,completed,overdue,blocked,estimated,actual,difference,blocked_executions}. Counts/estimates use nondeleted tasks. Actual minutes sum all executions of those tasks. Difference actual minus estimated. Overdue requires status open and due_date < today. Blocked counts distinct tasks with at least one nonblank reason, may overlap other categories. Evidence values are arrays of rows, except difference is {todos,executions}. Use their IDs to navigate to exact source records. Summary is recalculated from the database, not an additional stored aggregate. Its period is the selected plan's period; all nondeleted tasks belonging to that plan count.

## Status codes
200 success, 201 new, 204 preflight, 400 invalid input, 403 browser origin not allowed, 404 record/route not found, 409 completion conflict, 413 body too large, 415 wrong content type, 500 server/db error, 503 schema incomplete. No DB passwords or API keys in responses. CORS is not authentication.

## Execution reassignment
PATCH /executions/:id/reassign moves one existing execution to an active task within the same plan. The server assigns the destination task’s next execution number and ID, retaining created_at; the source counter never decreases and former IDs are not reused. Gaps in execution numbers are expected. No duplicate row or completion changes. The previous ID is retired, not an audit record. The ordinary PATCH remains available for time/reason-only edits. No migration is required.
