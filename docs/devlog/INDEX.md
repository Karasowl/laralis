# Devlog Index - Laralis Dental Manager

Este índice contiene todas las entradas del devlog organizadas cronológicamente. Cada entrada documenta cambios importantes, decisiones técnicas y lecciones aprendidas durante el desarrollo.

## Formato

Cada entrada sigue la estructura:
- **Contexto**: Situación que motivó el trabajo
- **Problema**: Qué necesitaba resolverse
- **Causa raíz**: Por qué existía el problema
- **Qué cambió**: Solución implementada
- **Archivos tocados**: Lista de archivos modificados/creados
- **Antes vs Después**: Estado previo y nuevo
- **Cómo probar**: Pasos para verificar la solución
- **Riesgos y rollback**: Posibles problemas y cómo revertir
- **Siguientes pasos**: Tasks de seguimiento

## Entradas

### 2027-01-01

- [Archivo y familias de servicios](2027-01-01-service-families.md). El panel permite comparar servicios actuales y archivados de una misma familia. Esquema v13, versión 0.14.0.

### 2026-12-31

- [Meta de ganancia y cobros del mes](2026-12-31-profit-goal.md). La clínica puede elegir cuánto quiere ganar y ver los cobros necesarios. El panel identifica las estimaciones. Esquema v12, versión 0.13.0.

### 2026-12-25

- **[2026-12-25-outside-paid.md](2026-12-25-outside-paid.md)** - La Ganancia real siempre resta al laboratorio y a los especialistas de lo cobrado, y la app pregunta por ese pago al completar un tratamiento. Esquema v11. Bump 0.12.0.
- **[2026-12-25-app-is-clear.md](2026-12-25-app-is-clear.md)** - Se buscó en toda la app lo que una persona no entiende y se corrigieron 77 puntos: palabras, números que se contradecían, metas inventadas, avisos sin salida y promesas que no se cumplían. Google Calendar deja de ofrecerse. Bump 0.11.0.
- **[2026-12-25-clear-panel.md](2026-12-25-clear-panel.md)** - El panel contesta cuánto se ganó, con lo que falta por registrar, y si la publicidad sirvió. Ligar y repartir el gasto entre campañas. Esquema v10. Bump 0.10.0.
- **[2026-12-25-patient-notices.md](2026-12-25-patient-notices.md)** - Los avisos sobre Convex: el recordatorio de cita sale una sola vez, a su hora y sigue a la cita. Reintentos, correo rebotado, WhatsApp entregado y aviso de tratamiento nuevo. Esquema v9. Bump 0.9.2.
- **[2026-12-25-old-backups.md](2026-12-25-old-backups.md)** - Los respaldos de más de 30 días se borran cada noche, después de guardar los del día de todas las clínicas, y también los archivos que perdieron su fila. Bump 0.9.1 y 0.9.3.

### 2026-12-24

- **[2026-12-24-cypress-union.md](2026-12-24-cypress-union.md)** - Los 43 archivos de Cypress con las ocho zonas juntas y la corrida final de la 0.9.0: pasan 38 y los 5 que faltan esperan los avisos. Arregla entrar y cerrar sesión sin internet, una acción de Lara sin sesión, las cajas disparejas de dos formularios y el texto cortado del buscador. Trae capturas a 360 y 1280.
- **[2026-12-24-debug-union.md](2026-12-24-debug-union.md)** - Unión de la depuración general en ocho zonas: una sola cuenta del costo por minuto, permisos en las rutas nuevas, piezas compartidas y orden de publicación (Convex antes que la app). Esquema v8. Bump 0.9.0.
- **[2026-12-24-debug-uso-clinica.md](2026-12-24-debug-uso-clinica.md)** - Depuración general. La app compilada con las ocho zonas juntas, usada como la clínica: once arreglos de acceso, avisos y textos, tiempos en un teléfono lento y el modo de acceso de producción.
- **[2026-12-24-decisions-cobros.md](2026-12-24-decisions-cobros.md)** - Citas por cobrar, qué pasa con el dinero al cancelar y saldo a favor del paciente.
- **[2026-12-24-decisions-reservas.md](2026-12-24-decisions-reservas.md)** - Las solicitudes de la página pública en el calendario, con Confirmar y Rechazar.
- **[2026-12-24-decisions-costos.md](2026-12-24-decisions-costos.md)** - Costos fijos por fecha y frecuencia, un solo precio sugerido y permiso para cambiar precios.
- **[2026-12-24-decisions-panel.md](2026-12-24-decisions-panel.md)** - Pacientes nuevos, comparación de periodos, campañas y capacidad.
- **[2026-12-24-decisions-cuenta.md](2026-12-24-decisions-cuenta.md)** - "Recordarme", clínica desde el encabezado, textos legales y quién borra una clínica.
- **[2026-12-24-patients-speed.md](2026-12-24-patients-speed.md)** - Por qué tardaba la lista de Pacientes y qué se cambió para que salga antes.

