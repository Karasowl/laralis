# La ganancia resta lo que se paga a otros (0.12.0)

**Tareas:** TASK-20261225-outside-work

## Contexto

La 0.10.0 avisaba en el panel cuánto faltaba registrar de laboratorio y especialistas, pero la Ganancia real seguía saliendo más alta de lo que fue. Ismael pidió las dos cosas: preguntar por el pago al completar, y que la ganancia lo reste siempre, porque "si un tratamiento con especialista se cobró es que siempre se pagó".

## Problema

- La Ganancia real solo restaba lo que alguien había escrito en Gastos.
- Lo que faltaba se comparaba por periodo. Un pago hecho el mes siguiente salía como faltante en un mes y de sobra en el otro, así que los meses no sumaban lo mismo que el total.
- Nadie recordaba anotar esos pagos, y no había una lista de cuáles faltaban.

## Causa raíz

El trabajo de otros vive como un renglón de la receta del servicio, sin ninguna liga entre el tratamiento y el gasto que lo paga.

## Qué cambió

- **Cuenta.** `lib/calc/outside-lines.ts` hace un renglón por cada trabajo de cada tratamiento completado y le busca su pago en Gastos, del mismo día o de después. Primero van los gastos ligados, luego los que nombran a la persona y al final los demás, por tipo de trabajo, material, día más cercano y monto. Un pago que cubre el 90% o más vale como completo. Cada pago cubre un tratamiento, y otro más solo cuando le alcanza para la mitad o más.
- **Ganancia real** = cobrado, menos gastos, menos lo que falta anotar de los tratamientos cobrados. Es la misma en el panel, en la explicación de Rentabilidad y en lo que contesta Lara.
- **Pregunta.** Al completar un tratamiento, desde el menú, el formulario o al crearlo ya hecho, la app pregunta si ese trabajo ya se pagó. Trae el monto de la receta y se puede corregir. Nunca crea un gasto sola.
- **Lista.** Gastos dice cuánto falta en las fechas que se ven y abre la lista para anotarlos juntos. El panel lleva directo a ella.
- **De paso.** En el teléfono el botón del micrófono se quita al bajar y vuelve al subir. En el calendario del mes el nombre del paciente ocupa sus propias líneas.

## Decisiones

- "Cobrado" es que entró algo de dinero, o que se cobró y se devolvió. Un tratamiento sin cobrar no resta, pero la pregunta sí sale al completarlo.
- El costo nunca pasa del que guardó el tratamiento ese día, porque la receta es la de hoy.
- El gasto lleva la fecha del tratamiento, para que quede en el mismo mes que su cobro.
- Si después cambia la receta del servicio, el pago ligado cubre el trabajo del mismo tipo que haya ahora. Si el tratamiento se borra y se captura otra vez, su pago pasa al nuevo.
- Al corregir la fecha de un tratamiento, su gasto se mueve con él, salvo que alguien le haya puesto otra fecha.
- Un pago de 0 vale como respuesta: esa vez no hubo que pagar.
- Las citas que la noche marca como hechas no preguntan. Van a la lista.

## Archivos

`lib/calc/outside-lines.ts`, `lib/calc/outside-work.ts`, `lib/calc/profit.ts`, `app/api/expenses/outside-work/`, `app/api/analytics/profit-analysis/route.ts`, `components/expenses/`, `hooks/use-outside-work.ts`, `app/treatments/page.tsx`, `app/expenses/page.tsx`, `components/dashboard/EarningsCard.tsx`, `components/dashboard/profitability/ProfitBridgeCard.tsx`, `lib/ai/snapshot/`, `app/api/treatments/treatment-links.ts`, `components/ai-assistant/use-reading-down.ts`, `app/treatments/calendar/components/MonthView.tsx`.

## Antes y después

Un tratamiento de $3,000 con un especialista de $2,000 que nadie anotó: antes la ganancia decía $3,000. Ahora dice $1,000, con el aviso de que falta anotar $2,000. Al anotarlo sigue diciendo $1,000, o lo que toque si se pagó otra cantidad.

## Cómo probarlo

1. Completa un tratamiento cuyo servicio tenga laboratorio o especialista. Sale la pregunta con el monto.
2. Contesta "Todavía no" y entra a Gastos. El aviso lo cuenta.
3. Anótalo desde la lista. El aviso baja, el gasto queda con la fecha del tratamiento y la Ganancia real no cambia si el monto es el mismo.
4. Borra ese gasto. Vuelve a la lista.

Textos nuevos: `expenses.outsideWork.*`, `dashboardComponents.earnings.sentenceWithOutside`, `dashboardComponents.earnings.missing.toWrite`, `dashboardComponents.profitBridge.spentWithOutside`.

Pruebas: `outside-lines.test.ts`, `outside-work/route.test.ts`, `OutsideWork.test.tsx`, `outside-question.test.tsx`, `use-reading-down.test.ts`.

## Riesgos y vuelta atrás

- Un trabajo que se pagó por adelantado sale como pendiente. Se contesta con 0, y no se vuelve a anotar el monto.
- Si el mismo día hay un pago que solo dice "Laboratorio", puede tomarse como el de ese trabajo y la pregunta no sale.
- El trabajo de otros se reconoce por el nombre y la categoría del insumo. Uno con un nombre raro no se resta ni se pregunta.
- Un pago de laboratorio que se escriba a mano en Gastos después de contestar la pregunta cuenta dos veces, como cualquier gasto escrito dos veces.
- Si dos personas contestan la misma pregunta en el mismo segundo con montos distintos, queda un solo gasto con el último.
- Para volver atrás basta revertir el merge. Los gastos ya anotados se quedan como gastos normales.
