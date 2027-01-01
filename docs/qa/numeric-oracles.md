# Numeric QA Oracles

Este documento define el contrato de QA para los numeros de Laralis Dental.

La regla central: ningun numero importante debe quedar validado solo porque "se ve en pantalla". Cada cifra critica debe tener una cadena comprobable:

```text
dato base -> formula -> API -> UI -> export -> decision de negocio
```

La fuente ejecutable vive en:

```text
docs/qa/numeric-oracles.json
```

Se valida con:

```text
npm --workspace @laralis/dental run qa:numeric
```

Para volver confiables los oraculos contra stage cuando hay datos acumulados:

```text
npm --workspace @laralis/dental run qa:stage:prepare
```

Ese comando resetea y re-siembra solo el dataset QA protegido por el ref stage, y luego ejecuta `qa:stage:assert`.

Modo estricto, util para CI cuando queramos bloquear gaps P0 abiertos:

```text
npm --workspace @laralis/dental run qa:numeric:strict
```

## Por que es P0

Los numeros de Laralis no son decorativos. Si un insumo no entra en el costo variable, el margen de contribucion queda inflado. Si el costo fijo por minuto se calcula mal, el precio sugerido, el punto de equilibrio, la utilidad y los objetivos comerciales quedan contaminados. Si marketing cuenta mal pacientes o ingresos, CPA, ROAS y ROI pueden empujar decisiones equivocadas.

Por eso el QA numerico debe cubrir toda la cadena, no solo dashboard.

## Niveles de prueba

### 1. Formula pura

Debe validar funciones sin UI ni base de datos:

- costo variable por receta de insumos;
- costo fijo mensual;
- minutos productivos;
- costo fijo por minuto;
- costo fijo asignado por servicio;
- precio sugerido;
- margen bruto;
- margen de contribucion;
- punto de equilibrio;
- utilidad operativa;
- CPA, ROAS, ROI;
- objetivos de ingresos, pacientes y tratamientos.

Archivos actuales:

- `apps/dental/tests/calc/integration.test.ts`
- `apps/dental/tests/qa/qa-oracles.test.ts`

### 2. API con dataset controlado

Debe validar que los endpoints calculan lo mismo que los oraculos:

- pacientes por fuente/campana;
- ingresos por campana;
- tratamientos por estado;
- pagos parciales y saldo pendiente;
- costos variables desde insumos;
- costos fijos planificados y reales;
- depreciacion de activos;
- gastos vinculados a presupuestos;
- filtros de fecha;
- dashboards y reportes agregados.

Archivos actuales:

- `apps/dental/cypress/e2e/stage/02-qa-business-oracles.cy.ts`
- `apps/dental/cypress/e2e/stage/10-fixed-costs-cost-per-minute.cy.ts`
- `apps/dental/cypress/e2e/stage/11-assets-depreciation.cy.ts`
- `apps/dental/cypress/e2e/stage/12-time-settings-simulations.cy.ts`
- `apps/dental/cypress/e2e/stage/13-expenses-budget-links.cy.ts`
- `apps/dental/cypress/e2e/stage/14-date-filters-coherence.cy.ts`
- `apps/dental/cypress/e2e/stage/19-reports-dashboard-oracles.cy.ts`

### 3. UI numerica

Debe validar que el usuario ve los mismos numeros que la API:

- cards de dashboard;
- reportes;
- tablas de pacientes/tratamientos;
- detalle del paciente;
- servicios y recetas;
- insumos;
- gastos;
- costos fijos;
- activos/depreciacion;
- marketing;
- simuladores;
- acciones sugeridas por Lara.

La UI no debe probar solo que aparece un texto como "Margen". Debe comparar importes concretos contra `docs/qa/oracles.json` o contra un calculo deterministico del spec.

### 4. Export numerico

Debe validar que los datos necesarios para recalcular sobreviven al export:

- insumos;
- recetas `service_supplies`;
- servicios;
- tratamientos;
- pagos;
- gastos;
- costos fijos;
- activos/depreciacion;
- campanas;
- fuentes;
- snapshots de costos si existen.

