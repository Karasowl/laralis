# Decisiones de la zona de costos

- Tarea: TASK-20261224-debug-decisions, dentro de TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-gtjca1`, que sale de `debug/union-2026-12-23`
- Viene de: [Depuración de la zona de costos](2026-12-23-debug-costos.md), apartado "Decisiones para Ismael"

Todos los ejemplos son inventados. Los números entre paréntesis son los de esa bitácora.

## Contexto

La depuración de costos arregló lo que estaba mal y anotó 30 casos con dos respuestas razonables. Por ejemplo, si subir la renta en diciembre debe
cambiar noviembre. Ismael los contestó el 24 de diciembre de 2026 y pidió que entraran en esta versión. Aquí están los de insumos, servicios,
precios, activos, costos fijos, gastos, tiempo y la guía de configuración.

## Problema

Cada caso tenía una consecuencia para la persona:

- Dos precios para el mismo servicio, según la ventana con que se creaba.
- Avisos de presupuesto por comprar un equipo o por pagar la renta el día 1.
- Meses pasados que cambiaban al subir un costo hoy.
- Descuentos puestos a mano que se perdían al aplicar uno general.
- Un inventario que decía "Sin stock" de lo que nadie había contado.

## Causa

Casi todos venían de lo mismo: la app guardaba solo el último valor y no de dónde salió. Un costo fijo no sabía desde cuándo aplicaba, un
descuento no sabía si era de ese servicio o de todos, y un insumo en 0 no sabía si se acabó o si nunca se contó. La solución fue guardar ese dato
de ahora en adelante y leer lo viejo como siempre.

## Regla para lo que ya existía

**Nada guardado se reescribe.** Todos los campos nuevos son opcionales y su ausencia significa "como antes". Con los servicios, costos y activos de
la clínica de prueba, el costo por minuto, los precios, los gastos y el punto de equilibrio salieron idénticos antes y después.

## Qué cambió

### 1. El mismo precio por los dos caminos (1 y 2)

- **Antes:** el formulario proponía 30% y centavos exactos, y el asistente rápido 60% y múltiplos de $50.
- **Ahora:** los dos proponen 40% sobre el costo, en múltiplos de $50. Un costo de $500 propone $700, y uno de $343.20 propone $500.
- El múltiplo es el más cercano, como se decidió (7). Con costos chicos puede quedar por debajo: uno de $52 propone $50, y la ventana lo avisa en rojo.
- La persona puede escribir otro precio, también en el asistente, que antes no dejaba. Abrir y guardar un servicio viejo no mueve su precio.
- **Dónde:** `proposedPriceCents` en `lib/calc/tarifa.ts`.

### 2. Comprar equipo no cuenta contra el plan del mes (20)

- **Antes:** un autoclave de $45,000 disparaba el aviso de presupuesto, aunque su desgaste ya está en los costos fijos.
- **Ahora:** sigue en el total gastado y sale de la comparación con el plan.
- **Dónde:** `countsAgainstPlan` en `lib/calc/planned-vs-actual.ts`.

### 3. El plan es el de todo el mes (12)

- **Antes:** el plan se repartía por días. Pagar la renta de $10,000 el 1 de diciembre decía que ibas 3,000% por encima del presupuesto.
- **Ahora:** un gasto se compara con el plan completo de su mes, y el aviso sale solo cuando de verdad se pasó.
- `plannedCostsOf(costs, period)` es la única función para el aviso, la tarjeta de Gastos y el panel.
- **Dónde:** `lib/calc/planned-vs-actual.ts`, `app/api/expenses/alerts` y `app/api/expenses/stats`.

### 4. Cambiar un precio pide permiso

- El precio, el recargo y el descuento de un servicio piden "Definir precios" (`services.set_prices`), uno por uno y en el descuento general. Quien
  no lo tiene ve el precio, lee por qué no puede moverlo y edita lo demás.
- Un servicio nuevo de alguien sin ese permiso nace con el precio propuesto.
- **Dónde:** `app/api/services/price-permission.ts`, `service-input.ts` y `service-store.ts`.

### 5. Equipo por comprar y equipo que ya cumplió (3 y 26)

- **Antes:** un sillón con fecha de compra en marzo ya sumaba en diciembre.
- **Ahora:** suma desde el mes de su compra, y su renglón dice cuánto y desde cuándo. El que terminó su vida útil sigue sumando, con un aviso para
  revisar si todavía se usa.
- **Dónde:** `assetStage` y `calculateTotalMonthlyDepreciation` en `lib/calc/depreciacion.ts`. El panel, el punto de equilibrio y Lara lo toman de ahí.

### 6. Un costo fijo recuerda desde cuándo y cada cuánto (27)

- **Antes:** subir la renta de $10,000 a $12,000 en diciembre cambiaba también noviembre. Un seguro anual de $10,000 se abría como $833.33 al mes.
- **Ahora:** el formulario pregunta "Aplica desde" y guarda lo que costaba antes. El seguro abre con su recibo de $10,000 y su frecuencia anual.
- No acepta meses futuros, porque `amount_cents` tiene que seguir siendo lo que cuesta hoy.
- **Dónde:** `lib/calc/fixed-costs.ts`. `fixedCostsOfMonth(costs, 'YYYY-MM')` dice los costos fijos de un mes, cada uno con lo que costaba entonces.

### 7. La quincena son 24 pagos al año (15)

- **Antes:** $5,000 por quincena sumaban $10,833.33 al mes.
- **Ahora:** suman $10,000. Lo ya guardado no cambia hasta que alguien vuelva a escribir el monto.

### 8. Avisos en Tiempo (16 y 17)

- **Antes:** se podía escribir 26 días al mes y marcar solo lunes, miércoles y viernes sin que nada lo dijera. La productividad pedía entre 50 y
  95%, y una clínica que empieza no podía poner la suya.
- **Ahora:** avisa cuando los días marcados suman otra cosa, sin mover el número. Hasta dos días de diferencia no avisa, por el largo del mes y los
  feriados. La productividad acepta de 10 a 100% y avisa fuera de 50 a 95%.
- **Dónde:** `markedDaysThatDiffer` e `isUnusualProductivity` en `lib/calc/time-settings.ts`.

### 9. El descuento general respeta los puestos a mano (9 y 25)

- **Antes:** aplicar 10% a todos le quitaba a la extracción su descuento de $150.
- **Ahora:** se queda como estaba. La ventana abre lista para poner uno y dice a cuántos servicios cambia y cuántos conservan el suyo. Quitarlos todos
  se elige a propósito.
- La ruta también lo protege, por si alguien puso un descuento a mano mientras la ventana estaba abierta. Sacar un servicio del descuento general
  pide "Definir precios", igual que cambiar el descuento.
- **Dónde:** `hasOwnDiscount` y `applyDiscountToAll`, y la ventana `BulkDiscountModal.tsx`.

### 10. Un precio no puede ser menor que su descuento (23)

- **Antes:** un servicio con $150 de descuento y precio de $100 cobraba $0.00.
- **Ahora:** no se guarda, y el mensaje sale junto al precio. Un servicio que ya quedó así se sigue leyendo y editando. Solo al tocar su precio pide
  uno mayor.

### 11. La receta cambió mientras la editabas (28)

- **Antes:** si dos personas editaban la misma receta, la segunda borraba lo de la primera sin saberlo.
- **Ahora:** la ventana dice qué cambió, enseña la receta nueva con lo que escribiste y pide volver a guardar. Vale en Editar servicio y en Gestionar
  insumos.
- **Dónde:** `components/pricing/recipe.ts`. La ruta responde 409 con `recipe_changed`.

### 12. Reactivar un gasto recurrente (14 y 19)

- **Antes:** un gasto del 15 de agosto, cancelado y reactivado en diciembre, creaba los pagos de los meses en que estuvo parado.
- **Ahora:** sigue desde la próxima fecha, el 15 de enero. Uno nuevo con fecha pasada sí crea sus meses, como siempre.
- Al cambiar el monto, la ventana avisa que también corrige el primer pago, con su fecha.
- **Dónde:** `dueDateAfterEdit` en `app/api/expenses/recurrence.ts`.

### 13. Una compra repetida suma cuando llega (6 y 21)

- **Antes:** "2 cajas de guantes cada mes" se repetía como gasto y nadie sabía si el inventario debía subir. Un insumo recién creado decía "Sin
  stock" y daba alertas.
- **Ahora:** el renglón dice "Aún no suma al inventario: falta confirmar que llegó" y su menú tiene "Confirmar que llegó". Lo que nadie contó dice
  "Sin contar" y no da alertas, hasta que alguien escriba una cantidad, aunque sea 0, o registre una compra.
- **Dónde:** `app/api/expenses/[id]/arrival/route.ts`, `convex/recurringExpenses.ts` y `stockStatus` en `app/supplies/components/supply-row.ts`.

### 14. Sin insumos y sin equipo propio (5 y 30)

- **Antes:** no se podía crear una consulta de valoración sin un insumo, y la guía no dejaba seguir a quien renta todo su equipo.
- **Ahora:** el servicio se crea y solo se recuerda que se pueden agregar insumos. En la guía, el botón "No tengo equipo propio" deja seguir, y el
  paso de insumos se sugiere sin detener a nadie.
- **Dónde:** `app/api/setup/equipment/route.ts`, `app/setup/components/StepPanel.tsx` y `lib/requirements/validators.ts`.

### 15. El equipo y su gasto (13 y 18)

- **Antes:** borrar el gasto de un autoclave dejaba el equipo en Activos sin decirlo, y borrar el equipo dejaba el gasto con un enlace roto.
- **Ahora:** la ventana del gasto avisa que el equipo sigue en Activos. Al borrar el equipo, el gasto pierde el enlace y conserva una marca. Sin ella,
  los $45,000 entrarían en la comparación con el plan de su mes y se rompería la decisión 2.
- **Dónde:** `app/api/assets/[id]/route.ts` y `app/expenses/components/ExpenseForm.tsx`.

### 16. Gestionar categorías en Activos y Costos fijos (22)

- **Antes:** una categoría creada con un error, "Moviliario", se quedaba para siempre.
- **Ahora:** las dos pantallas tienen el botón "Gestionar Categorías" de Servicios. Al renombrar una, sus registros la siguen. Al eliminarla pasan a
  "Otros". Las que trae Laralis no se tocan.
- La categoría creada desde un selector con su ventana ya cerrada solo fallaba en Insumos: la respuesta tardía cambiaba la categoría de otro insumo
  abierto después. Corregido.
- **Dónde:** `app/services/components/ManageCategories.tsx` y `app/api/categories/category-store.ts`.

## Campos nuevos en Convex

No hay tablas nuevas. El respaldo, la exportación, la restauración y el borrado de clínica copian el renglón completo, así que ya los llevan.

| Tabla | Campo | Tipo | Quién lo escribe |
|---|---|---|---|
| `fixed_costs` | `frequency` | `monthly`, `weekly`, `biweekly`, `quarterly` o `yearly` | POST y PUT de `/api/fixed-costs` |
| `fixed_costs` | `payment_cents` | entero, lo que se paga cada vez | POST y PUT de `/api/fixed-costs` |
| `fixed_costs` | `effective_from` | `YYYY-MM`, o nulo si es desde siempre | POST y PUT de `/api/fixed-costs` |
| `fixed_costs` | `previous_amounts` | lista de `{ from, amount_cents }` | POST y PUT de `/api/fixed-costs` |
| `services` | `discount_is_general` | sí o no | PUT de `/api/services/[id]`, cuando cambia el descuento |
| `expenses` | `arrival_pending` | sí o no | `convex/recurringExpenses.ts`, PUT de `/api/expenses/[id]` y POST de `/api/expenses/[id]/arrival` |
| `expenses` | `bought_asset` | sí | DELETE de `/api/assets/[id]` |
| `supplies` | `stock_counted` | sí | POST y PUT de `/api/supplies`, cuando llega una cantidad |
| `clinics` | `no_own_equipment` | sí | POST de `/api/setup/equipment` |

`amount_cents` de un costo fijo sigue siendo lo que cuesta al mes hoy. Lo que sume "hoy" no necesita ningún cambio.

## Archivos principales

- **Cuentas:** en `lib/calc`, `tarifa.ts`, `planned-vs-actual.ts`, `fixed-costs.ts` (nuevo), `depreciacion.ts` y `time-settings.ts`
- **Servicios:** `app/api/services`, `app/services/components`, `components/pricing` y `components/services`
- **Gastos e insumos:** `app/api/expenses`, `app/expenses`, `app/api/supplies`, `app/supplies` y `convex/recurringExpenses.ts`
- **Activos, costos fijos y categorías:** `app/api/assets`, `app/assets`, `app/api/fixed-costs`, `app/fixed-costs` y `app/api/categories`
- **Tiempo y guía:** `app/time`, `app/setup`, `app/api/setup/equipment` y `lib/requirements`
- **Textos:** `messages/es.json`, `messages/en.json`, `messages/expenses.es.json` y `messages/expenses.en.json`

## Cómo probar

Con `npm run dev:cloud` y la clínica QA Dental Norte, que está vacía:

1. **Precio:** crea un servicio de 45 minutos en Servicios y otro igual desde Tratamientos, con el asistente. Los dos proponen lo mismo.
2. **Renta:** agrega una de $10,000. Súbela a $12,000 y deja "diciembre de 2026" en Aplica desde. En Gastos, noviembre compara con $10,000 y diciembre
   con $12,000.
3. **Seguro:** agrega uno anual de $10,000 y vuelve a abrirlo. Dice $10,000 y Anual.
4. **Equipo:** registra un gasto de $45,000 que cree un activo. El total gastado sube y la variación no. Edítalo, bórralo y borra el equipo.
5. **Permiso:** entra como `qa-admin@laralis.test` y edita un servicio. El nombre se guarda y el precio no se deja mover.
6. **Descuento general:** con un servicio que tenga el suyo, aplica 10% a todos. El suyo se queda.

Pruebas de la zona, desde `apps/dental`:

```bash
npx vitest run app/api/services app/api/supplies app/api/assets app/api/fixed-costs app/api/expenses app/api/categories app/api/setup \
  app/api/settings/time app/services app/expenses app/supplies app/fixed-costs app/assets app/time app/setup \
  components/pricing components/services lib/requirements lib/calc convex --coverage.enabled=false
