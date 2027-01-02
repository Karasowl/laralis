# Active Tasks

## En Progreso

- [x] TASK-20270101-service-families - Archivar y reactivar servicios sin alterar el historial. Consultar cobros, costos y ganancias por servicio y familia en el panel. Ver [devlog](../docs/devlog/2027-01-01-service-families.md).

- [ ] TASK-20261231-profit-goal - Meta de ganancia y aclaración de los cobros en el panel
  - [x] Calcular los cobros a partir de la ganancia deseada y los costos de la clínica.
  - [x] Guardar una sola meta por clínica y conservar la configuración anterior al editar el horario.
  - [x] Explicar el 100%, los costos externos ya descontados y las citas abiertas.
  - [ ] Integrar la versión 0.13.0. Ver [devlog](../docs/devlog/2026-12-31-profit-goal.md).

- [ ] TASK-20261225-outside-work - Restar siempre lo que se paga a laboratorios y especialistas, y preguntar por ese pago
  - **Priority**: P1 | **Estimate**: M | **Area**: calc/data/ui
  - **Status**: construido en `feat/outside-paid` (0.12.0). Falta probarlo con una copia de datos reales, la revisión de lo que guarda y que Ismael decida publicarlo. No necesita publicar Convex.
  - Ver: `docs/devlog/2026-12-25-outside-paid.md`

- [x] TASK-20261225-app-is-clear - Que toda la app se entienda ✅ COMPLETADO 2026-12-25
  - **Priority**: P1 | **Estimate**: L | **Area**: ui/calc/i18n
  - **Status**: publicado en la 0.11.0.
  - Ver: `docs/devlog/2026-12-25-app-is-clear.md`

- [x] TASK-20261225-clear-panel - Que el panel conteste cuánto se ganó y si la publicidad sirvió ✅ COMPLETADO 2026-12-25
  - **Priority**: P1 | **Estimate**: M | **Area**: calc/ui/data
  - **Status**: publicado en la 0.10.0.
  - Ver: `docs/devlog/2026-12-25-clear-panel.md`

- [x] TASK-20261225-old-backups - Borrar cada noche los respaldos de más de 30 días ✅ COMPLETADO 2026-12-25
  - **Priority**: P2 | **Estimate**: XS | **Area**: data
  - **Status**: Ismael aceptó borrar los que se habían juntado y dejar activado el borrado. Sale en la 0.9.1. Primero se guardan los respaldos del día de todas las clínicas, y una clínica sin el suyo conserva los viejos.
  - **0.9.3**: borra también los archivos de respaldo de más de 30 días que perdieron su fila. Eran 35. Aceptado por Ismael.
  - Ver: `docs/devlog/2026-12-25-old-backups.md`

- [x] TASK-20261223-convex-only-gaps - Arreglar los avisos que seguían dependiendo de Supabase ✅ COMPLETADO 2026-12-25
  - **Priority**: P1 | **Estimate**: M | **Area**: data
  - **Status**: listo en la 0.9.2, falta publicarla. El recordatorio sale una vez, a la hora de la clínica y se mueve con la cita. Pasan las cinco de Cypress que faltaban. Queda por decidir si se encienden las confirmaciones al crear una cita.
  - Ver: `docs/devlog/2026-12-25-patient-notices.md`

- [ ] TASK-20261223-debug-general - Depurar toda la app: cálculos, conceptos, pantallas, teléfono y rapidez
  - **Priority**: P1 | **Estimate**: L | **Area**: calc/ui/data
  - **Status**: ocho zonas revisadas en la nube y juntadas en `debug/union-2026-12-23` (0.9.0). Los usos reales con todo junto están hechos y corregidos, y las decisiones de Ismael están construidas. La corrida final está hecha: Vitest completo pasa y de Cypress pasan 38 de 43, los otros 5 esperan los avisos (TASK-20261223-convex-only-gaps). Convex se publicó en producción el 2026-12-25 a las 02:25 UTC y la app sale con la unión a `main`. Los avisos se arreglaron en la 0.9.2 (TASK-20261223-convex-only-gaps).
  - Ver: `docs/devlog/2026-12-24-debug-union.md`, `docs/devlog/2026-12-24-debug-uso-clinica.md`, `docs/devlog/2026-12-24-cypress-union.md`