### 2026-12-23

- **[2026-12-23-debug-calculo.md](2026-12-23-debug-calculo.md)** - Depuración general. Cálculos, reportes y fechas.
- **[2026-12-23-debug-lara.md](2026-12-23-debug-lara.md)** - Depuración general. Lara, sus acciones y sus conversaciones.
- **[2026-12-23-debug-base-visual.md](2026-12-23-debug-base-visual.md)** - Depuración general. Tema, ventanas, tablas, primer arranque y páginas legales.
- **[2026-12-23-debug-configuracion.md](2026-12-23-debug-configuracion.md)** - Depuración general. Ajustes, equipo, seguridad, bandeja y mercadotecnia.
- **[2026-12-23-debug-costos.md](2026-12-23-debug-costos.md)** - Depuración general. Insumos, servicios, precios, gastos, activos y costos fijos.
- **[2026-12-23-debug-velocidad.md](2026-12-23-debug-velocidad.md)** - Depuración general. Rapidez, sesión y cambio de clínica.
- **[2026-12-23-debug-pacientes.md](2026-12-23-debug-pacientes.md)** - Depuración general. Pacientes, tratamientos, calendario, recetas y reservas.
- **[2026-12-23-debug-panel.md](2026-12-23-debug-panel.md)** - Depuración general. Panel, reportes y punto de equilibrio.
- **[2026-12-23-cloud-environment.md](2026-12-23-cloud-environment.md)** - Laralis se puede desarrollar en sesiones de Claude Code en la nube: `npm run dev:cloud` levanta un Convex local con la clínica ficticia de QA, sin llaves ni datos reales.

### 2026-11-23

- **[2026-11-23-fix-patient-acquisition.md](2026-11-23-fix-patient-acquisition.md)** - El origen del paciente se perdía: la API descartaba la plataforma de los orgánicos, "directo" no guardaba nada y cambiar de origen no borraba el anterior. Nuevo `patients.acquisition_type` en Convex, regla única en `lib/patients/acquisition.ts` y los cuatro orígenes visibles para Lara. Bump 0.8.1.

### 2026-11-22

- **[2026-11-22-lara-data-tools-and-exports.md](2026-11-22-lara-data-tools-and-exports.md)** - Lara pasa de un resumen de 30 días a buscar en todos los registros con herramientas de solo lectura, filtradas por clínica y permisos en el servidor, y ya recibe el historial. Respaldo y exportación para IA arreglados: uno se cancelaba por costos ausentes en Convex, la otra leía de Supabase muerto y salía vacía con código 200. Bump 0.8.0.
- **[2026-11-22-fix-lara-retired-kimi-model.md](2026-11-22-fix-lara-retired-kimi-model.md)** - Fix P0: Lara respondía "Error al procesar la consulta" a todo porque Moonshot retiró `kimi-k2-thinking` (404). Nuevo proveedor `openrouter` con `anthropic/claude-fable-5.2` por BYOK en razonamiento alto. Probado contra la API real: 3 s por consulta y function calling correcto. Para producción faltan las variables de entorno en Vercel. Bump 0.7.4.

### 2026-07-31

