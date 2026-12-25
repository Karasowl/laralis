# Depuración general: unión de las ocho zonas (0.9.0)

- Tarea: TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `debug/union-2026-12-23`
- Una bitácora por zona: [cálculo](2026-12-23-debug-calculo.md), [Lara](2026-12-23-debug-lara.md), [diseño base](2026-12-23-debug-base-visual.md),
  [configuración](2026-12-23-debug-configuracion.md), [costos](2026-12-23-debug-costos.md), [velocidad](2026-12-23-debug-velocidad.md),
  [pacientes](2026-12-23-debug-pacientes.md) y [panel](2026-12-23-debug-panel.md)
- Después de juntar: [usos reales](2026-12-24-debug-uso-clinica.md) y [Cypress](2026-12-24-cypress-union.md)
- Una bitácora por cada parte de las decisiones: [cobros](2026-12-24-decisions-cobros.md), [reservas](2026-12-24-decisions-reservas.md),
  [costos](2026-12-24-decisions-costos.md), [panel](2026-12-24-decisions-panel.md) y [cuenta](2026-12-24-decisions-cuenta.md)
- Rapidez de Pacientes: [patients-speed](2026-12-24-patients-speed.md)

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

## Qué se agregó con las decisiones

Ismael contestó lo que tenía dos respuestas razonables (`tasks/2026-12-24-debug-decisions.md`) y todo entró en esta versión:

- **Cobros:** una cita nace por cobrar y acepta anticipo. Cancelar algo cobrado pregunta qué pasó con el dinero, y lo que queda a favor del paciente se
  usa en otro tratamiento o se devuelve. Subir un precio pagado deja la diferencia por cobrar.
- **Reservas:** las solicitudes salen en el calendario con Confirmar y Rechazar, y respetan los minutos entre citas.
- **Costos:** cada cuánto se paga y desde qué mes, un solo precio sugerido en todos los formularios, y compras repetidas que suman al llegar.
- **Panel:** nuevo desde el primer tratamiento completado, comparación contra los mismos días, y publicidad sin campaña en su renglón.
- **Cuenta:** "Recordarme" dura 30 días, la clínica se cambia desde el encabezado, cada pestaña guarda en la suya, y solo el dueño borra una clínica.
- **Rapidez:** en un teléfono lento, la lista de Pacientes sale en 6.4 segundos en vez de 9.1.
- **Al juntar:** una segunda pestaña ya no enseña por un instante la lista de la clínica de la otra, el menú ofrece el Panel solo a quien puede ver algo en él, y los ajustes de reservas preguntan antes de perder algo escrito.

## Archivos principales

- `apps/dental/app/api/treatments/costs.ts`, `lib/calc/tarifa.ts`, `lib/calc/time-settings.ts`
- `apps/dental/convex/lib/accessRules.ts`, `lib/auth/request-access.ts`, `lib/auth/session-redirect.ts`, `middleware.ts`
- `apps/dental/components/ui/window-guards.ts`, `alert-dialog.tsx`, `select.tsx`, `category-select.tsx`, `calendar.tsx`
- `apps/dental/app/setup`, `app/onboarding`, `vercel.json`
- `docs/database/schemas/SCHEMA-v8-2026-12-24.md`

## Cómo publicarlo

1. Convex primero: `npm run convex:prod` enseña los cambios y `npm run convex:prod -- --deploy` los publica. Solo agrega una tabla, funciones e índices,
   y la versión publicada de la app sigue funcionando.
2. Después la app. Sin lo anterior fallarían:
   - `convex/treatmentMoney.ts` y la tabla `patient_credits` de `convex/mirroredTables.ts`: cobrar, cancelar y usar el saldo a favor
   - `convex/bookingAvailability.ts`: confirmar y rechazar una solicitud
   - `convex/recurringExpenses.ts`: los gastos que se repiten
   - `convex/rowBatch.ts` y `convex/account.ts`: restaurar una copia, importar un archivo, reiniciar o borrar una clínica, y borrar la cuenta
   - `convex/treatmentList.ts` y `convex/lib/access.ts`: la lista de tratamientos y los permisos de cada petición
3. En el menú lateral, abajo a la izquierda, tiene que decir v0.9.0.

## Riesgos y cómo volver atrás

- Revertir la unión regresa la app a 0.8.1. Los campos nuevos son opcionales y los índices de Convex pueden quedarse.
- Los costos por minuto de una clínica con equipos en el formato anterior suben al contarlos. Los tratamientos ya guardados conservan su costo.

## Qué va a notar quien ya usa la app

- **Los números de meses pasados cambian**, porque la regla es otra: pacientes nuevos, rendimiento de las campañas y comparación entre periodos.
- **Cuentas por Cobrar baja el primer día.** Ya no suma las citas, y al lado dice cuánto hay en ellas.
- **Las citas futuras que ya estaban guardadas como pagadas se quedan así.** Al cancelar una pregunta por ese dinero, aunque nadie lo haya cobrado.
- **Salen todas las solicitudes de la página pública que nadie contestó**, también las de hace meses.
- **Nadie más que el dueño cambia precios** hasta que encienda "Definir precios" en Equipo.
- **Un insumo en 0 sin compras dice "Sin contar"** y deja de avisar. Escribirle 0 lo regresa a "Sin stock".
- **Un sueldo quincenal ya guardado sigue en 26 pagos** hasta que se vuelva a escribir.
- **Un descuento general puesto antes cuenta como puesto a mano**, y el nuevo descuento general no lo cambia.

## Cómo se ha probado hasta ahora

- Una segunda pasada cerró lo que cada zona dejó anotado para archivos de otra: un solo plan de costos fijos en Gastos y en el panel, una sola
  capacidad para Lara y los reportes, la meta visible para quien ve el punto de equilibrio, y la app en pie con la página traducida por el
  navegador o con el almacenamiento bloqueado.
- Lo que toca datos y acceso de esa pasada tuvo su revisión aparte, sin cambios pedidos.
- Tipos: 91 errores, ninguno nuevo. `main` tiene 187.
- Textos: 5,834 claves, completas en español y en inglés.
- Pruebas cortas de cada zona: pasan.
- Compila para producción. Entrada, registro, privacidad, términos y página no encontrada se abrieron a 360 y a 1280 px, sin texto cortado ni claves
  sin traducir, y una pantalla privada sin sesión lleva a la entrada.
- Corrida final con las decisiones dentro: Vitest completo pasa, y de los 43 archivos de Cypress pasan 38. Los números y las capturas están en
  "Corrida final" de [Cypress](2026-12-24-cypress-union.md).

- Antes de publicar se probó con una copia privada de los datos reales: abre bien, nadie pierde acceso, la 0.8.1 funciona con el Convex nuevo y las
  tareas de la noche no cambian nada por sorpresa. Lo único irreversible era borrar de golpe los respaldos de más de 30 días, que ninguna versión
  había borrado, y se quitó. Vuelve en la 0.9.1, ya aceptado por Ismael: [respaldos viejos](2026-12-25-old-backups.md).

## Publicación

Convex se publicó en producción el 2026-12-25 a las 02:25 UTC: 67 índices nuevos y ninguno borrado. La app se publicó a las 02:29 UTC con la unión a `main`.

## Falta

- Los avisos, en espera por orden de Ismael. De ellos dependen los otros 5 archivos de Cypress (TASK-20261223-convex-only-gaps).