- [ ] TASK-20261224-debug-decisions - Decidir los casos con dos respuestas razonables que dejó la depuración
  - **Priority**: P1 | **Estimate**: M | **Area**: calc/ui
  - **Status**: contestadas por Ismael el 2026-12-24 y construidas en `debug/union-2026-12-23` (cobros, reservas, costos, panel y cuenta). Sale con la 0.9.0. Las existencias (10) quedaron fuera a propósito.
  - Ver: `tasks/2026-12-24-debug-decisions.md`

- [x] TASK-20261223-cloud-environment - Poder desarrollar Laralis en la nube de Claude Code ✅ COMPLETADO 2026-12-23
  - **Priority**: P1 | **Estimate**: M | **Area**: infra
  - **Status**: funciona con el entorno que viene de fábrica, sin crear nada a mano. El entorno "Laralis completo" (datos y servicios reales, Cypress) existe en C1 y C3 y está probado en los dos: copia de los datos reales, Lara, Cypress y `convex:prod` sin publicar. El correo y WhatsApp llegan a Resend y Twilio, que los rechazan por el estado de sus cuentas (TASK-20261223-sender-accounts). Integrado en `main` el 2026-12-23.
  - Ver: `docs/ENTORNO-NUBE.md`, `docs/devlog/2026-12-23-cloud-environment.md`

- [ ] TASK-20261123-patient-acquisition - Guardar los cuatro orígenes del paciente
  - **Priority**: P1 | **Estimate**: S | **Area**: data/ui/ai
  - **Status**: código listo y probado en `fix/patient-acquisition` (0.8.1). Falta desplegar y probar en la app.
  - Ver: `docs/devlog/2026-11-23-fix-patient-acquisition.md`

- [ ] TASK-20261122-lara-data-tools - Darle a Lara acceso de solo lectura a todos los registros
  - **Priority**: P1 | **Estimate**: M | **Area**: ai
  - **Status**: desplegado en 0.8.0 (86c09dc). Incluye TASK-20261122-lara-query-history y TASK-20261122-export-fixes. Lara verificada en producción el 2026-11-23. Falta probar las dos exportaciones con datos reales.
  - Ver: `docs/devlog/2026-11-22-lara-data-tools-and-exports.md`

- [x] TASK-20261122-lara-openrouter-model - Lara fallaba en cada consulta: Moonshot retiró kimi-k2-thinking ✅ COMPLETADO 2026-11-22
  - **Priority**: P0 | **Estimate**: S | **Area**: infra/ai
  - **Status**: código listo en `fix/lara-openrouter-model`. Nuevo proveedor `openrouter` con `anthropic/claude-fable-5.2` (BYOK, coste 0 en OpenRouter) en razonamiento alto. Probado contra la API real: consulta en 3 s y acción `update_service_price` correcta.
  - **Desplegado**: v0.7.4 (commit 7b990d1) en producción con `AI_LLM_PROVIDER=openrouter` y `OPENROUTER_API_KEY`. Verificado en vivo: Lara respondió en producción y el deploy no registró errores.
  - Ver: `docs/devlog/2026-11-22-fix-lara-retired-kimi-model.md`

- [x] TASK-20260731-middleware-supabase-timeout - Quitar del camino crítico la espera sin límite a Supabase ✅ COMPLETADO 2026-07-31
  - **Priority**: P0 | **Estimate**: S | **Area**: infra/seguridad
  - **Status**: ✅ Producción devolvía `504 MIDDLEWARE_INVOCATION_TIMEOUT` en cada carga a los usuarios con sesión. El proyecto de Supabase dejó de resolver en DNS (NXDOMAIN) y `middleware.ts`, con `AUTH_BACKEND=dual`, esperaba a `getUser()` hasta pasar los 25 s de límite de Vercel.
  - La sesión de Convex se resuelve primero (HMAC local, sin red) y corta el paso por Supabase. Techo de 2.5 s en toda llamada a Supabase. `getAccessibleWorkspacesOrUnknown` distingue "sin workspace" de "no se pudo averiguar" para no expulsar a onboarding a un usuario válido.
  - **Verificado**: reproducido con un backend que acepta y nunca responde. De más de 120 s (curl abortó) a 307 en 2.5 s con sesión de Supabase, y 200 en 25 ms con sesión de Convex. Typecheck limpio en el archivo.
  - Ver: `docs/devlog/2026-07-31-fix-middleware-timeout-dead-supabase.md`