- **[2026-07-31-fix-middleware-timeout-dead-supabase.md](2026-07-31-fix-middleware-timeout-dead-supabase.md)** - Fix P0: producción devolvía `504 MIDDLEWARE_INVOCATION_TIMEOUT` en cada carga a los usuarios con sesión iniciada. El proyecto de Supabase dejó de existir en DNS (NXDOMAIN) y el middleware, con `AUTH_BACKEND=dual`, lo esperaba sin límite en `getUser()` hasta pasar los 25 s de Vercel. Los datos llevaban 54 días en Convex, así que la dependencia ya era innecesaria. Ahora la sesión de Convex se resuelve primero (HMAC local, cero red), toda llamada a Supabase tiene techo de 2.5 s y un fallo al resolver workspaces ya no expulsa a onboarding a un usuario válido. Verificado contra un backend que acepta y nunca responde: de más de 120 s a 2.5 s. Bump 0.7.1.

### 2026-07-28

- **[2026-07-28-close-unauthenticated-access.md](2026-07-28-close-unauthenticated-access.md)** - Seguridad P0: la base de Convex exponía nueve queries públicas sin auth que permitían volcar cualquier tabla (verificado en vivo: 251 pacientes y 442 tratamientos sin credenciales); los endpoints de voz de Lara no pedían sesión; el booking público despachaba WhatsApp y SMS a destinos arbitrarios con la cuenta de la clínica; y el rate limiting nunca estuvo activo. Cierre con secreto de servidor y rollout expand-and-contract sin downtime, permisos en las rutas de IA, notificación diferida a la confirmación (que además ya no era silenciosa) y cuatro reglas de rate limit en el Firewall de Vercel. Bump 0.7.0.

### 2026-06-08

- **[2026-06-08-prod-convex-live-verification.md](2026-06-08-prod-convex-live-verification.md)** - Verificación automatizada contra el sitio vivo (`https://laralis.vercel.app`) de que producción lee y escribe en **Convex**, no a mano: read smoke **58/58** sin 5xx, write-lifecycle **9/9** (incl. cadena insumo→servicio→receta→paciente→tratamiento), features **4/4**. Sin tocar la cuenta real de la doctora — se usó la cuenta de prueba `adventismael` (password reseteado vía admin API; prod login sigue Supabase `dual` por diseño). Tres specs parametrizados por env (`prod-convex-{read-smoke,write-lifecycle,write-features}.cy.ts`) + runbook reusable `docs/IMPORTANT/PROD-CONVEX-VERIFICATION-RUNBOOK.md`. Alcance: capa de datos (API routes) en el deploy real; no render React ni login convex-auth.

### 2026-06-07

- **[2026-06-07-convex-only-write-cutover.md](2026-06-07-convex-only-write-cutover.md)** - Cutover de ESCRITURAS convex-only. El runtime mirror no salva escrituras → cada ruta necesita rama `shouldUseConvexOnlyWritePath`. 10 entidades CRUD core (lifecycle 9/9) + 26 rutas secundarias (settings/features feature-smoke 4/4; onboarding/team/invitations multi-tabla). Verificación adversarial 22/24 PASS + 2 bugs reales corregidos. Incidente: `git reset --hard` repetido por el dev server — mitigado commiteando por oleada.
- **[2026-06-07-convex-only-api-smoke-fixes.md](2026-06-07-convex-only-api-smoke-fixes.md)** - Smoke convex-only de los 58 GET pasa sin 5xx. Auditoría multi-agente (ultracode) + smoke real en `C:\dev\laralis`: 10 hallazgos "auth_not_convex_aware" eran falsos positivos (el shim convex-aware de `createClient`), 3 bugs reales (access-check `supabaseAdmin` inline antes de la rama Convex en `team/clinic-members`, `team/workspace-members`, `invitations`) y 2 falsos negativos cazados solo por el smoke (`dashboard/supplies`, `getWhatsAppConfig`). Helper `userHasActiveWorkspaceMembershipFromConvex` con parity estricta `is_active === true`. Typecheck baseline (197), cero nuevos.

### 2026-06-06

