\# Project Memory — Laralis Suite / Dental App

\## Monorepo layout

\- The migration from a single app under `web/` is finished and lives in `main`. `web/` no longer exists.
\- The dental product lives in `apps/dental/`. Paths in this file such as `app/`, `lib/`, `components/`, `hooks/`, `contexts/`, `messages/` and `convex/` are relative to `apps/dental/`. Paths starting with `docs/`, `tasks/`, `supabase/` or `scripts/` are relative to the repo root.
\- Older docs still say `web/...`. Read it as `apps/dental/...`.
\- Future apps are expected under `apps/home`, `apps/business`, and `apps/hub`, but do not create or wire them without approval.
\- Shared packages will live under `packages/` (empty today). Extract shared code only after a real reuse boundary is clear.
\- When running app commands from the repo root, use the workspace scripts: `npm run dev:dental`, `npm run build:dental`, `npm run typecheck:dental`, `npm run test:dental`, `npm run i18n:check:dental`.

Reference spreadsheet lives under docs/reference/Consultorio-PoDent.xlsx.
 The spreadsheet is reference for calculations, not a runtime dependency.

Iconography system documented at `docs/ICONOGRAPHY.md` - Always use these icons consistently.

See `tasks/README.md`, `tasks/active.md`, `tasks/backlog.md` for planning.

If present, link to devlog index: `docs/devlog/INDEX.md`

**Competitive Analysis**: See `docs/competencia/README.md` for competitor analysis, pricing strategy, and feature roadmap.

**CRITICAL**: Before touching any of these areas, read `docs/AI-KNOWLEDGE-GAPS.md` for non-obvious system knowledge (multi-tenancy, fixed costs calculation, margin vs markup, etc.). It predates Convex: its business rules apply, but its SQL, RPC and RLS parts describe the old Supabase backend.



\## Language and i18n (CRITICAL - ZERO TOLERANCE)

\- Reply to the human in Spanish. Code, identifiers and comments in English.

\- **ALL visible UI strings MUST use next-intl**. ZERO hardcoded text allowed.

\- **BEFORE adding ANY text**: Check if translation key exists first, then add to BOTH `messages/en.json` AND `messages/es.json`.

\- **FORBIDDEN patterns** (will fail PR):
  - Hardcoded strings: `"Save"`, `"Cancel"`, `"Usuario"`, etc.
  - Hardcoded placeholders: `"mm/dd/yyyy"`, `"Enter text..."`, etc.
  - Fallback text without t(): `user?.name || "Usuario"` ❌
  - Required asterisks in keys: `t('field.name*')` ❌
  
\- **REQUIRED patterns**:
  - All text via t(): `t('common.save')` ✅
  - Fallbacks with t(): `user?.name || t('common.defaultUser')` ✅
  - Separate asterisks: `{t('field.name')}{required && <span>*</span>}` ✅
  - Date inputs: Use HTML5 type="date", no placeholder needed ✅

\- Use next-intl number and currency formatting for the active locale.

\- **Verification checklist**:
  1. Search for quotes in JSX: Any `"text"` or `'text'` should be t('key')
  2. Search for Spanish text: "Usuario", "Guardar", "Cancelar", etc.
  3. Search for English text: "Save", "Cancel", "Loading", etc.
  4. Check all placeholders use t()
  5. Verify both en.json and es.json have ALL keys



\## Stack boundaries

\- Next.js 14 App Router + TypeScript. Tailwind + shadcn/ui.

\- Data backend is Convex (`convex/` functions, `lib/convex/server.ts` helpers). Supabase is legacy: do not build anything new on it. No Prisma/Drizzle for now.

\- Forms with React Hook Form + Zod. Tests with Vitest.

\- Do not add new deps without explicit approval in the PR.



\## Data backend: Convex (CRITICAL)

\- **Production reads and writes go to Convex.** The production Supabase project has not resolved in DNS since at least 2026-07-31. Whether it is paused or deleted is tracked in TASK-20260731-supabase-project-status.

\- **Backend flags** live in `lib/data-backend.ts`: `DATA_READ_BACKEND` and `DATA_WRITE_MODE`, with optional per-domain overrides (`DATA_WRITE_MODE_EXPENSES`). The code still defaults to `supabase` when they are missing, so every environment must set them to `convex`. See `.env.example`.