- [ ] TASK-20260731-supabase-project-status - Confirmar si el proyecto de Supabase está pausado o eliminado
  - **Priority**: P0 | **Estimate**: XS | **Area**: infra
  - **Bloquea**: decidir entre restaurarlo o cerrar el cutover de autenticación a Convex. Si está eliminado, lo único perdido es `auth.users`: datos, escrituras y storage llevan 54 días en Convex, y las credenciales están espejadas (`authBridge:credentialByEmail` devuelve `scrypt:v1` para la cuenta de la doctora).

- [ ] TASK-20260731-middleware-timeout-test - Test automatizado del caso "backend de auth no responde"
  - **Priority**: P1 | **Estimate**: S | **Area**: testing
  - Hoy el arreglo del 504 solo está verificado a mano contra un servidor TCP que no contesta. Debe cubrirlo un test que falle si alguien reintroduce una llamada sin techo en el middleware.

- [x] TASK-20260728-close-public-convex-queries - Cerrar las 9 queries publicas de Convex ✅ COMPLETADO 2026-07-28
  - **Priority**: P0 | **Estimate**: M | **Area**: infra/seguridad
  - **Status**: ✅ Desplegado y verificado en prod. `convex/migration.ts` exportaba 9 `query` sin secreto ni `ctx.auth`; con la URL del bundle cualquiera volcaba cualquiera de las 67 tablas espejo. Verificado en vivo antes del fix: 251 pacientes y 442 tratamientos sin credenciales.
  - Rollout expand-and-contract con `CONVEX_QUERY_SECRET_ENFORCED`, sin downtime y con reversión instantánea. `testHelpers.ts` con doble guarda.
  - Ver: `docs/devlog/2026-07-28-close-unauthenticated-access.md`

- [x] TASK-20260728-auth-ai-routes - Autenticar /api/ai/transcribe y /api/ai/synthesize ✅ COMPLETADO 2026-07-28
  - **Priority**: P0 | **Estimate**: S | **Area**: seguridad
  - **Status**: ✅ `withAnyPermission` con los permisos de Lara, límite de 25MB en el audio, `Cache-Control: private`. Nuevo `lib/ai/route-guards.ts` consolidando 3 copias de `laraPermissionForMode`.

- [x] TASK-20260728-booking-notification-deferral - El booking público ya no mensajea a contactos arbitrarios ✅ COMPLETADO 2026-07-28
  - **Priority**: P0 | **Estimate**: M | **Area**: seguridad/producto
  - **Status**: ✅ Despacho al solicitante desactivado por defecto; el aviso sale al confirmar. Cierra además un hueco previo: confirmar una reserva creaba la cita sin notificar a nadie, a diferencia de `POST /api/treatments`.

- [x] TASK-20260728-firewall-rate-limits - Rate limiting real en el Firewall de Vercel ✅ COMPLETADO 2026-07-28
  - **Priority**: P0 | **Estimate**: S | **Area**: infra/seguridad
  - **Status**: ✅ 4 reglas activas (config v2), verificadas contra prod: 10 de 14 POST a `/api/public/book` pasan, el resto 403. Eliminado el código muerto de Upstash (nunca estuvo activo) y sus 2 dependencias. `middleware.ts` 420 → 357 líneas.
  - Definición reproducible en `apps/dental/scripts/firewall/rules.sh`.

- [x] TASK-20260607-convex-only-CODE-COMPLETE - Cutover convex-only: TODO el código que toca datos ✅ COMPLETADO 2026-06-07
  - **Priority**: P0 | **Estimate**: XL | **Area**: infra/data
  - **Status**: ✅ Barrido final 0 gaps. Todas las rutas (lecturas 58 GET + escrituras de negocio) y TODOS los módulos compartidos (`ClinicSnapshotService`/Lara, `lib/ai/actions/*`, `lib/export/*`, `lib/snapshots/*`, `with-permission`, `auth-user-profiles`, `ai/service`, `calendar`, `push`, `sms`, `workspace-lifecycle`) son convex-only-capable, flag-gated, default Supabase.
  - **Verificado**: read 58/58 sin 5xx, write-lifecycle 9/9, write-features 4/4, snapshot 1/1, adversarial multi-agente. typecheck 193 (baseline), cero nuevos. Regresión verde tras los cambios en módulos compartidos.
  - **Fuera de alcance** (no son capa de datos): webhooks, google-calendar OAuth, MFA, account-delete, reset, settings/notifications/test, migration/convex-* (la herramienta de migración).
  - **Falta SOLO operación** (Fase F, manos del operador): backup → flips de flags en prod → import de blobs → decomisión del mirror → borrar Supabase. Ver `docs/IMPORTANT/PHASE-F-WRITE-CUTOVER-RUNBOOK.md`.
  - Ver: `docs/devlog/2026-06-07-convex-only-write-cutover.md`