- **[2026-06-06-convex-decommission-phases-bcde-a.md](2026-06-06-convex-decommission-phases-bcde-a.md)** - Decomisión Supabase→Convex: Fases B (RPCs `process_recurring_expenses` + `check_booking_slot_availability` portados, con math de fechas PG-fiel y tests), C (lectura Convex de blobs de snapshot), D (schema discovery sin `information_schema`), E (triggers de seed de clínica / `is_paid` / recordatorios al write-path convex) y scaffold de **Convex Auth** (A1 + seed reset-on-cutover + runbook del operador). Todo flag-gated, default Supabase, typecheck en baseline (cero errores nuevos), 19 tests nuevos. Verificación adversarial multi-agente (ultracode): 2 bugs de paridad corregidos.

### 2026-05-12

- **[2026-05-12-fix-dashboard-patients-seen-vs-new.md](2026-05-12-fix-dashboard-patients-seen-vs-new.md)** - Fix P0: el card "Pacientes Actuales" del dashboard mostraba la tasa de adquisición (nuevos pacientes/día) en vez de pacientes atendidos/día, generando alarmas falsas contra la meta de break-even en clínicas con pacientes recurrentes. Cálculo corregido + nuevo card separado "Nuevos Pacientes" + oracle Cypress en spec 19 para detectar regresión.

### 2026-04-25

- **[2026-04-25-whatsapp-mini-crm.md](2026-04-25-whatsapp-mini-crm.md)** - Mini-CRM de WhatsApp: Inbox linkeado al menú principal, captura de metadata Click-to-WhatsApp en el webhook (first-touch wins), endpoint y dialog para convertir lead a paciente, FK explícita `treatments.lead_id` con backfill, schema bump v6, doc operativo de migración del número y SQL de diagnóstico de estado.

### 2026-02-05

- **[2026-02-05-refactor-phase1-baseline.md](2026-02-05-refactor-phase1-baseline.md)** - Refactor incremental: baseline automatizado, CI minima, PR checklist, toolkit API (`requestId` + logger), migracion inicial de rutas `expenses/*`, estabilizacion de `useExpenses` y limpieza de temporales/duplicados.

### 2026-02-04

- **[2026-02-04-block-service-role-client.md](2026-02-04-block-service-role-client.md)** - Fix de seguridad: `supabaseAdmin` ahora es server-only y lanza error si se evalua en navegador, evitando uso accidental en cliente.
- **[2026-02-04-security-headers-and-api-validation.md](2026-02-04-security-headers-and-api-validation.md)** - Hardening: CSP + HSTS (prod) y validacion Zod en endpoints criticos con helper compartido.
- **[2026-02-04-api-validation-actions.md](2026-02-04-api-validation-actions.md)** - Validacion Zod aplicada a endpoints `api/actions/*`.
- **[2026-02-04-api-validation-remaining.md](2026-02-04-api-validation-remaining.md)** - Validacion Zod en endpoints restantes fuera de `api/actions/*`.
- **[2026-02-04-api-validation-additional.md](2026-02-04-api-validation-additional.md)** - Parseo seguro adicional y validacion Zod en endpoints complementarios.

### 2025-12-31

- **[2025-12-31-fix-dashboard-comparison-filter.md](2025-12-31-fix-dashboard-comparison-filter.md)** - Fix P1: El filtro de "Comparación" del dashboard existía en la UI pero no afectaba los datos. Implementado soporte completo: fetching paralelo del período anterior, cálculo de cambios porcentuales, nuevo componente ComparisonIndicator, indicadores visuales con tendencias (↗/↘) y colores semánticos.
- **[2025-12-31-multi-user-permissions-system.md](2025-12-31-multi-user-permissions-system.md)** - Feature P0: Sistema completo de roles y permisos multi-usuario. Incluye: workspace_users con 5 roles, clinic_users con 5 roles, sistema de invitaciones con tokens, UI de Team Settings con 3 tabs, componentes `<Can>` para rendering condicional, hooks usePermissions/useWorkspaceMembers/useClinicMembers, 10+ nuevas APIs, 3 migraciones SQL, ~150 nuevas keys i18n.

### 2025-12-18