\- **API routes** read through `shouldReturnConvexData(domain)` and write through `shouldUseConvexOnlyWritePath(domain)`, using `listConvexDocumentsByClinic`, `upsertConvexDocumentByLegacyId`, `patchConvexDocumentByLegacyId` and `deleteConvexDocumentByLegacyId`. Any `supabaseAdmin.from()` or `.rpc()` reached before those branches fails in production.

\- **Convex does not enforce the data model here** (`schemaValidation: false`): no column defaults, foreign keys, triggers or RLS. The route must validate with Zod, set defaults, check permissions and filter by `clinic_id`.

\- **New table**: add its name to `convex/mirroredTables.ts`. **New field**: write it from the route, no migration needed.

\- **Deploys**: the Vercel build only runs `next build`. Changes in `convex/` need their own Convex deploy.

\- **Auth**: `AUTH_BACKEND` is `convex`, `dual` or `supabase`. The Convex session is resolved first. With `AUTH_BACKEND=convex`, `createClient()` from `lib/supabase/server.ts` still resolves the user, but its `from()` and `rpc()` throw.



\## Cloud sessions (Claude Code on the web)

\- By default a cloud session has no secrets and no real data. When `CLAUDE_CODE_REMOTE=true`, run the app with `npm run dev:cloud`: local Convex on port 3210 with fake QA data, Next.js on port 3000. It writes its own `apps/dental/.env.local`.

\- Sign in as `qa-owner@laralis.test`, password in `DEFAULT_PASSWORD` of `apps/dental/scripts/qa-stage-seed.mjs`. `npm run dev:cloud -- --reseed` restores the data.

\- The session installs its own dependencies through the hook in `.claude/settings.json`. If `node_modules` is missing, run `bash scripts/cloud-setup.sh`.

\- To see the app, drive `/usr/bin/google-chrome` with `playwright-core`. Cypress needs the "Laralis completo" environment: `npx cypress install`, then `npm run dev:cloud -- --cypress`, which runs without real keys.

\- Use `gh api` for pull requests. `gh pr` and `gh issue` fail there.

\- The "Laralis completo" environment adds real keys as `LARALIS_REAL_*`. There, `npm run dev:cloud -- --real` works on a private copy of the production data. Never call a real service, a real patient or production Convex by any other path, and never print those values.

\- `npm run convex:prod` shows what a production Convex deploy would change. `npm run convex:prod -- --deploy` publishes, and only when Ismael asks for it in that conversation. Details in `docs/ENTORNO-NUBE.md`.



\## Money handling

\- Store money in integer cents only. Never floats.

\- Use helpers in `lib/money.ts`. Round only on explicit business rules.



\## Pricing Architecture (CRITICAL)

\- **NO TARIFFS TABLE**: The `tariffs` table is deprecated. DO NOT query or write to it.

\- **Services = Price Catalog**: The `services` table IS your price catalog with discount support built-in.

\- **Service pricing fields**:
  - `price_cents` (bigint) - Final price with discount already applied (single source of truth)
  - `discount_type` (varchar) - 'none', 'percentage', or 'fixed'
  - `discount_value` (numeric) - Discount amount (% or cents depending on type)
  - `discount_reason` (text) - Why discount was applied
  - `margin_pct` (numeric) - Target profit margin percentage
  - `variable_cost_cents` (bigint) - Material/supply costs
  - `fixed_cost_per_minute_cents` (bigint) - Time-based costs

\- **Price calculation flow**:
  1. Calculate base cost: `variable_cost + (fixed_cost_per_minute * est_minutes)`
  2. Apply margin: `base_cost * (1 + margin_pct/100)`
  3. Apply discount if configured: `price - discount_amount`
  4. Store final result in `price_cents` - this is what patients pay

\- **Historical pricing**: Treatments table stores snapshots. Query treatments, NOT tariffs, for price history.

\- **AI assistant queries**: When asked about prices, query `services.price_cents` directly. Never mention "tariffs".



\## Calc engine first

\- All business math in `lib/calc` as small pure functions with unit tests.

\- Write/update tests before touching UI. Do not duplicate formulas in components.



\## Pricing and snapshots

\- **IMPORTANT**: Services now store prices directly with built-in discount support. No separate tariffs table or versioning system.

\- **Services table**: Contains `price_cents` (final price with discount), `discount_type`, `discount_value`, `margin_pct`, and cost fields.