- [x] TASK-20260607-convex-only-api-smoke-fixes - Smoke convex-only de los 58 GET: arreglar todo lo que aún apuntaba a Supabase ✅ COMPLETADO 2026-06-07
  - **Priority**: P1 | **Estimate**: M | **Area**: infra/data
  - **Status**: ✅ Smoke `convex-all-apis-smoke.cy.ts` pasa: 58/58 sin 5xx (51× 200, 7× 400 por params requeridos)
    - ✅ Auditoría multi-agente (ultracode) de los 58 GET; resuelta la contradicción del shim `createClient` → 10 hallazgos "auth_not_convex_aware" eran **falsos positivos**
    - ✅ 3 bugs reales (access-check `supabaseAdmin` inline antes de la rama Convex): `team/clinic-members`, `team/workspace-members`, `invitations` + helper compartido `userHasActiveWorkspaceMembershipFromConvex`
    - ✅ 2 falsos negativos cazados por el smoke real: `dashboard/supplies` (`createRouteHandlerClient` lanzaba) y `whatsapp-readiness` (`getWhatsAppConfig` leía `clinics`)
    - ✅ Verificación adversarial (4 agentes): parity `is_active === true` corregida; typecheck baseline (197), cero nuevos
  - Ver: `docs/devlog/2026-06-07-convex-only-api-smoke-fixes.md`

- [x] TASK-20260607-convex-write-lifecycle-core - Validar escrituras convex-only de las 10 entidades CRUD core ✅ COMPLETADO 2026-06-07
  - **Priority**: P1 | **Estimate**: M | **Area**: infra/data
  - **Status**: ✅ `convex-write-lifecycle.cy.ts` pasa 9/9 (crear→borrar end-to-end, footprint cero)
    - ✅ Auditoría (ultracode, 10 agentes): `brokenWritePaths: []` — las 10 entidades (patients, services, treatments, expenses, fixed_costs, supplies, assets, categories, patient_sources, settings_time) ya tienen ruta de escritura convex-only correcta (POST/PUT/DELETE escriben directo a Convex, sin Supabase)
    - ✅ Lifecycle ejecutado convex-only: fixed_costs/supplies/assets/categories/services/patients/expenses/treatments (FK real patient+service) crean y borran; patient_sources crea (POST-only); settings_time verificado estáticamente (su upsert mutaría config real)
    - ✅ El mirror NO salva escrituras (mirror post-write tras un write Supabase que falla primero) — solo la rama `shouldUseConvexOnlyWritePath` funciona convex-only
  - Ver: `docs/devlog/2026-06-07-convex-only-write-cutover.md`

- [x] TASK-20260607-convex-write-secondary-onboarding-team - Escrituras convex-only del cluster secundario (settings/features + onboarding/team/invitations) ✅ COMPLETADO 2026-06-07
  - **Priority**: P1 | **Estimate**: L | **Area**: infra/data
  - **Status**: ✅ 26 rutas de escritura con rama convex-only añadida; verificadas (smoke vivo + adversarial)
    - ✅ Auditoría (ultracode): 42/44 rutas secundarias rompían convex-only (el mirror no salva escrituras; falta rama `shouldUseConvexOnlyWritePath`)
    - ✅ Settings/features (12 rutas): clinics/[id], clinics/discount, settings/booking|notifications|preferences, marketing campaigns+platforms, prescriptions, medications → **feature smoke 4/4** (marketing/platforms, medications, campaigns, prescriptions crean+borran convex-only)
    - ✅ Onboarding/team/invitations (14 rutas): onboarding, workspaces (POST/PUT/DELETE + cascada), workspaces/[id]/clinics, workspaces/[id]/lifecycle, team/clinic-members(+[id]), team/workspace-members(+[id]), team/custom-roles/[id], invitations (POST/DELETE + resend/accept/reject) → multi-tabla replicado a Convex (workspace+clinic+membresías, seedClinicDefaultsInConvex, encoding de permission-maps)
    - ✅ **Verificación adversarial (5 agentes): 22/24 hallazgos PASS**; 2 bugs reales corregidos: workspace-create columnas default de Postgres (created_at/is_active), workspaces/[id] DELETE cascada de `marketing_campaign_status_history`
  - Ver: `docs/devlog/2026-06-07-convex-only-write-cutover.md`