- **[2025-12-18-fix-service-price-drift-bug.md](2025-12-18-fix-service-price-drift-bug.md)** - Fix P0 crítico: Precios de servicios cambiaban solos con el tiempo. Causa raíz: trigger recalculaba price_cents basándose en costos potencialmente desactualizados cada vez que se editaba un servicio. Solución: nuevo campo original_price_cents + trigger reescrito para SOLO aplicar descuentos.

### 2025-12-14

- **[2025-12-14-fix-break-even-days-remaining-ux.md](2025-12-14-fix-break-even-days-remaining-ux.md)** - Fix P1 UX: Mensaje confuso "X días restantes" en Punto de Equilibrio. El número podía exceder los días del mes porque mostraba "días necesarios al ritmo actual", no "días que quedan". Agregado badge rojo + advertencia cuando meta es inalcanzable.
- **[2025-12-14-fix-profile-phone-not-showing.md](2025-12-14-fix-profile-phone-not-showing.md)** - Fix P1: Teléfono no aparecía en Cuenta/Perfil debido a mismatch entre dónde se guardaba (auth.users.phone) y dónde se leía (user_metadata.phone). Unificado para usar user_metadata en ambos casos.

### 2025-12-08

- **[2025-12-08-fix-dashboard-date-filter.md](2025-12-08-fix-dashboard-date-filter.md)** - Fix P1: Dashboard date filter no se aplicaba a todos los componentes. Hooks como useReports, useServiceROI, useMarketingMetrics, y useChannelROI ignoraban el filtro de fechas. Ahora todos respetan currentRange.

### 2025-12-05

- **[2025-12-05-fix-treatment-price-recalculation-bug.md](2025-12-05-fix-treatment-price-recalculation-bug.md)** - Fix P0 critico: Bug donde los precios de tratamientos se recalculaban incorrectamente al hacer cualquier update (ej: cambio de status), causando que precios de $500 cambiaran a $487 sin intervencion del usuario. Causa raiz: `undefined !== 'service-uuid'` siempre evaluaba a true.

### 2025-11-17

- **[2025-11-17-tariff-to-service-architecture-migration.md](2025-11-17-tariff-to-service-architecture-migration.md)** - ⚠️ BREAKING Architectural Change P0: Deprecación completa del sistema de tarifas (tariffs table) y migración de toda la lógica de pricing a la tabla services. Simplificación del 50% en queries, eliminación de versionado innecesario, single source of truth en services.price_cents.

### 2025-10-18

- **[2025-10-18-improve-dark-mode-ux.md](2025-10-18-improve-dark-mode-ux.md)** - Mejora P2 UX: Dark mode rediseñado con técnicas modernas - eliminado "alto contraste" molesto, implementada paleta suave inspirada en GitHub/Material Design
- **[2025-10-18-fix-service-recipe-requirement-too-strict.md](2025-10-18-fix-service-recipe-requirement-too-strict.md)** - Fix P1 crítico: Requirement service_recipe era demasiado estricto, exigía que servicios tuvieran supplies cuando muchos servicios dentales no los necesitan
- **[2025-10-18-fix-setup-wizard-redirect-loop.md](2025-10-18-fix-setup-wizard-redirect-loop.md)** - Fix P0 crítico: Wizard de setup redirigía inmediatamente al hacer click en "Configure assets", creando un loop que impedía completar el onboarding
- **[2025-10-18-fix-services-revenue-rls-errors.md](2025-10-18-fix-services-revenue-rls-errors.md)** - Fix P0 crítico: Errores en /api/services y /api/dashboard/revenue por políticas RLS faltantes en tablas operacionales (services, supplies, treatments, expenses)
- **[2025-10-18-fix-onboarding-triggers-rls.md](2025-10-18-fix-onboarding-triggers-rls.md)** - Fix P0 crítico: Triggers de clinics fallaban por falta de políticas RLS en custom_categories y patient_sources
- **[2025-10-18-fix-onboarding-multiple-issues.md](2025-10-18-fix-onboarding-multiple-issues.md)** - Fix P0 crítico: Múltiples problemas que bloqueaban el onboarding (RLS, diálogo molesto, errores genéricos)
- **[2025-10-18-fix-onboarding-skip-clinic-step.md](2025-10-18-fix-onboarding-skip-clinic-step.md)** - Fix crítico: Bug donde el onboarding saltaba los pasos de workspace y clínica, causando "access denied" en assets
- **[Troubleshooting: Clínicas Fantasma](../TROUBLESHOOTING-RESET-AND-CACHE.md)** - Investigación y solución del problema de "clínicas fantasma" que aparecen después de resetear la base de datos (combinación de script SQL incompleto + caché del navegador)