Archivo actual:

- `apps/dental/cypress/e2e/stage/32-data-portability-security-snapshots.cy.ts`

Brecha pendiente:

- `qa-087-export-real-import-roundtrip`: importar realmente en un workspace temporal y comprobar que los numeros restaurados siguen coincidiendo.

## Invariantes obligatorios

Estas invariantes deben mantenerse en pruebas nuevas:

- `service.variable_cost_cents` debe derivarse de la receta de insumos.
- Cambiar costo de un insumo debe afectar el costo variable de servicios nuevos o recalculados segun la regla de producto.
- Un tratamiento ya creado debe preservar snapshots de costo/precio cuando el producto requiera historico estable.
- `gross_profit = completed_revenue - completed_variable_cost`.
- `service_net_profit = completed_revenue - completed_variable_cost - allocated_fixed_cost`.
- `operating_profit` debe separar costo fijo planificado, costo fijo asignado y gasto real para no contar doble.
- `contribution_margin = price - variable_cost`.
- `break_even_units = ceil(fixed_costs / average_contribution_margin)`.
- `CPA = campaign_spend / attributed_patients`.
- `ROAS = attributed_revenue / campaign_spend`.
- Los filtros de fecha deben afectar numerador y denominador de la misma forma.
- Export e import no deben perder ningun insumo o relacion necesaria para recalcular margen.

## Regla de release

Para cambios que toquen precios, costos, insumos, servicios, tratamientos, pagos, gastos, marketing, dashboards, reportes, Lara o exports, no basta con smoke UI.

La puerta minima debe incluir:

```text
npm --workspace @laralis/dental run qa:oracles
npm --workspace @laralis/dental run test:e2e:stage:business
npm --workspace @laralis/dental run test:e2e:stage:reports
```

Puerta numerica recomendada para una rama que toca numeros o exports:

```text
npm --workspace @laralis/dental run qa:release:numeric
```

Si el cambio toca export/import:

```text
npm --workspace @laralis/dental run test:e2e:stage:exports
```

Si `test:e2e:stage:business` falla por conteos inesperados del dataset, la causa debe tratarse como stage sucio u oraculo roto. No se debe rebajar el oraculo para hacerlo pasar.

## Auditoria ejecutable

`qa:numeric` falla si:

- `docs/qa/numeric-oracles.json` no existe o no parsea;
- un metric group `covered` y `P0` no tiene assertions numericas;
- un metric group `covered` y `P0` no tiene evidencia de formula;
- un metric group `covered` y `P0` no tiene evidencia API;
- un metric group `covered` y `P0` no tiene evidencia UI ni export;
- un archivo de evidencia declarado no existe;
- un valor esperado no coincide con `docs/qa/oracles.json`, `docs/qa/dataset.json` o los valores `computed`.

El script genera:

```text
docs/qa/generated/numeric-oracle-report.md
```

El reporte puede quedar en `warn` cuando hay P0 planeados, por ejemplo objetivos de dinero/marketing todavia sin flujo estable. Eso es intencional: no debe bloquear fixes urgentes, pero debe dejar el gap visible.

## Inventario de numeros

Revisado el 2026-12-23. Dice que significa cada numero en palabras de consultorio, con que cuenta sale y en que archivo
se calcula. Las rutas son relativas a `apps/dental`. Si un numero aparece en dos pantallas, la columna "Donde" dice cual
es la unica cuenta que debe usarse.

### Reglas que valen para todos

- El dinero se guarda en centavos enteros. Se redondea una sola vez, al final de cada cuenta.
- Un tratamiento **cancelado** no cuenta en nada. Uno **reembolsado** deja ingreso cero y su costo es una perdida.
- **Cobrado** es lo que ya se pago de un tratamiento completado, nunca mas que su precio. **Facturado** es el precio
  completo del tratamiento, aunque falte pagarlo. Ingresos y ganancia real usan lo cobrado. Utilidad bruta, ticket,
  rentabilidad y pronostico usan lo facturado.