- [x] TASK-20260607-convex-write-remaining - Escrituras convex-only restantes (booking/snapshots/actions/ai) ✅ COMPLETADO 2026-06-07
  - **Priority**: P1 | **Estimate**: L | **Area**: infra/data
  - **Status**: ✅ 15 rutas + 3 módulos compartidos portados; **todas las rutas de escritura de datos de negocio son convex-only**
    - ✅ `bookings/[id]`, `public/book`, los 5 `actions/*` (bypass de aiService.execute), los 5 `ai/*` (chat/sesiones/feedback)
    - ✅ Snapshots end-to-end: `exporter.ts` (lee tablas de Convex), `importer.ts` (restore clinic-scoped multi-tenant-safe), `storage.ts` (upload blob+manifest a Convex) → `convex-write-snapshots.cy.ts` 1/1 (create→delete real)
    - ✅ Verificación adversarial (5 agentes): 15/17 PASS; 2 "high" refutados (falsos positivos sobre `discoverClinicTables`, ya con rama Convex estática — el CREATE smoke lo prueba)
    - ✅ Smokes en vivo acumulados: read 58/58, write-lifecycle 9/9, write-features 4/4, snapshot 1/1. typecheck 193 (≤ baseline), cero nuevos. Todo flag-gated, default supabase.
  - **Fuera de alcance** (no son datos de negocio): webhooks, google-calendar OAuth, export/import, MFA, push, account-delete.
  - Ver: `docs/devlog/2026-06-07-convex-only-write-cutover.md`

- [~] TASK-20260606-convex-decommission-bcde-a - Decomisión Supabase→Convex (Fases B/C/D/E + scaffold A)
  - **Priority**: P1
  - **Estimate**: XL
  - **Area**: infra/data
  - **Status**: ✅ B/C/D/E implementadas y verificadas (adversarial multi-agente); A scaffolded
    - ✅ D: discovery estática sin `information_schema`
    - ✅ B: `process_recurring_expenses` + `check_booking_slot_availability` portados (13 tests)
    - ✅ E: seed de clínica + `is_paid` (trigger 73) + recordatorios (trigger 61) en write-path convex (6 tests)
    - ✅ C: lectura Convex de blobs de snapshot (Convex-first + fallback Supabase)
    - ✅ A1: scaffold `@convex-dev/auth` (inerte, no desplegado) + seed reset-on-cutover
    - ✅ A3 wiring client/server: provider + layout + use-auth (login/logout) + identidad server (build-verified, 3/3 adversarial clean)
    - ✅ Gap convex-only cerrado: `treatments/[id]` PUT re-deriva is_paid + cancela recordatorios
    - ✅ Verificación adversarial (ultracode): 2 bugs de paridad corregidos (B/C/D/E) + A3 clean
  - **Todo flag-gated, default Supabase. Typecheck baseline (189, cero nuevos). `build:dental` exit 0.**
  - **Follow-ups (operador / Fase F)**:
    - [ ] TASK-20260606-convex-auth-cutover - A2 llaves JWT + middleware/matcher + OTP register/reset/verify + páginas + A5 testing (ver `docs/IMPORTANT/CONVEX-AUTH-CUTOVER-RUNBOOK.md`)
    - [ ] TASK-20260606-storage-blob-import - correr `import-convex-storage.mjs` antes de `DATA_READ_BACKEND_STORAGE=convex`
    - [ ] TASK-20260606-phase-F-write-cutover - flips `DATA_WRITE_MODE=convex` por dominio + decomisión del mirror + borrado de Supabase

- [ ] TASK-20260205-refactor-cleanup-phase-1 - Baseline + guardrails + normalización inicial API
  - **Priority**: P1
  - **Estimate**: M
  - **Status**:
    - ✅ Baseline de métricas (`web/scripts/refactor-metrics.mjs`)
    - ✅ CI mínima y PR template
    - ✅ Toolkit API (`web/lib/api/*`) + adopción inicial en `services`, `patients` y módulo `expenses` (`route`, `[id]`, `stats`, `alerts`)
    - ✅ Estabilización de `useExpenses` para compatibilidad con consumidores actuales
    - ✅ Limpieza de temporales/duplicados críticos
    - ⏳ Pendiente: migración por olas de rutas restantes y división de archivos > 400 líneas