### 2025-10-22

- **[2025-10-22-export-import-system.md](2025-10-22-export-import-system.md)** - Feature P1: Sistema completo de exportación e importación con versionado de esquema, migraciones automáticas, validación exhaustiva (8 tipos), checksums SHA-256, y rollback manual. Cobertura de 25 tablas con compatibilidad hacia adelante.

### 2025-08-09

- **[2025-08-09-bootstrap-proyecto.md](2025-08-09-bootstrap-proyecto.md)** - Arranque inicial del proyecto con Next.js, i18n, motor de cálculos y shell de UI estilo Apple
- **[2025-08-09-supplies-services-module.md](2025-08-09-supplies-services-module.md)** - Implementación completa del módulo de insumos y servicios con cálculo de costos
- **[2025-08-09-fix-duplicate-routes.md](2025-08-09-fix-duplicate-routes.md)** - Resolución de conflicto de rutas duplicadas con Route Groups
- **[2025-08-09-fix-supplies-types.md](2025-08-09-fix-supplies-types.md)** - Corrección de tipos TypeScript y campos en supplies
- **[2025-08-09-supplies-crud.md](2025-08-09-supplies-crud.md)** - CRUD completo de insumos con validación y multi-tenant

## Por Área

### Infraestructura
- [2026-02-05-refactor-phase1-baseline.md](2026-02-05-refactor-phase1-baseline.md) - Baseline de deuda tecnica + guardrails + toolkit API + limpieza inicial
- [2026-02-04-block-service-role-client.md](2026-02-04-block-service-role-client.md) - Fix seguridad: supabaseAdmin server-only
- [2026-02-04-security-headers-and-api-validation.md](2026-02-04-security-headers-and-api-validation.md) - Hardening: headers CSP/HSTS + validacion Zod
- [2026-02-04-api-validation-remaining.md](2026-02-04-api-validation-remaining.md) - Validacion Zod en endpoints restantes
- [2026-02-04-api-validation-additional.md](2026-02-04-api-validation-additional.md) - Parseo seguro adicional en endpoints complementarios
- [2025-11-17-tariff-to-service-architecture-migration.md](2025-11-17-tariff-to-service-architecture-migration.md) - ⚠️ BREAKING: Deprecación de tariffs, services ahora es el pricing catalog
- [2025-08-09-bootstrap-proyecto.md](2025-08-09-bootstrap-proyecto.md) - Setup inicial completo
- [2025-10-22-export-import-system.md](2025-10-22-export-import-system.md) - Sistema completo de export/import con migraciones

### Multi-Tenancy & Permisos
- [2025-12-31-multi-user-permissions-system.md](2025-12-31-multi-user-permissions-system.md) - Sistema completo de roles, permisos, invitaciones, y UI de Team Settings

### Onboarding & Auth
- [2025-12-14-fix-profile-phone-not-showing.md](2025-12-14-fix-profile-phone-not-showing.md) - Fix de mismatch phone field: auth.users.phone vs user_metadata.phone
- [2025-10-18-fix-service-recipe-requirement-too-strict.md](2025-10-18-fix-service-recipe-requirement-too-strict.md) - Fix de requirement excesivamente estricto que bloqueaba el wizard
- [2025-10-18-fix-setup-wizard-redirect-loop.md](2025-10-18-fix-setup-wizard-redirect-loop.md) - Fix de redirect loop en configuración de assets
- [2025-10-18-fix-onboarding-triggers-rls.md](2025-10-18-fix-onboarding-triggers-rls.md) - Fix de políticas RLS en triggers automáticos de clinics
- [2025-10-18-fix-onboarding-multiple-issues.md](2025-10-18-fix-onboarding-multiple-issues.md) - Fix de RLS policies, UX del modal, y mensajes de error
- [2025-10-18-fix-onboarding-skip-clinic-step.md](2025-10-18-fix-onboarding-skip-clinic-step.md) - Fix del guard que permitía saltar pasos críticos