- El dinero de un tratamiento cuenta en la **fecha del tratamiento**, no en la del pago.
- Cada tratamiento guarda el precio y los costos del dia en que se hizo. Si despues cambia el precio de un insumo o de un
  servicio, los meses pasados no se mueven.
- Los dias, semanas, meses y anos se cortan con la hora de la Ciudad de Mexico (`lib/date-utils.ts`).
- `margin_pct` es **ganancia sobre el costo**, no margen sobre el precio. Con costo de $400 y 60%, el precio es $640 y la
  ganancia es 37.5% del precio.
- Un **promedio por dia** se divide entre los dias laborales que ya pasaron desde el primer tratamiento de la clinica,
  nunca entre menos dias que los que de verdad se trabajaron. El dia de hoy cuenta cuando ya se atendio a alguien.
- El **plan de costos** (renta, sueldos) cuenta por meses completos, desde el mes del primer registro hasta el mes en
  curso. Un mes que aun no empieza no tiene plan, y una cita cancelada no es un registro.
- "Todo el tiempo" empieza en el primer registro de la clinica.

### Panel, pestana Resumen

| Numero | Que significa | Cuenta | Donde |
| --- | --- | --- | --- |
| Ingresos | Dinero ya cobrado de los tratamientos hechos en esas fechas. Un pago cuenta en la fecha del tratamiento aunque llegue meses despues, y la tarjeta lo dice | Suma de lo cobrado de los completados sin reembolso | `lib/calc/metrics.ts` `collectedRevenueCents` |
| Gastos | Lo que se registro como gasto en esas fechas | Suma de `expenses.amount_cents` por fecha del gasto | `app/api/dashboard/expenses` |
| Pacientes atendidos | Personas distintas a las que se les hizo algo | Pacientes con al menos un completado | `lib/calc/patient-metrics.ts` |
| Nuevos | Personas que completaron su primer tratamiento en esas fechas. Quien agendo y no llego no cuenta | Primer tratamiento completado de cada paciente, hasta hoy | `lib/calc/patient-metrics.ts` `firstTreatmentDateByPatient` |
| Tratamientos hechos | Los que ya se completaron en esas fechas. Los agendados o sin cerrar van aparte, en la nota | Conteo sin cancelados | `app/api/dashboard/treatments` |
| Comparacion en % | Cuanto subio o bajo contra el periodo anterior, o contra el mismo del ano pasado | (actual - anterior) / anterior. Un periodo que va a la mitad se compara hasta hoy contra los mismos dias del otro: jueves, lunes a jueves contra lunes a jueves, y el 24, del 1 al 24 contra del 1 al 24. Un mes mas corto se corta en su ultimo dia. Ya terminado, entero contra entero. La etiqueta dice las fechas | `lib/calc/comparison.ts`, `lib/calc/metrics.ts` `compareValues` |
| Utilidad Bruta | Lo que queda de lo facturado despues de los materiales | Facturado - materiales | `lib/calc/profit.ts` |
| Ganancia del período | Cobros por fecha de tratamiento. Se muestra como estimada si hay citas pasadas abiertas o costos externos pendientes de verificar | Cobros de tratamientos completados menos gastos registrados menos la parte estimada de laboratorio y especialistas que sigue sin cubrir. Al proyectar el cierre de las citas se suman sus cobros y se restan sus propios costos externos | `lib/calc/profit.ts` |
| Laboratorio y especialistas sin anotar | Lo que se pago a otros por tratamientos completados que ya se cobraron, aunque se hayan reembolsado, y que no esta en Gastos | Por cada trabajo: costo de la receta, sin pasar del guardado en el tratamiento, menos el pago que le toca. Cada pago cubre un tratamiento, y otro solo si le alcanza para la mitad. Los meses suman lo mismo que el total | `lib/calc/outside-lines.ts` |
| Lo que todavia te deben | Lo que falta cobrar de lo que ya se hizo en esas fechas, lo mismo que en Tratamientos | Saldo de los completados sin reembolso. Lo que esta marcado como pagado con menos dinero anotado va aparte: facturado - cobrado - saldo | `lib/calc/treatment-payment.ts` `getOwedCents`, `lib/calc/profit.ts` `bridgeToRealProfit` |
| Utilidad Teorica | Lo que quedaria si se pagaran exactos los costos configurados | Facturado - materiales - costos fijos del plan - depreciacion desde la fecha de compra. Los fijos y la depreciacion se cuentan solo hasta hoy mientras el periodo no termina. Cada mes usa lo que costaba entonces cada costo fijo | `lib/calc/profit.ts`, `lib/calc/period.ts` `chargedCostsPeriod`, `lib/calc/fixed-costs.ts` `amountOfMonth` |
| Gastos registrados contra lo previsto | Diferencia entre todo lo que se registro como gasto y lo que costaron los materiales usados y los costos fijos del plan | Materiales + costos fijos del plan - gastos. Sin depreciacion, porque nadie la registra como gasto | `lib/calc/profit.ts` |
| Planeado vs Real | Los costos fijos configurados contra los gastos fijos registrados, por tipo de gasto | Plan de todos los meses que tocan las fechas, cada uno completo, contra los gastos que no son variables, ni compraron equipo, ni pagaron al laboratorio o a un especialista, ni son insumos (salvo que haya insumos en el plan). Un gasto en "Otros" cuyo concepto dice insumos tambien lo es. Lo ligado a un costo fijo siempre cuenta. Gastar menos solo cuenta como ahorro si las fechas cubren los meses completos y ya terminaron. El renglon sale del costo fijo vinculado, luego del tipo de gasto financiero, luego de los nombres | `lib/calc/planned-vs-actual.ts` |
| Ticket Promedio | Precio promedio de un tratamiento vendido | Facturado / completados sin reembolso | `lib/analytics.ts` `calculateKPIs` |
| Pacientes por dia | Promedio de visitas por dia de trabajo. Quien vino 5 dias cuenta 5 veces, y dos tratamientos el mismo dia son una visita. Es lo que se compara con los pacientes necesarios | Visitas / dias laborales transcurridos | `lib/calc/patient-metrics.ts` `countCompletedVisits`, `lib/analytics.ts` |
| Nuevos por dia | Promedio de personas nuevas por dia de trabajo | Pacientes nuevos / dias laborales transcurridos | `lib/analytics.ts`, `lib/calc/period.ts` |
| Costos variables y margen de contribucion | De cada $100 facturados, cuanto se va en materiales y cuanto queda | Materiales / facturado, con al menos 90 dias. 35% si no hubo tratamientos | `lib/calc/variable-cost-share.ts` |
| Meta mensual | El porcentaje mide cobros. Sin meta, el 100% equivale al punto de equilibrio previsto | El mayor entre punto de equilibrio y meta de cobros | `lib/calc/equilibrium.ts`, `components/dashboard/panel/monthly-goal.ts` |
| Meta de ganancia | La clínica fija cuánto quiere ganar después de costos. Los cobros se recalculan con los costos del mes | (Costos fijos con depreciación + ganancia deseada) / (1 - fracción variable), redondeado hacia arriba al centavo. Sin margen positivo no hay proyección | `lib/calc/profit-goal.ts` |
| Visitas que hacen falta por dia | Cuantas visitas por dia de trabajo cubren lo que falta del mes. Unas fechas ya terminadas no la muestran | Lo que falta / lo que deja una visita (precio de lo hecho entre visitas, menos materiales). Sin visitas contadas usa el precio por tratamiento, y con menos de 10 tratamientos los precios del catalogo | `lib/calc/visit-value.ts` |
| Dias laborables transcurridos | Dias de trabajo que ya pasaron, de los que habia para llegar a la meta | Segun los dias configurados, nunca menos que los trabajados. En el primer mes cuentan desde que abrio la clinica | `hooks/use-equilibrium.ts` |
| Dias para llegar a la meta | A este ritmo, cuantos dias de trabajo faltan | Lo que falta / cobrado por dia transcurrido | `lib/calc/equilibrium.ts` |
| Ingresos vs Gastos | Las mismas dos sumas, partidas por dia, semana, quincena o mes | Cada parte se recorta a las fechas elegidas | `lib/calc/buckets.ts` |
| Desglose de servicios | De que servicios vino el dinero cobrado | Cobrado por servicio. Los borrados van juntos | `lib/calc/service-breakdown.ts` |