\- **Treatments**: Store immutable snapshots at time of treatment: fixedPerMinuteCents, minutes, variableCostCents, marginPct, price_cents.

\- **Historical pricing**: Treatments preserve point-in-time pricing. Service price changes do NOT affect past treatments.

\- **No price versioning**: Services have single current price. If you need historical price analysis, query treatments table.



\## Database modeling (lean)

\- **Active tables**: settings\_time, assets, fixed\_costs, supplies, services, service\_supplies, patients, treatments, expenses. Full list in `convex/mirroredTables.ts`.

\- **Deprecated**: `tariffs` table exists for legacy data only. DO NOT USE in new code. Use `services` table for pricing.

\- **Services pricing**: Services table now includes: `price_cents`, `discount_type`, `discount_value`, `discount_reason`, `margin_pct`, cost fields.

\- Keep relations as simple ids. Required fields and references are checked in the route, because Convex does not enforce them.

\- Treatments store immutable snapshots: `fixed_cost_per_minute_cents`, `variable_cost_cents`, `margin_pct`, `price_cents`.



\## Database Schema Documentation (CRITICAL)

\- **Current schema:** Always reference `docs/database/SCHEMA-CURRENT.md` before making ANY database changes.

\- **Schema versioning:** Schema is versioned in `docs/database/schemas/SCHEMA-vX-YYYY-MM-DD.md`

\- **When making schema changes:**
  1. Check current schema first (`docs/database/SCHEMA-CURRENT.md`)
  2. Make the change in Convex (see "Data backend"). `supabase/migrations/` is history: a new SQL file there does not change production
  3. Create new schema version file: `docs/database/schemas/SCHEMA-v{N+1}-{TODAY}.md`
  4. Update `docs/database/SCHEMA-CURRENT.md` to reference new version
  5. Add entry to `docs/database/SCHEMA-CHANGELOG.md` documenting changes
  6. Notify user that schema documentation has been updated

\- **Auto-update behavior:** When you detect schema changes (new tables, new or changed fields), IMMEDIATELY:
  - Create new versioned schema file
  - Update SCHEMA-CURRENT.md
  - Update SCHEMA-CHANGELOG.md
  - Tell user: "📊 Schema documentation updated to v{X} - {description of changes}"

\- **Schema check triggers:**
  - Changing `convex/schema.ts`, `convex/mirroredTables.ts` or the fields a route writes
  - Discussing table structure or relationships
  - Adding/removing fields or tables
  - Changing references between tables

\- **Always read schema before:**
  - Writing permission or clinic isolation checks
  - Creating new API endpoints that query database
  - Discussing data models or relationships
  - Debugging database-related issues



\## Server vs Client

\- Default to Server Components. Mark Client only for interactive forms/tables.

\- No business logic in components. Use server components or route handlers.



\## UI design system (Apple-like)

\- Clean, airy, soft shadows, radius 16, generous spacing. Max width 1280.

\- Use local wrappers: PageHeader, Card, DataTable, FormField, EmptyState, Skeleton.

\- **REUSE EXISTING COMPONENTS**: 
  - **UI Components** (`components/ui/`): PageHeader, DataTable, FormModal, Card, Button, Badge, Skeleton, EmptyState, ConfirmDialog, ActionDropdown, SummaryCards, CrudPageLayout
  - **Form Components** (`components/ui/form-field.tsx`): FormSection, FormGrid, InputField, SelectField, TextareaField
  - **Layout Components** (`components/layouts/`): AppLayout, ContentLayout
  - **Hooks** (`hooks/`): useApi, useCrudOperations, useCurrentClinic. `useWorkspace` lives in `contexts/workspace-context.tsx`
  - **NEVER create new components** if existing ones can be composed/extended
  - **Search first**, create only if absolutely necessary

\- Accessibility AA, visible focus, 44px targets, labels and aria for errors.



\## Error handling \& logging

\- Validate with Zod. Friendly messages. No env values leaked.

\- Dev: log to console. Prod: quiet for now. Prefer typed results over throws.



\## Performance budgets

\- Keep client bundle ≤ ~170KB gz. Lazy-load heavy tables. Suspense + Skeletons.

\- Use `next/image`. No heavy work on main thread.



\## Security

\- Read Convex and Supabase keys from env only. Commit `.env.example` but never real keys.

\- Do not expose service-role keys or the `CONVEX_AUTH_*` secrets on client. Sanitize CSV/exports.



