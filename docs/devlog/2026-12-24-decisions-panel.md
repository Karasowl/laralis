# Decisiones de la depuración: panel, reportes, mercadotecnia y los números de Lara

- Tarea: TASK-20261224-debug-decisions
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-g3xwg6`, que sale de `debug/union-2026-12-23`
- Los casos con su ejemplo están en el apartado "Decisiones para Ismael" de [cálculo](2026-12-23-debug-calculo.md) y
  [panel](2026-12-23-debug-panel.md)

## Contexto

La depuración general dejó casos con dos respuestas razonables. Ismael los contestó el 24 de diciembre y cada zona construye los suyos. Esta
bitácora es la de los números: qué cuenta, contra qué se compara y cómo se dice en pantalla.

## Problema

El panel hacía bien las sumas, pero contestaba otra pregunta. El 24 de diciembre comparaba 24 días contra noviembre completo, cargaba la renta
de los días que faltan y contaba como paciente nuevo a quien solo agendó. Cada pantalla y Lara podían dar un número distinto de lo mismo.

## Qué cambió

Los ejemplos son de la clínica ficticia, "Este mes" al 24 de diciembre de 2026.

| Decisión | Antes | Ahora |
| --- | --- | --- |
| Un paciente es nuevo desde su primer tratamiento completado (panel 18, cálculo 3) | 11 nuevos, con dos personas que agendaron y no llegaron | 9 nuevos. Conseguir a cada uno cuesta $500.00 y no $409.09 |
| Un periodo a la mitad se compara con los mismos días (panel 1, cálculo 9) | Ingresos +28.6%, "vs periodo anterior" | +105.7%, "hasta hoy vs 1–24 nov" |
| La utilidad teórica no carga la renta de los días que faltan (cálculo 9) | -$11,928.55 | -$864.03, "con los costos configurados hasta hoy" |
| Un pago cuenta en la fecha del tratamiento (cálculo 1) | No se decía | Lo dicen la tarjeta de ingresos, las ayudas, Lara y su exportación. Ningún número se mueve |
| El presupuesto se compara con el plan de todo el mes, sin la compra de equipo (panel 2, costos 12) | Gastado $45,700.00 con un equipo de $12,000.00 | Gastado $33,700.00 contra un plan de $46,800.00 |
| El valor de un paciente usa toda su historia (panel 3) | Ya usaba toda la historia, pero la tarjeta no lo decía | Lo dice. Ningún número se mueve |
| Conseguir un paciente avisa desde 10% arriba del objetivo, que es un tercio de su valor (panel 5) | Avisaba desde 1% arriba | "Cerca del objetivo" hasta 10%, después avisa |
| La publicidad sin campaña tiene su renglón (panel 4) | No aparecía en la tabla. Inversión total $3,000.00 | "Sin campaña", $1,500.00. Inversión total $4,500.00 |
| Una campaña cuenta sus pacientes nuevos del periodo y su gasto directo (cálculo 6) | Facebook Diciembre: 2 pacientes, 67% | 1 paciente, -17% |
| El ROI total usa solo las campañas que costaron (panel 13) | 500.0% | -16.7% |
| Ingreso por paciente con lo cobrado (panel 8) | $2,406.25 | $2,250.00, que por 16 atendidos da los $36,000.00 de Ingresos |
| La X y "Limpiar todo" regresan a Este mes (panel 11) | La X dejaba Todo el tiempo | Este mes en los dos |
| Crecimiento de pacientes nuevos contra el periodo anterior (panel 15) | +166.7%, la segunda mitad del periodo contra la primera | +50.0%, 9 contra 6 en los mismos días de noviembre |
| Capacidad contra el tiempo productivo (panel 17, cálculo 10) | 11% de 8 horas | 14% de 6 horas productivas |
| Pacientes por día contando visitas (cálculo 4) | 0.8 | 1.0 |
| No clasificar servicios con menos de cinco ventas (panel 16) | Endodoncia era "Joya oculta" con una venta | "Pocos datos" |
| Quien no puede ver dinero entra a Tratamientos (panel 6) | Con algún permiso de gastos llegaba a "Acceso denegado" | Tratamientos, sin pintar antes el panel |

**Un paciente nuevo en todos lados**
- `firstTreatmentDateByPatient` es la única regla. La usan el panel, Mercadotecnia, las tendencias, las campañas, los canales y Lara.
- La conversión sigue la misma idea: un contacto convierte el día en que la persona completa un tratamiento. Registrarla como paciente no basta.
- "Primera visita" de la ficha es informativa. La ficha la propone con la fecha de hoy, se puede escribir a mano y se ajusta al primer
  tratamiento completado si este es anterior. Ningún número la usa, solo la ficha y el filtro de Pacientes. Quien ya venía antes de usar
  Laralis cuenta como nuevo en su primer tratamiento registrado aquí, igual que antes.

**Los mismos días**
- `lib/calc/comparison.ts` decide contra qué se compara. Del 1 al 24 contra del 1 al 24, y de lunes a jueves contra de lunes a jueves.
- El 31 de un mes se compara con el último día del anterior aunque tenga 28 o 30. Un mes completo se compara con otro completo.
- "Hoy" es el día de la clínica, no el del teléfono.
- La etiqueta dice las fechas. Si en ellas no hay nada, dice "Sin datos para comparar (1–31 oct)".

**Lo que decidió otra zona y se calcula aquí**
- Costos guarda ahora desde qué mes aplica cada costo fijo (cálculo 8). La utilidad teórica y el punto de equilibrio de un mes pasado usan lo que
  costaba entonces. Subir la renta de $10,000 a $12,000 en diciembre ya no quita $2,000 a noviembre.
- Costos deja de marcar como agotado lo que nadie contó (cálculo 13, costos 21). Lara usa la misma función que la pantalla de Insumos, en sus avisos y
  en lo que consulta. Antes podía llamar agotado a un cero que nadie contó.
- La quincena son 24 pagos al año y se guarda cada cuánto se paga un costo fijo (costos 15 y 27). Lo que se le dictaba a Lara contaba 26 y solo
  guardaba el mes. Ahora manda el pago y cada cuánto, como la pantalla, y la ruta de Costos fijos calcula el mes. Un sueldo de $5,000 por quincena se
  guarda como $10,000 al mes y no como $10,833.33. La ruta es de costos: hasta juntar su rama, esta todavía guarda 26 quincenas.
  En inglés la opción dice "Twice a month", como esa pantalla.
- Poner un precio pide "Definir precios" (costos). Lara siempre pregunta el precio de un servicio, así que solo lo ofrece a quien puede ponerlo. Sin
  esto, un administrador contestaba todo y al final no se guardaba. En Servicios sí lo crea, con el precio propuesto.

**Entrar directo a Tratamientos**
- `components/dashboard/panel/use-panel-entry.ts` decide antes de pintar. Mientras no se sabe quién es, se ve la pantalla gris de carga.
- Atrás no regresa al panel, y recargar se queda en Tratamientos.
- Quien puede ver solo Marketing entra a Tratamientos y abre el panel desde el menú.
- Con una conexión lenta, tocar el logo, Panel o Atrás antes de llegar cancelaba el paso y dejaba la pantalla gris. Ahora continúa. Quien tocó otra
  pantalla llega a la que eligió.
- Si la dirección de Tratamientos regresa al panel por un fallo de un instante, la app no se queda dando vueltas. Después de diez intentos la carga
  desde cero.

## Archivos principales

- Cuentas: `lib/calc/patient-metrics.ts`, `comparison.ts`, `period.ts`, `lead-conversion.ts`, `marketing-summary.ts`, `channel-roi.ts`, `marketing.ts`,
  `acquisition-trend.ts`, `capacity.ts`, `service-roi.ts`, `metrics.ts` y `lib/analytics.ts`
- De costos, tal como están en su rama: `lib/calc/planned-vs-actual.ts` y `lib/calc/fixed-costs.ts`, con sus pruebas
- Rutas: `app/api/reports/summary`, `app/api/dashboard/patients`, `app/api/analytics/{profit-analysis,planned-vs-actual,acquisition-trends,channel-roi,service-roi}`
  y `app/api/marketing/campaigns`
- Pantallas: `app/page.tsx`, `components/dashboard/**`, `hooks/use-date-filter.ts`
- La X de los filtros: `components/ui/{filter-data.ts,filter-controls.tsx,date-range-picker.tsx,smart-filters.tsx}`. Las demás listas siguen igual
- Lara: `lib/ai/snapshot/**`, `lib/ai/actions/analysis.ts`, `lib/ai/data-tools/**`, `lib/ai/prompts/**`, `lib/ai/entry/save.ts` y `components/ai-assistant/EntryMode/EntitySelector.tsx`
- `docs/qa/numeric-oracles.md`, con la fórmula nueva de cada número

No hay campos ni tablas nuevas de Convex, y nada que desplegar ahí.

## Riesgos y cómo volver atrás

- Cada decisión es un commit. Revertirlo regresa solo ese número.
- Los números de meses pasados cambian al publicar, porque la regla es otra. No se reescribe nada guardado.
- Una clínica con publicidad sin campaña verá el renglón "Sin campaña" y una inversión total más alta.
- Un contacto viejo marcado como convertido y sin paciente ligado sigue contando como convertido.
- Un costo quincenal que ya se le dictó a Lara se queda con 26 pagos al año hasta que alguien vuelva a escribir su monto.
- Al juntar con costos, manda su versión de `planned-vs-actual.ts` y `fixed-costs.ts`.

## Cómo se probó

Con la app compilada y la clínica ficticia, a 360 y a 1280 px. La revisión de aspecto fue también en tableta, en claro y en oscuro.

1. Todos los números del panel, Reportes, Punto de equilibrio, Mercadotecnia y Lara, antes y después, en diez periodos. Cada diferencia sale de
   una decisión y nada más se movió. A mano: pacientes nuevos y su costo, los ingresos de los mismos días, ROI, ingreso por paciente y capacidad.
2. Esta semana, Este mes, el mes pasado, dos rangos propios y Todo el tiempo, con su etiqueta. Iguales en el teléfono y en la laptop.
3. Quien agendó y no llegó no cuenta. Al completar su cita sube a 10. Quien vino en mayo y regresó en diciembre cuenta en mayo.
4. Pasar un tratamiento de completado a pendiente baja atendidos, nuevos, ingresos y costo por paciente. Al rehacerlo todo vuelve igual.
5. Asistente, solo lectura, recepción y doctor entran a Tratamientos. Atrás, Adelante, recargar y cambiar de persona en la misma pestaña terminan bien,
   también con la conexión lenta. Con todo junto, quien ve el dinero en una clínica y en la otra no, al cambiar de clínica con el panel abierto llega a
   Tratamientos. Quien no puede ver los reportes encuentra ahí arriba solo Cuentas por Cobrar (pacientes 31, de cobros).
6. El archivo de "Exportar para IA" dice lo mismo que el panel en Últimos 30 días. El panel no tiene botón de exportar y no se agregó.
7. Con costos junto, subir la renta de $20,000 a $22,000 desde diciembre deja la utilidad teórica, el punto de equilibrio y el plan de noviembre como
   estaban. La utilidad teórica de diciembre baja $1,548.39, que son 24 de sus 31 días. Al regresar la renta todo vuelve igual.
8. Escape cierra el periodo, la comparación y las ayudas sin cambiar nada. "Limpiar", con el teclado o con la X del teléfono, regresa a Este mes.
9. Con costos junto, dictarle a Lara un sueldo de $5,000 por quincena y un seguro de $10,000 al año. La tarjeta dice $10,000.00 y $833.33 al mes, eso se
   guarda, y en Costos fijos cada uno se abre con su pago y cada cuánto. Después se borraron.
10. Con todo junto, registrar con Lara un paciente, un tratamiento, un servicio, un insumo, un activo y un gasto, y los dos primeros también como
    asistente y como recepción. Todo se guarda y el tratamiento nace debiendo su precio completo. Al administrador ya no le ofrece el servicio.

Una prueba de encaje, sin publicar, juntó esta rama con la unión, costos, cobros, cuenta y reservas. Los únicos choques son dos líneas de texto entre la unión
y cobros, los tipos no suben y pasan las pruebas de cálculo, rutas, Lara y pantallas.

- Tipos: 91 errores, los mismos que traía la unión.
- Cypress no se corrió. La prueba 19 esperaba pacientes por día sin contar visitas y quedó corregida.

## Falta

- Volver a tomar tres imágenes de la prueba 24 de Cypress: `dashboard-overview-desktop-light`, `dashboard-marketing-desktop-dark` y
  `reports-profitability-desktop-dark`.
- En `components/layouts/AppLayout.tsx`, `showDashboard` debe usar `panelAccess(can).panel`. Un doctor con permiso de ver gastos tiene "Panel" en el
  menú y al tocarlo regresa a Tratamientos.
- Correr las pruebas completas y Cypress una vez, con todo junto.