### Panel, pestana Rentabilidad

| Numero | Que significa | Cuenta | Donde |
| --- | --- | --- | --- |
| Ganancia de los tratamientos | Lo que dejaron despues de materiales y del tiempo de sillon que usaron. No descuenta la renta de las horas sin pacientes | Facturado - materiales - minutos x costo por minuto guardado | `lib/calc/service-roi.ts` |
| Ventas | Tratamientos completados que no se devolvieron | Conteo | `lib/calc/service-roi.ts` |
| ROI | Cuanto se gano por cada $100 de costo | Ganancia / costo | `lib/calc/service-roi.ts` |
| Ganancia por venta y por hora | Lo mismo entre ventas, o entre horas de sillon | Ganancia / ventas, ganancia / minutos x 60 | `lib/calc/service-roi.ts` |
| Estrella, joya oculta, volumen, revisar | Si el servicio esta arriba o abajo de la mitad en ventas y en ganancia por venta | Contra la mediana de todos los servicios vendidos. Con menos de 5 ventas en el periodo no se clasifica ni se recomienda y dice Pocos datos. Los servicios borrados no se recomiendan | `lib/calc/service-roi.ts` `MIN_SALES_TO_CLASSIFY` |

### Panel, pestana Pacientes y Capacidad

| Numero | Que significa | Cuenta | Donde |
| --- | --- | --- | --- |
| Proximo mes y trimestre | Lo que se cobraria si los meses que vienen se parecen a los ultimos | Promedio de hasta 12 meses completos, sin el mes de apertura si fue a medias | `lib/calc/predictions.ts`, `lib/analytics.ts` |
| Al cierre del ano | Lo ya cobrado en el ano mas lo que falta, al promedio de los meses completos | Cobrado + promedio x (parte del mes que falta + meses que faltan). Hoy cuenta como dia que falta hasta el primer tratamiento completado | `lib/analytics.ts` |
| Flecha del pronostico | Si el ultimo mes completo cobro mas o menos que el anterior | Cobrado / dias del mes sin domingos, de los dos meses. Se mueve con 10% de diferencia | `lib/calc/predictions.ts` |
| Rango esperado y confianza | Que tan distintos han sido los meses entre si | Desviacion de los meses completos | `lib/calc/predictions.ts` |
| Servicios mas rentables | Los que dejan mas por cada peso de costo, solo si dejan algo | La misma ganancia de Rentabilidad | `lib/analytics.ts` |
| Servicios en declive | Los que se hacen menos en la segunda mitad del periodo | Tratamientos por dia abierto. Una semana sin nadie son vacaciones. Pide al menos 10 en la primera mitad, 25% menos y el doble de lo que explica el azar | `lib/calc/service-trend.ts` |
| Ingreso promedio por paciente | Lo que pago cada persona atendida en esas fechas, en promedio. Por el numero de pacientes atendidos da los Ingresos | Cobrado / pacientes | `lib/analytics.ts` |
| Tasa de repeticion | Cuantos de los atendidos vinieron mas de una vez | Pacientes con dos o mas completados / pacientes | `lib/analytics.ts` |
| Capacidad | Cuanto del tiempo productivo se ocupo con tratamientos | Minutos en tratamientos por dia / (horas por dia x porcentaje de productividad). Es el mismo tiempo que usa el costo por minuto | `lib/calc/capacity.ts` y `lib/analytics.ts` |