```

## Riesgos y cómo volver atrás

- **Convex va primero.** `convex/recurringExpenses.ts` marca las compras repetidas que esperan confirmación. Sin publicarlo, esas compras se quedan
  como hasta hoy: no suman ni avisan.
- **Los administradores dejan de cambiar precios** hasta que la persona dueña les encienda "Definir precios" en Equipo.
- **Un insumo en 0 sin ninguna compra pasa a "Sin contar"** y deja de avisar, también si de verdad se acabó. Escribirle 0 lo arregla.
- **Un descuento general de antes cuenta como puesto a mano**, porque no lleva la marca. Se quitan todos y se vuelve a poner.
- **Un sueldo quincenal de antes** sigue en 26 pagos hasta que alguien vuelva a escribir su monto.
- **Volver atrás:** cada decisión es un commit y se puede revertir sola. La versión anterior ignora los campos nuevos.

## Sigue

En TASK-20261224-debug-decisions:

- El panel ya usa estas cuentas en su rama. Dos pruebas suyas, `app/api/analytics/planned-vs-actual/route.test.ts` y
  `app/api/dashboard/supplies/route.test.ts`, fallan solo en esta rama. Con las dos ramas juntas pasan.
- Lo que se le dicta a Lara todavía cuenta 26 quincenas al año y no guarda cada cuánto se paga un costo fijo: `lib/ai/entry/save.ts`.
- Corregir o borrar una compra mueve el inventario y después guarda el gasto. Si se corta en medio y la persona repite, el inventario se mueve dos
  veces. Ya pasaba antes de estos cambios: `app/api/expenses/expense-records.ts`. Crear una compra y confirmar que llegó sí se pueden repetir.
- Descontar insumos al completar un tratamiento (10) es una función aparte y no entró.
