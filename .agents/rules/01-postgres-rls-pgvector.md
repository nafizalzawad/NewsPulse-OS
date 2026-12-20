---
trigger: model_decision
description: >-
  Enforce Postgres, Supabase, RLS, pgvector, and migration safety rules when
  modifying SQL migrations, Supabase Edge Functions, or packages/db-schema/.
---

# Scoped Rule: Postgres, RLS & pgvector (`packages/db-schema/`)

Applies to SQL migrations, Supabase Edge Functions, RPCs, views, indexes, and all code inside `packages/db-schema/`.

## Mandatory Rules

1. **Expand-and-Contract Migrations (Zero-Downtime):**
   - Never drop, rename, or tighten the type/nullability of an active column in a single migration while running workers or dashboard builds may still read/write it.
   - Sequence breaking schema changes across 3 phases: (a) **Expand** (add nullable column/table + dual-write), (b) **Backfill & Verify** (batched idempotent script), (c) **Contract** (switch reads, then drop legacy column in a later migration).
   - Every migration file must be deterministic, versioned, and paired with rollback notes.

2. **Non-Blocking Index Creation (`CONCURRENTLY`):**
   - On live or populated tables, ALWAYS create/drop indexes with `CREATE INDEX CONCURRENTLY` / `DROP INDEX CONCURRENTLY` outside an explicit `BEGIN`/`COMMIT` transaction block so writes are not locked.
   - For `pgvector` HNSW/IVFFlat indexes, verify distance operator alignment (`vector_cosine_ops` / `vector_l2_ops`) and document `m` / `ef_construction` parameters.

3. **Mandatory Row Level Security (`org_id` Multi-Tenancy):**
   - Every new table in an exposed schema MUST include:
     - `org_id UUID NOT NULL` (unless explicitly documented as a global read-only reference catalog)
     - `ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;`
     - Explicit least-privilege `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies checking tenant membership (`org_id`) and role claims.
   - Never use `USING (true)` on tenant-owned or mutable tables.
   - Never expose `SUPABASE_SERVICE_ROLE_KEY` to browser code or client-reachable Edge Function responses.
   - Ledger tables (e.g., `ad_delivery_ledger`) MUST omit/deny `UPDATE` and `DELETE` policies (append-only immutable).

4. **`Asia/Dhaka` (`TIMESTAMPTZ`) Time Handling:**
   - Store all timestamps strictly as `TIMESTAMPTZ` (UTC instant) — never `TIMESTAMP WITHOUT TIME ZONE`.
   - Convert to `Asia/Dhaka` (BST, UTC+6) explicitly in SQL (`AT TIME ZONE 'Asia/Dhaka'`) or application helpers whenever computing daily pacing caps, publication windows, or reporting rollups.

5. **Query Safety & Performance:**
   - Always index foreign keys (`org_id`, `campaign_id`, `draft_id`, `post_id`) and hot filter columns.
   - Use parameterized queries only — zero string-interpolated SQL.
   - Never run `supabase db reset --linked` or `DROP DATABASE` against shared or production databases.