### Panel, pestana Marketing

| Numero | Que significa | Cuenta | Donde |
| --- | --- | --- | --- |
| CAC | Lo que costo en publicidad cada paciente nuevo | Gastos de marketing hasta hoy / pacientes nuevos | `lib/calc/marketing-summary.ts` |
| Tu promedio | Lo mismo, en todos los meses con publicidad anotada hasta el final del periodo. Compara si antes del periodo hay 5 pacientes nuevos en meses asi, y si el periodo no tiene pacientes nuevos en un mes sin publicidad | Gasto de esos meses / pacientes nuevos de esos meses | `lib/calc/cac-trend.ts`, `advertisedMonths` y `hasCACHistory` |
| Lo que paga un paciente en total | En promedio y en toda su historia, sin importar las fechas elegidas | Cobrado historico / pacientes atendidos | `lib/calc/marketing-summary.ts` |
| Tasa de conversion | De los que escribieron sin ser pacientes, cuantos vinieron despues | Contactos cuyo paciente, o alguien con su mismo telefono, completo un tratamiento. Registrarlo como paciente no basta. Un contacto viejo marcado como convertido sin decir que paciente es se queda como estaba. Sin contactos, registrados que vinieron | `lib/calc/lead-conversion.ts` |
| Regreso por cada peso, por campana | Cuanto pagaron sus pacientes nuevos por cada peso gastado en ella | Lo que pagaron en el periodo los pacientes que fueron nuevos en el periodo, contra los gastos de marketing ligados a la campana. Quien ya habia venido y regresa no cuenta. Sin gasto no hay ROI | `lib/calc/channel-roi.ts` |
| Sin campana | Publicidad que no se ligo a ninguna campana. Va en su propio renglon y suma en la inversion total, que asi da lo mismo que el gasto en publicidad del CAC | Gastos de marketing sin campana, o con una que ya no existe | `lib/calc/channel-roi.ts` |
| Regreso por cada peso, en total | Lo mismo de todas las campanas juntas | Solo las campanas que costaron. Lo que trajo una gratis suma en los ingresos pero no aqui, y la tarjeta dice con que montos se hizo la cuenta | `lib/calc/channel-roi.ts` `totalCampaigns` |
| Tendencia y proyeccion | Pacientes nuevos por dia, semana o mes, dentro de las fechas elegidas | La proyeccion solo mira meses completos | `lib/calc/acquisition-trend.ts` |
| Crecimiento de pacientes nuevos | Cuantos mas o menos que en el periodo anterior, o que en sus mismos dias mientras el periodo va a la mitad | (Nuevos - nuevos del anterior) / nuevos del anterior. N/D en Todo el tiempo, sin nuevos en el anterior o con menos de 5 entre los dos | `lib/calc/acquisition-trend.ts` `newPatientGrowth` |

