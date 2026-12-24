# Depuración general: unión de las ocho zonas (0.9.0)

- Tarea: TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `debug/union-2026-12-23`
- Una bitácora por zona: [cálculo](2026-12-23-debug-calculo.md), [Lara](2026-12-23-debug-lara.md), [diseño base](2026-12-23-debug-base-visual.md),
  [configuración](2026-12-23-debug-configuracion.md), [costos](2026-12-23-debug-costos.md), [velocidad](2026-12-23-debug-velocidad.md),
  [pacientes](2026-12-23-debug-pacientes.md) y [panel](2026-12-23-debug-panel.md)

## Contexto

Laralis se revisó completa en ocho partes a la vez, cada una en su rama: errores de cálculo, de concepto, de pantalla, de uso en el teléfono y
de rapidez. Cada zona solo podía cambiar sus archivos, así que lo que cruzaba de una a otra quedó anotado para este paso.

## Problema

Las ramas se juntan casi sin choques de código. Lo difícil es lo que ninguna zona podía ver sola:

- Los textos: seis ramas cambian los mismos dos archivos de idioma, y algunas borran claves que otra usa.
- Una regla corregida en un lugar y no en otro. Los equipos guardados con el formato anterior ya contaban en Activos y Costos fijos, pero no en
  los tratamientos nuevos, el punto de equilibrio, los reportes ni Lara.
- Rutas nuevas de una zona sin el permiso que puso otra.
- Piezas compartidas, como los selectores y las ventanas que preguntan, con fallos que se veían desde las pantallas de otra zona.

## Qué cambió al juntar

**Cuentas**
- `readFixedCostPerMinuteCents` es la única cuenta del costo por minuto en tratamientos, equilibrio, reportes y Lara.
- El valor del inventario del panel sale de las existencias y del precio por porción. Antes siempre daba $0.
- Una semana de trabajo que nadie eligió ya no se inventa. Se pide.

**Acceso**
- Las rutas nuevas de análisis y de insumos piden el mismo permiso que su pantalla.
- La respuesta de la sesión lleva solo los campos que la app muestra de cada clínica, también con una versión anterior de Convex.
- Al vencerse la sesión se llega a la entrada y se regresa a donde se estaba, sin pantalla en blanco.

**Pantallas compartidas**
- Una ventana que pregunta no acepta respuesta en el primer medio segundo, y un doble toque ya no borra nada.
- Los selectores, el calendario y los campos se leen completos en el teléfono y se usan con el teclado.
- La guía de configuración dice cuando no pudo leer algo, en vez de "0 de 5".
- La primera visita abre en el idioma del navegador.

**Tareas automáticas**
- Las de cada noche corren después de la medianoche de México. Corrían a las 18:00 del día anterior.

## Archivos principales

- `apps/dental/app/api/treatments/costs.ts`, `lib/calc/tarifa.ts`, `lib/calc/time-settings.ts`
- `apps/dental/convex/lib/accessRules.ts`, `lib/auth/request-access.ts`, `lib/auth/session-redirect.ts`, `middleware.ts`
- `apps/dental/components/ui/window-guards.ts`, `alert-dialog.tsx`, `select.tsx`, `category-select.tsx`, `calendar.tsx`
- `apps/dental/app/setup`, `app/onboarding`, `vercel.json`
- `docs/database/schemas/SCHEMA-v8-2026-12-24.md`

## Cómo publicarlo

1. Convex primero: `npm run convex:prod` enseña los cambios y `npm run convex:prod -- --deploy` los publica. Solo agrega funciones e índices, y la
   versión publicada de la app sigue funcionando.
2. Después la app. `convex/rowBatch.ts` y `convex/account.ts` tienen que existir antes: los usan
   restaurar una copia, importar un archivo, reiniciar o borrar una clínica, y borrar la cuenta.
3. En el menú lateral, abajo a la izquierda, tiene que decir v0.9.0.

## Riesgos y cómo volver atrás

- Revertir la unión regresa la app a 0.8.1. Los campos nuevos son opcionales y los índices de Convex pueden quedarse.
- Los costos por minuto de una clínica con equipos en el formato anterior suben al contarlos. Los tratamientos ya guardados conservan su costo.

## Cómo se ha probado hasta ahora

- Una segunda pasada cerró lo que cada zona dejó anotado para archivos de otra: un solo plan de costos fijos en Gastos y en el panel, una sola
  capacidad para Lara y los reportes, la meta visible para quien ve el punto de equilibrio, y la app en pie con la página traducida por el
  navegador o con el almacenamiento bloqueado.
- Lo que toca datos y acceso de esa pasada tuvo su revisión aparte, sin cambios pedidos.
- Tipos: 97 errores, ninguno nuevo. `main` tiene 187.
- Textos: 5,699 claves, completas en español y en inglés.
- Pruebas cortas de cada zona: pasan.
- Compila para producción. Entrada, registro, privacidad, términos y página no encontrada se abrieron a 360 y a 1280 px, sin texto cortado ni claves
  sin traducir, y una pantalla privada sin sesión lleva a la entrada.

## Falta

- Usar la app con todo junto y una clínica cargada, y correr Cypress y las pruebas completas una vez.
- Volver a tomar las imágenes de la prueba 24 de Cypress.
- Contestar `tasks/2026-12-24-debug-decisions.md` (TASK-20261224-debug-decisions).