\## Coding Standards (MANDATORY)

See `docs/CODING-STANDARDS.md` for complete rules. Key points:
\- **MAX 400 lines per file** (ideal <300). Split if exceeded.
\- **MAX 100 lines for CSS files**. Use modular imports for larger styles.
\- **NO direct fetch()** in domain hooks. Use useApi/useCrudOperations.
\- **Money in integer cents ONLY**. Never floats.
\- **All UI strings via useTranslations()**. No hardcoded text.
\- **Business logic in lib/calc/** with tests, never in components.
\- **Extract forms >200 lines** to separate components.
\- **useMemo for expensive calcs**, useCallback for prop functions.
\- **Type safety strict**: No `any` without justification.
\- **COMPONENTIZATION RULE**: All UI elements must be componentized. Never hardcode in layouts. If something needs editing, edit its component or create a new component. Everything must be modular and reusable.

\## Git \& PR discipline

\- Small PRs, one feature or file group. Conventional commits.

\- PR must list Acceptance Criteria and link TASK ids.

\- Touching `lib/calc` => update/add tests.
\- Files >400 lines must be split before merge.

\## Version bump (MANDATORY on every PR)

**REGLA**: cada PR que modifique código desplegado (UI, APIs, lógica visible al usuario) DEBE bumpear la versión. Esto permite verificar en producción, mirando el badge de versión en la esquina inferior izquierda del sidebar, si un deploy realmente incluyó los cambios (la caché del navegador o del CDN a veces hace dudar).

\### Qué bumpear en cada PR
1. `apps/dental/package.json` → campo `version` (semver):
   - **patch** (`0.3.0` → `0.3.1`): bug fixes y tweaks de UI.
   - **minor** (`0.3.1` → `0.4.0`): features nuevas que no rompen nada.
   - **major** (`0.x.y` → `1.0.0`): breaking changes visibles al usuario.
2. `apps/dental/components/ui/VersionBadge.tsx` → arrays `releases` y `releaseVersions` (agregar la nueva versión al principio, formato `v0_3_1` y `0.3.1` respectivamente).
3. `apps/dental/messages/version.es.json` y `apps/dental/messages/version.en.json` → nuevo bloque bajo `releases` con `date`, `title` y al menos uno de `added` / `improved` / `fixed` / `removed` / `security` / `ui` / `performance` / `documentation`.

\### Cómo se verifica el deploy
Después del merge, abrir la app en producción, hacer hard refresh (Ctrl+Shift+R) y mirar el badge `vX.Y.Z` en la esquina inferior izquierda. Si el número no coincide con el que acabas de bumpear, la caché del navegador o del CDN todavía sirve el build viejo (esperar / invalidar, no perder tiempo dudando del código).

\### No bumpear en:
- Cambios solo en docs (`docs/`, `README.md`, `CLAUDE.md`).
- Cambios solo en tests que no afectan producción.
- Refactors puramente internos sin cambio observable para el usuario.



\## Testing \& TDD

\### Usuario de prueba
\- Email: ismaelguimarais@gmail.com
\- Password: test123456
\- Se guarda en `apps/dental/cypress.env.json`, que no viaja con el repo. Al 2026-11-23 este usuario no existía en el Convex de desarrollo

\### Prácticas TDD establecidas
\- Escribir tests ANTES de implementar features
\- Red-Green-Refactor: Fallar → Pasar → Mejorar
\- Ejecutar `npm run test:dental` antes de commits. Los fallos que ya trae `main` están en `docs/ENTORNO-NUBE.md`
\- Ejecutar `npm --workspace @laralis/dental run lint` y `npm run typecheck:dental` antes de PRs
\- Actualizar tests cuando se modifica código existente
\- Tests E2E para flujos críticos

\### Notas importantes
\- Registro y eliminación de cuenta no se pueden probar automáticamente (requieren email)
\- Usuario debe completar onboarding (workspace + clínica) después del registro
\- Multi-tenancy debe verificarse en cada módulo nuevo



\## Prompting discipline for the agent

\- Always specify target files and exact diff scope.

\- List Acceptance Criteria and forbidden files. Decline large refactors unless a task breakdown exists.

\- Prefer 5–15 min tasks.



\## Acceptance Criteria (template)

1\) `npm run dev` builds clean  

2\) `npm run test:dental` with no new failures  

3\) New strings through next-intl en/es  

4\) Money only in cents  

5\) No new deps  

6\) Visuals follow tokens  

7\) No changes outside stated files



\## File structure guardrails

\- Business math in `lib/calc`, money in `lib/money.ts`, Convex access in `lib/convex/server.ts`, backend flags in `lib/data-backend.ts`. The Supabase clients are legacy.

\- UI wrappers in `components/ui`, pages under `app/`. No new top-level folders without approval.



\## Tasks governance (Taskmaster-like)

\- Use top-level `tasks/` folder maintained on every PR.

\- Core files: `tasks/README.md`, `tasks/backlog.md`, `tasks/active.md`, `tasks/done.md`,

&nbsp; `tasks/template.md`, optional one-file-per-large-task `tasks/YYYY-MM-DD-<slug>.md`.

\- Each task has YAML front matter and a checklist:

id: TASK-{{YYYYMMDD}}-<slug>

title: Short imperative title

status: backlog|active|blocked|done

priority: P1|P2|P3

estimate: XS|S|M|L

area: calc|ui|data|infra|docs|i18n|testing

parent: null

links: \[]

&nbsp;acceptance criterion 1



&nbsp;acceptance criterion 2

\- Never open or merge a PR without updating `tasks/`. Split tasks >1 day into subtasks.

\- Weekly rollup file `tasks/week-{{YYYY}}-W{{WW}}.md` with Done, Active, Blocked, Next.



\## Devlog step-by-step (tutorial style)

For \*\*every PR or bugfix\*\*, create `docs/devlog/YYYY-MM-DD-<slug>.md` as if mentoring a junior:

\- Context, Problem, Root cause, What changed, Files touched, Before vs After, How to test,

Risks and rollback, Follow ups with TASK ids.

\- Link PR number and TASK ids at the top. Show new i18n keys and relevant unit tests.



\## Commands \& tips

\- Use `/init` to bootstrap memory, and `/memory` to open/edit memory files.

\- Prefix a line with `#` to quickly add a memory entry and pick the target file.

\- Claude discovers `CLAUDE.md` upward from CWD and in subtrees when reading files.

\- Never open or merge a PR without updating `tasks/`. Split tasks >1 day into subtasks.

\- Weekly rollup file `tasks/week-{{YYYY}}-W{{WW}}.md` with Done, Active, Blocked, Next.



\## Devlog step-by-step (tutorial style)

For \*\*every PR or bugfix\*\*, create `docs/devlog/YYYY-MM-DD-<slug>.md` as if mentoring a junior:

\- Context, Problem, Root cause, What changed, Files touched, Before vs After, How to test,

Risks and rollback, Follow ups with TASK ids.

\- Link PR number and TASK ids at the top. Show new i18n keys and relevant unit tests.



\## Commands \& tips

\- Use `/init` to bootstrap memory, and `/memory` to open/edit memory files.

\- Prefix a line with `#` to quickly add a memory entry and pick the target file.

\- Claude discovers `CLAUDE.md` upward from CWD and in subtrees when reading files.



\# User Memory — Isma



\## Interaction style

\- Talk to me in Spanish. Keep code and identifiers in English.

\- Prefer concise answers with clear bullets, then deeper detail on demand.

\- Break big tasks into small steps of 5–15 minutes with clear acceptance criteria.



\## Coding preferences

\- Apple-like clean UI. Generous spacing, soft shadows, radius 16.

\- Money in integer cents. MXN by default. Use Intl.NumberFormat for locale.

\- Tests first for business math. Avoid heavy dependencies.



\## Workflow

\- Always check `tasks/\*` before coding. Update `active.md` and create subtasks.

\- After a change, write a devlog entry under `docs/devlog/` with step-by-step reasoning.

\- When ambiguous, ask one clarifying question, then propose a minimal plan.

\- No modifiques el archivo .env.local

\- **IMPORTANTE**: Cuando el puerto 3000 está en uso, NO iniciar servidor en otro puerto. El usuario ya está usando el puerto 3000, simplemente hacer los cambios necesarios sin intentar levantar otro servidor.

\## Convex

\- If you need me to do anything in Convex, just tell me what to do, guide me, create the command, function or whatever needs to be done, and tell me which reference to use to know which one it is so I can copy and paste it, run it and give you the errors if they appear.













- siempre revisa si debo correr o desplegar algo en Convex y de ser así referencia el archivo para darle click e ir a él