### Base de Datos / RLS
- [2025-10-18-fix-services-revenue-rls-errors.md](2025-10-18-fix-services-revenue-rls-errors.md) - Políticas RLS completas para tablas operacionales + funciones helper adaptativas
- [2025-10-18-fix-onboarding-triggers-rls.md](2025-10-18-fix-onboarding-triggers-rls.md) - Políticas RLS para custom_categories y patient_sources (triggers)
- [2025-10-18-fix-onboarding-multiple-issues.md](2025-10-18-fix-onboarding-multiple-issues.md) - Políticas RLS faltantes para workspaces e INSERT en clinics

### Motor de Cálculos
- [2025-12-05-fix-treatment-price-recalculation-bug.md](2025-12-05-fix-treatment-price-recalculation-bug.md) - Fix critico de recalculo incorrecto de precios en updates
- [2025-08-09-bootstrap-proyecto.md](2025-08-09-bootstrap-proyecto.md) - Implementación del motor de cálculos con tests
- [2025-08-09-supplies-services-module.md](2025-08-09-supplies-services-module.md) - Cálculos de costos variables y tratamientos

### UI/UX
- [2025-12-31-fix-dashboard-comparison-filter.md](2025-12-31-fix-dashboard-comparison-filter.md) - Fix de filtro de comparación en Dashboard (período anterior / año anterior)
- [2025-12-14-fix-break-even-days-remaining-ux.md](2025-12-14-fix-break-even-days-remaining-ux.md) - Fix de mensaje confuso "días restantes" en Punto de Equilibrio
- [2025-12-08-fix-dashboard-date-filter.md](2025-12-08-fix-dashboard-date-filter.md) - Fix de filtro de fechas en Dashboard
- [2025-10-18-improve-dark-mode-ux.md](2025-10-18-improve-dark-mode-ux.md) - Rediseño completo de dark mode con paleta moderna
- [2025-08-09-bootstrap-proyecto.md](2025-08-09-bootstrap-proyecto.md) - Sistema de componentes estilo Apple
- [2025-08-09-supplies-services-module.md](2025-08-09-supplies-services-module.md) - Páginas de insumos y servicios con preview en vivo
- [2025-10-22-export-import-system.md](2025-10-22-export-import-system.md) - UI de export/import con tabs, drag & drop, y validación visual

### Internacionalización
- [2025-08-09-bootstrap-proyecto.md](2025-08-09-bootstrap-proyecto.md) - Setup de next-intl con EN/ES
- [2025-08-09-supplies-services-module.md](2025-08-09-supplies-services-module.md) - Strings para módulo de insumos y servicios
- [2025-10-22-export-import-system.md](2025-10-22-export-import-system.md) - 90 keys para export, import, y validación (EN + ES)

### Base de Datos
- [2025-08-09-supplies-services-module.md](2025-08-09-supplies-services-module.md) - Esquema de insumos, servicios y recetas

### Data Management / Export-Import
- [2025-10-22-export-import-system.md](2025-10-22-export-import-system.md) - Sistema completo con versionado, migraciones, validación (8 tipos), checksums SHA-256

### API Endpoints
- [2025-10-18-fix-services-revenue-rls-errors.md](2025-10-18-fix-services-revenue-rls-errors.md) - Fix de errores en /api/services y /api/dashboard/revenue
- [2025-10-22-export-import-system.md](2025-10-22-export-import-system.md) - Endpoints /api/export/generate, /validate, /import
- [2026-02-04-api-validation-remaining.md](2026-02-04-api-validation-remaining.md) - Validacion Zod en endpoints restantes
- [2026-02-04-api-validation-additional.md](2026-02-04-api-validation-additional.md) - Parseo seguro adicional en endpoints complementarios

## Stats

- **Total entradas**: 33
- **Ultima actualizacion**: 2026-12-24
- **Archivos documentados**: 235+