- [x] **TASK-20251209-dashboard-mega-refactor** - Dashboard Mega Refactor (P0 - CRÍTICO) ✅ COMPLETADO
  - **Priority**: P0 - Crítico
  - **Estimate**: XL (1+ semana)
  - **Areas**: ui, data, calc, i18n
  - **Status**: ✅ 23/23 issues resueltos (100%) 🎉
  - **Issues**: Ver `tasks/issues/README.md` para índice completo

  **✅ P0 Completados** (Todos):
    - ISSUE-001: ✅ useEquilibrium ya soporta fechas
    - ISSUE-004: ✅ Pacientes activos ya filtra por fechas
    - ISSUE-005: ✅ CAC=0 es correcto cuando no hay gastos marketing
    - ISSUE-006: ✅ CampaignROI ya espera clinicId
    - ISSUE-008: ✅ Lara usa work_days correctamente

  **✅ P1 Completados** (Todos):
    - ISSUE-002: ✅ useCACTrend ya soporta fechas
    - ISSUE-003: ✅ useAcquisitionTrends ya soporta fechas
    - ISSUE-007: ✅ Tooltips funcionan (TooltipProvider en componentes)
    - ISSUE-010: ✅ DateFilter ya tiene h-10 pr-10 para mobile
    - ISSUE-012: ✅ RecentActivity defaultCollapsed=true
    - ISSUE-013: ✅ CategoryBreakdown arreglado (Legend con truncate)
    - ISSUE-014: ✅ MetricTooltip implementado con traducciones
    - ISSUE-015: ✅ Meta mensual ya implementada en TimeSettingsForm
    - ISSUE-017: ✅ Expenses refactorizado (8 archivos, page=344 líneas)

  **✅ P2 Completados** (7/7):
    - ISSUE-009: ✅ No hay botón Actualizar innecesario
    - ISSUE-011: ✅ Header ya tiene clases responsive
    - ISSUE-016: ✅ Hooks usan useSwrCrud
    - ISSUE-018: ✅ ExpenseSmartFilters implementado
    - ISSUE-019: ✅ Vincular gastos (DB + UI completo)
    - ISSUE-020: ✅ Cron /api/cron/recurring-expenses
    - ISSUE-022: ✅ Usa "mil" en español, "K" en inglés

  **✅ P3 Completados** (2/2):
    - ISSUE-021: ✅ useClinicCurrency + migración (8 monedas)
    - ISSUE-023: ✅ Predicciones con regresión lineal

  **✅ Adopción de useClinicCurrency completada:**
    - MarketingMetrics.tsx, CACTrendChart.tsx, ChannelROIChart.tsx, CategoryBreakdown.tsx

  - Ver: `tasks/TASK-20251209-dashboard-mega-refactor.md`
  - Ver: `docs/design/2025-12-09-dashboard-analysis-summary.md`

- [x] TASK-20251127-google-calendar-integration - Integrar Google Calendar con tratamientos pendientes ✅ COMPLETADO
  - **Priority**: P2
  - **Estimate**: L (3-4 días)
  - **Status**: ✅ Todos los subtasks implementados
  - **Subtasks completados**:
    1. ✅ `treatment_time` en formulario de tratamientos
    2. ✅ Migración SQL `52_create_clinic_google_calendar.sql`, `53_add_google_event_id`
    3. ✅ OAuth2 flow (`/api/auth/google-calendar/*`)
    4. ✅ Sincronización App → Google Calendar (`lib/google-calendar.ts`)
    5. ✅ Vista de calendario (`/treatments/calendar` con Month/Week/Day views)
    6. ✅ Settings page para conectar calendario
  - Ver: `tasks/TASK-20251127-google-calendar-integration.md`

- [x] TASK-20251021-marketing-categories - Implementar sistema de categorías de marketing para CAC ✅ COMPLETADO
  - **Priority**: P1 - Crítico
  - **Estimate**: L (2-3 días)
  - **Status**: ✅ Todos los subtasks implementados
  - **Subtasks completados**:
    1. ✅ Migración SQL `41_auto_create_clinic_categories.sql` con trigger
    2. ✅ Motor de cálculos `lib/calc/marketing.ts` con tests (100% coverage)
    3. ✅ Endpoints `/api/analytics/marketing-metrics`, `cac-trend`, `channel-roi`
    4. ✅ Dashboard usa datos reales con `useMarketingMetrics`
    5. ✅ `ExpenseForm.tsx` con categorías dinámicas
    6. ✅ Hooks `use-marketing-metrics.ts`, `use-marketing-roi.ts`
  - Ver: `tasks/TASK-20251021-marketing-categories.md`