Que es un gasto de marketing se decide en un solo lugar: `createMarketingExpenseFilter` en `lib/calc/marketing.ts`. Un gasto que se quedo en "Otros" cuenta si su concepto dice marketing, publicidad o anuncio.

### Punto de equilibrio, tiempo y costos

| Numero | Que significa | Cuenta | Donde |
| --- | --- | --- | --- |
| Punto de equilibrio | Lo que hay que cobrar al mes para no perder | (costos fijos + depreciacion) / (1 - % de materiales). En el panel, un periodo pasado usa lo que costaba entonces cada costo fijo | `lib/calc/equilibrium.ts`, `lib/calc/fixed-costs.ts` `amountOfMonth` |
| Costo por minuto | Lo que cuesta tener abierto el consultorio un minuto de trabajo | (costos fijos + depreciacion) / (dias x horas x 60 x productividad) | `app/api/time/cost-per-minute`, `lib/calc/time-settings.ts` |
| Depreciacion mensual | Lo que se desgasta el equipo cada mes | Precio / meses de vida util. Sin meses suma cero | `lib/calc/depreciacion.ts` |
| Costo fijo mensual | Cuanto pesa al mes un pago, sea semanal, quincenal o anual | Cada pago x los pagos de doce meses / 12. La semana son 52 pagos, la quincena 24 y el trimestre 4. Lara usa la misma cuenta | `lib/calc/fixed-costs.ts` `toMonthlyCents` |

