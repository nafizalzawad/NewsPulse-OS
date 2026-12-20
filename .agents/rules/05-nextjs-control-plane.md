---
trigger: model_decision
description: >-
  Enforce RSC-by-default architecture, waterfall elimination, tabular-nums,
  keyboard-first newsroom shortcuts, and WCAG AA accessibility when modifying
  apps/web-dashboard/.
---

# Scoped Rule: Next.js Control Plane (`apps/web-dashboard/`)

Applies to all routes, layouts, Server/Client Components, Server Actions, data fetching, styling, and interactive workflows inside `apps/web-dashboard/`.

## Mandatory Rules

1. **React Server Components (RSC) by Default:**
   - Default every route, layout, and presentational shell to Server Components.
   - Add `"use client"` ONLY on small leaf components that require browser state, event handlers, or keyboard listeners.
   - Never import `SUPABASE_SERVICE_ROLE_KEY`, database admin clients, or worker secrets into Client Components or serialized props.

2. **Zero Client/Server Fetch Waterfalls:**
   - Kick off independent server queries concurrently via `Promise.all` / `Promise.allSettled` (or streamed `<Suspense>` boundaries) instead of sequential `await` chains.
   - Never cascade `useEffect(() => fetch(...))` chains on the client for initial page data. Prefer server-loaded data, parallel route data, and targeted revalidation (`revalidatePath` / `revalidateTag`).

3. **Numeric Precision (`tabular-nums`):**
   - Apply `font-variant-numeric: tabular-nums` (`tabular-nums`) to **every** analytics KPI, spend counter, cap progress readout, Share-of-Voice percentage, timestamp column, table metric, and pacing chart label so columns align cleanly during live updates.
   - Format all editorial/cap timestamps explicitly in `Asia/Dhaka` (BST) with timezone label when ambiguity is possible.

4. **Keyboard-First Newsroom Shortcuts:**
   - High-frequency operator workflows (queue triage, approve/hold/reject draft, jump next/prev story, toggle safety view, open preview, command palette) MUST expose single-key or modifier shortcuts with visible hint badges.
   - Automatically suspend single-key shortcuts while focus is inside `<input>`, `<textarea>`, `<select>`, or `contenteditable` fields, and provide an in-app shortcut legend (`?`).

5. **WCAG AA Accessibility Floor:**
   - Enforce `>= 4.5:1` contrast for normal text (`>= 3:1` for large text/UI borders), semantic HTML landmarks, explicit labels on all inputs and icon-only buttons, visible `:focus-visible` rings, `aria-live` status announcements for async queue/publish mutations, and full keyboard navigability across modals, drawers, and tables.