- [ ] TASK-20250817-pr-template-upgrade - Alinear `docs/memories/PR.md` con memorias y reglas
  - Incorporar cadena de dependencias (Depreciación → Fijos → Tiempo → Equilibrio → Insumos → Servicios → Tarifas → Tratamientos)
  - Contexto multi-tenant (Workspaces/Clinics) y snapshots en tratamientos
  - Criterios de aceptación reforzados (i18n EN/ES, AA, Zod, dinero en centavos)
  - Gobernanza: sección Tasks/Devlog y i18n keys para navegación

## Completado Hoy - 2026-02-04

- [x] TASK-20260204-block-service-role-client - Bloquear supabaseAdmin en cliente ✅ COMPLETADO
  - **Priority**: P1
  - **Estimate**: XS
  - **Status**: Guard server-only aplicado en `supabaseAdmin`
  - Ver: `tasks/TASK-20260204-block-service-role-client.md`

- [x] TASK-20260204-security-headers - Agregar headers de seguridad en Next.js ✅ COMPLETADO
  - **Priority**: P1
  - **Estimate**: XS
  - **Status**: CSP + HSTS (prod) configurados en `next.config.mjs`
  - Ver: `tasks/TASK-20260204-security-headers.md`

- [x] TASK-20260204-api-zod-validation-phase-1 - Validar payloads API con Zod (fase 1) ✅ COMPLETADO
  - **Priority**: P1
  - **Estimate**: S
  - **Status**: Helper + endpoints críticos con validación
  - Ver: `tasks/TASK-20260204-api-zod-validation-phase-1.md`

- [x] TASK-20260204-api-zod-validation-phase-2-actions - Validar endpoints actions con Zod ✅ COMPLETADO
  - **Priority**: P1
  - **Estimate**: S
  - **Status**: Endpoints `api/actions/*` con validación
  - Ver: `tasks/TASK-20260204-api-zod-validation-phase-2-actions.md`

- [x] TASK-20260204-api-zod-validation-phase-3-remaining - Validar endpoints restantes con Zod ✅ COMPLETADO
  - **Priority**: P1
  - **Estimate**: M
  - **Status**: Endpoints restantes con validación
  - Ver: `tasks/TASK-20260204-api-zod-validation-phase-3-remaining.md`

- [x] TASK-20260204-api-zod-validation-phase-4-additional - Validar endpoints adicionales con Zod ✅ COMPLETADO
  - **Priority**: P1
  - **Estimate**: M
  - **Status**: Endpoints adicionales con parseo seguro
  - Ver: `tasks/TASK-20260204-api-zod-validation-phase-4-additional.md`

## Completado Hoy - 2025-08-09

- [x] TASK-20250809-fix-duplicate-routes - Resolver conflicto de rutas duplicadas
  - Movidas páginas de (setup) al directorio principal
  - Actualizada navegación en layout.tsx
  - Agregadas funciones legacy para compatibilidad
  - TypeScript y dev server funcionando correctamente

- [x] TASK-20250809-fix-supplies-types - Arreglar error de TypeScript en supplies
  - Agregado campo cost_per_portion_cents a Supply interface
  - Actualizada API route para calcular el campo
  - Corregidos tipos de columnas y formateo de moneda
  - TypeScript compila sin errores

- [x] TASK-20250809-supplies-crud - CRUD completo de insumos
  - Implementado crear, editar y eliminar con validación
  - Formulario con react-hook-form y zod
  - Categorías traducidas con i18n
  - Búsqueda con debounce de 300ms
  - Multi-tenant verificado
  - UI mejorada con Dialog y preview en vivo

## Próximo

Ver backlog.md para próximas tareas prioritarias.

## Nueva tarea

- [x] TASK-20250809-fix-cents-formatting - Alinear formateo de moneda en centavos
  - Corregido formateo en `web/app/services/page.tsx`
  - Corregido formateo en `web/app/tariffs/page.tsx`
  - Agregado devlog con contexto y pruebas manuales