### Servicios, insumos, tratamientos, pacientes y gastos

| Numero | Que significa | Cuenta | Donde |
| --- | --- | --- | --- |
| Costo por porcion | Lo que cuesta usar una porcion de un insumo | Precio del paquete / porciones. En pantalla se ve al centavo, la receta usa el valor exacto | `lib/calc/variable.ts` |
| Costo del servicio | Materiales mas tiempo de sillon | Suma de la receta + minutos x costo por minuto | `app/api/services`, `lib/calc/tarifa.ts` |
| Margen del servicio | Ganancia sobre el costo, con el precio que paga el paciente | (precio - costo) / costo | `app/services/components/ServicesTable.tsx` |
| Precio sugerido | El mismo que propone el formulario, para volver a ganar el porcentaje guardado. Sale si se pierde, si queda poco o si ya no llega a ese porcentaje | Costo x (1 + porcentaje), a $50. Si queda abajo del costo, el precio exacto | `app/services/components/service-row.ts` |
| Te queda | Lo que queda de un servicio despues de lo que cuesta. En ambar si es menos del 10% del costo, en rojo si se pierde | Precio - costo | `app/services/components/ServicePricePopover.tsx` |
| Precio propuesto en Tratamientos | Solo para un servicio sin precio, igual que en Servicios | Costo + 40%, a $50 | `app/treatments/treatment-form-values.ts` |
| Ganancia de un tratamiento | Solo de los ya hechos, y de los devueltos lo que costaron. Sin costo guardado no se inventa | Precio - costo guardado | `app/treatments/treatment-profit.ts` |
| Citas sin cerrar | Citas de dias anteriores a hoy que siguen pendientes, de toda la clinica | Conteo de pendientes, sin canceladas ni devueltas | `convex/treatmentList.ts` `openPastAppointments` |
| Ha pagado | Lo que ha pagado un paciente por lo ya hecho. Los anticipos de citas van aparte | Cobrado de completados sin reembolso | `lib/patients/patient-activity.ts` |
| Facturado y Precio Promedio de Tratamientos | Lo facturado de la lista filtrada | Completados sin reembolso | `convex/treatmentList.ts` |
| Saldo pendiente | Lo que falta cobrar | Saldo guardado en cada tratamiento, sin cancelados ni reembolsados | `lib/calc/treatment-payment.ts` |
| Facturado de un paciente | Precio de lo que se le ha hecho, pagado o no. Igual en la lista, los detalles y la ficha | Suma de completados | `app/patients/page.tsx`, `app/patients/[id]/page.tsx` |
| Total gastado y contra el plan | Suma de la lista de gastos, y gastos fijos contra el plan de esas fechas | Igual que Planeado vs Real | `app/api/expenses/stats` |

### Como volver a comprobarlos

La cuenta independiente se hace leyendo los registros crudos, sin usar codigo de la app, y comparando contra cada API en
varios rangos: un mes, un ano, todo el tiempo, y uno que cruce dos meses y dos anos. En cada numero que se suma, las
partes deben dar el entero al centavo. Conviene repetirlo con clinicas inventadas al azar y con otra fecha de "hoy": el dia 1,
el ultimo dia del ano, y una clinica que acaba de abrir. Las pruebas de `lib/calc` cubren cada caso raro con un ejemplo.

`cypress/e2e/stage/19-reports-dashboard-oracles.cy.ts` y la 21 comprueban en la app, con la clinica ficticia, que un pago
parcial cuenta en los ingresos. La 19 comprueba tambien que los pacientes por dia son visitas entre dias trabajados. En
`docs/qa/oracles.json` ese ingreso es `cashCollectedCents`. `completedRevenueCents` es solo lo que ya se pago completo.
