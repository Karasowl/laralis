# Depuración de los números de Laralis

- Fecha: 2026-12-23
- Zona: `calculo` (fórmulas, panel, reportes, punto de equilibrio y costo por minuto)
- PR: ninguno. Los cambios quedan en la rama para revisión
- Tarea relacionada: TASK-20261223-convex-only-gaps (dos de sus preguntas siguen abiertas, ver el final)

## Contexto

El encargo fue que cada número que enseña Laralis sea correcto y signifique lo que dice su etiqueta. Todos los ejemplos
de este documento son inventados o salen de las clínicas ficticias del entorno de pruebas.

## Cómo se trabajó

1. **Inventario.** Se hizo una lista de los números de la app: qué significan, con qué cuenta salen y dónde se calculan.
   Quedó en `docs/qa/numeric-oracles.md`.
2. **Cuenta independiente.** Un programa aparte lee los registros crudos, sin usar código de la app, y calcula 45
   números. Se comparan con lo que responde cada ruta en varios rangos: un mes, un año, todo el tiempo, y uno que cruza
   dos meses y dos años.
3. **Uso de la app.** Cada arreglo se volvió a ver en pantalla, en español y en inglés.
4. **Pasadas repetidas.** Al terminar una ronda de arreglos se buscó de nuevo sobre el código ya corregido, porque varios
   arreglos traían su propio error. Fueron cuatro pasadas completas. Lo que encontraron está corregido aquí, y lo que no
   se arregló está en "Para después".
5. **Clínicas al azar.** Un comparador inventa clínicas con datos raros (reembolsos, pagos parciales, servicios borrados,
   activos sin meses, años mal escritos, 29 de febrero) y compara las rutas reales contra la cuenta independiente.

En cada caso de cálculo se escribió primero una prueba que fallaba.

## Errores corregidos

### Ingresos, gastos y ganancias

**1. Lo reembolsado contaba como dinero ganado.**
Se veía: un tratamiento de $1,000 devuelto seguía sumando $1,000 a los ingresos, al ticket y a la rentabilidad.
Causa: cada ruta sumaba el precio sin mirar el reembolso.
Cambió: hay una sola regla en `lib/calc/metrics.ts`. Reembolsado es ingreso cero, y su costo es pérdida.
Pruebas: `metrics.test.ts`, `service-roi.test.ts`. Commits 3db3e7b, 1c15335.

**2. Un mes vacío enseñaba los tratamientos de toda la historia.**
Se veía: diciembre sin citas y la tarjeta decía 32 tratamientos.
Causa: si el mes daba cero, el panel pedía la lista completa y mostraba ese total.
Cambió: cero es cero. Prueba: `use-dashboard.test.ts`. Commit 018c673.

**3. Una respuesta lenta se convertía en $0.00.**
Se veía: con mala señal, "Ingresos del mes $0.00" y "-100% contra el periodo anterior", sin ningún aviso. También podían
quedarse en pantalla los números de las fechas anteriores.
Causa: una petición que tarda más de 8 segundos regresa vacía, y vacío se leía como cero.
Cambió: el panel y el punto de equilibrio piden otra vez lo que faltó, avisan si no cargó, no comparan contra algo que
falta, y solo la última petición puede escribir en pantalla. Pruebas: `use-dashboard.test.ts`, `use-equilibrium.test.ts`,
`use-analytics-query.test.ts`. Commits 5ff5627, d25b861, b8905f1, 8d689bd, 63a1139, 8f16edf, ad58fba, 8542e72.

**4. La misma pantalla decía dos ingresos del mismo mes.**
Se veía: después de cinco minutos, "Ingresos del mes $1,100" y a un lado "Cobros $300".
Causa: la recarga automática solo actualizaba la mitad de las tarjetas.
Cambió: todas se recargan juntas (`hooks/use-analytics-query.ts`). Commit 8d689bd.

**5. Desde las seis de la tarde el panel ya estaba en mañana.**
Se veía: a las 18:30 del último día del mes, el panel abría el mes siguiente en ceros.
Causa: el servidor usa la hora universal, seis horas adelante de México.
Cambió: todo se corta con la hora de la Ciudad de México. Con la página abierta desde ayer, "Hoy", "Este mes" y "Este año"
cambian solos a medianoche. Pruebas: `date-utils.test.ts`, `use-date-filter.test.ts`. Commits 37277d2, 8cd8ff7, a646615.

**6. El crecimiento comparaba periodos distintos.**
Se veía: el trimestre se comparaba con 92 días que empezaban a la mitad de un mes, y febrero con parte de marzo.
Causa: se restaban días en lugar de meses.
Cambió: meses, trimestres y años completos contra completos, febrero contra febrero, y "Todo el tiempo" ya no se compara
con algo que no existe. Contra el mismo mes de hace un año decía "vs año anterior", ahora dice qué compara. Pruebas:
`metrics.test.ts`, `use-date-filter.test.ts`. Commits a427dac, 1b53491, 24e7a57, ee93ef4.

**7. "Gastaste MENOS de lo planeado" con una cantidad que no cuadraba.**
Se veía: el texto decía una cifra distinta a la resta de los dos montos que estaban junto a él, y a veces lo contrario que la
tarjeta vecina.
Causa: la resta traía dentro lo facturado que aún no se cobra, y la depreciación, que nadie registra como gasto.
Cambió: compara todos los gastos registrados contra los materiales usados y los costos fijos del plan, y cada tarjeta dice qué
incluye. En "Hoy" o "Esta semana", el día que se paga la renta ya no pide subir precios. Prueba: `profit.test.ts`.
Commits 979b30f, 12f447b, db62e79, 64d58aa, 3b1a9e1.

**8. La ganancia planeada de "Todo el tiempo" era una pérdida enorme.**
Se veía: una clínica que abrió hace tres meses cargaba con la renta desde 2020, y el año en curso con la de los meses que
faltan.
Causa: el plan se multiplicaba por todos los días del rango.
Cambió: cuenta desde el mes del primer registro hasta el mes en curso, y la depreciación desde el día de la compra. Un
gasto con el año mal escrito (0026) o una cita cancelada ya no mueven ese inicio. Prueba: `period.test.ts`.
Commits dc56e25, 24e7a57, 05015c2, bb26f0a, fd2a0ee.

**9. La nómina aparecía como nunca pagada.**
Se veía: "Asistente $9,000 -> $0" y abajo "Nómina $0 -> $9,000", cuando se había pagado justo lo planeado.
Causa: el plan se agrupaba por el nombre del costo y el gasto por su categoría.
Cambió: los dos se agrupan por tipo de gasto, en los dos idiomas. Primero manda el costo fijo que la persona vinculó al gasto,
luego el "Tipo de gasto financiero" que eligió, y al final los nombres. El formulario pedía los dos primeros y nadie los
leía. El Seguro Social va con la nómina, y "papeleria" y "Papelería" son el mismo renglón. Prueba:
`planned-vs-actual.test.ts`. Commits c9fd861, 8ddc44f, 993b56c, de29ca1, 8c2066c, aa02d47.

**10. La gráfica y el pastel no sumaban lo mismo que las tarjetas.**
Se veía: la primera y la última semana enseñaban días fuera de las fechas, y al pastel le faltaban los tratamientos de
servicios borrados. El pastel decía "Facturación" y sumaba lo cobrado.
Cambió: cada parte se recorta a las fechas, los servicios borrados van en su propia rebanada, y dice "Ingresos". Al volver a
"Día" la gráfica ya no se queda en semanas. Pruebas: `buckets.test.ts`, `service-breakdown.test.ts`.
Commits 6584532, 1614d39, b8905f1, 3e2ae9d.

**11. Un reembolso salía en la actividad reciente como tratamiento completado.**
Cambió: dice que fue un reembolso, con su fecha y en negativo. Lo cancelado ya no enseña un precio. También se tradujo.
Commits f2522e6, dcf8acf.

**12. Las pérdidas se escribían `$-46,800.00`.** Ahora `-$46,800.00`, y un cero nunca lleva signo. Prueba: `money.test.ts`.
Commits ad82570, 993b56c.

### Promedios por día, capacidad y pacientes

**13. A principio de mes la clínica parecía vacía.**
Se veía: el día 8, con la agenda llena, "0.8 pacientes por día" y capacidad de 20%.
Causa: se dividía entre los días de todo el mes, también los que no han llegado.
Cambió: se divide entre los días laborales que ya pasaron desde el primer tratamiento, nunca entre menos de los que se
trabajaron, y el día de hoy cuenta cuando ya se atendió a alguien. Sin eso, cada mañana bajaban los promedios. Pruebas:
`period.test.ts`, `analytics.test.ts`. Commits a4babca, 2b968f1, 63a1139, 4b640fb, fd2a0ee, 13f9341.

**14. Una cita futura ya era un paciente nuevo del mes.**
Cambió: cuenta cuando llega su día. La regla vive en un solo lugar, antes había seis copias. Prueba:
`patient-metrics.test.ts`. Commits 7fc54a6, 1a0e51c.

**15. "Pacientes activos" incluía citas canceladas y futuras.** Ahora son los atendidos en los últimos 90 días.
Commit 7fc54a6.

**16. Servicios "en declive" que no bajaban.**
Se veía: un servicio que se hace todos los martes y viernes salía en declive tres meses de cada cuatro, y todos después de
cerrar por Navidad. En una clínica estable de cuatro pacientes al día había un aviso siete meses de cada diez.
Causa: se comparaban mitades con distinto número de días, y con pocos tratamientos la diferencia es puro azar.
Cambió: mitades iguales, ritmo por día en que se abrió, una semana sin nadie son vacaciones, y la baja debe ser del doble de lo
que explica el azar. Prueba: `service-trend.test.ts`. Commits a4babca, 5baa2cd, 8add9e5, 01b1764, 12467ef.

### Pronósticos

**17. El pronóstico cambiaba al mover el filtro y contaba citas canceladas.**
Se veía: con "Este mes" un pronóstico y con "Mes pasado" otro. El mes en curso, a medias, parecía una caída. En diciembre
el cierre del año era un solo mes del año siguiente.
Cambió: usa los meses completos con ingreso real, sin el medio mes en que abrió la clínica. El cierre del año suma a lo ya
ganado solo los días que faltan, así que la noche del 31 de diciembre es lo que se ganó. La flecha compara lo que se factura
por cada día que se podía abrir, porque febrero tiene menos. Pruebas: `predictions.test.ts`, `analytics.test.ts`.
Commits 6f65e1e, 221d4f6, a5b198d, 2b968f1, fd2a0ee, 13f9341, 12467ef.

**18. "Confianza 70%" con meses muy distintos entre sí.**
Se veía: meses de $800 y de $12,300, y un rango donde solo había caído uno de doce.
Cambió: el rango y la confianza salen de qué tan distintos han sido los meses. Commit 5d11ba4.

### Rentabilidad

**19. Los servicios borrados desaparecían del total, y uno que perdía dinero podía ser "Estrella".**
Cambió: los borrados van en una fila que no se recomienda. Un servicio con pérdida, o que solo tuvo reembolsos, va a
"Revisar". "Más rentables" solo enseña los que dejan dinero. Prueba: `service-roi.test.ts`.
Commits 377b291, 463fa9c, cc131e8, 804b26e, 3633d1b.

### Marketing

**20. Conseguir un paciente parecía más barato de lo que era.**
Causa: los gastos de Publicidad, Promociones y Eventos no se sumaban.
Cambió: una sola regla decide qué es marketing, con la categoría que la persona ve y solo entre las de su clínica. Un gasto
con fecha futura aún no cuenta. Pruebas: `marketing.test.ts`, `marketing-summary.test.ts`.
Commits ec30b9f, bd1d278, 942fa23, 423f178.

**21. El valor de vida era el ingreso del mes.** Ahora es lo que ha pagado un paciente en toda su historia. Commit ec30b9f.

**22. La gráfica del costo por paciente estaba casi siempre en cero.**
Causa: dividía el gasto de un día entre los pacientes de ese mismo día.
Cambió: cada punto es lo acumulado y termina en el mismo número que la tarjeta. Se compara con el promedio histórico de la
clínica, antes se llamaba "objetivo" y nadie había puesto uno. El aviso ya no pide recortar publicidad a principio de mes,
cuando lo normal es que el costo salga alto. Prueba: `cac-trend.test.ts`.
Commits bcf4c8f, 5abe03e, 281c2e8, 74cfe8f, ee93ef4, 9ed3430, 3c52f7e.

**23. Una campaña pagaba el dinero de otra.**
Se veía: la suma de lo invertido por campaña era mayor, o menor, que lo gastado.
Cambió: lo que tiene campaña es de esa campaña. Lo que no, se reparte entre las que no tienen gasto propio, y las partes suman
el total. Prueba: `channel-roi.test.ts`. Commits 4b4bc80, 167e4b9, af5607a, c555e9a.

**24. Un solo mensaje de WhatsApp bajaba la conversión de 80% a 0%.**
Causa: nada marca un contacto como convertido.
Cambió: cuenta si quien escribió vino después con ese teléfono. Un paciente que escribe para confirmar su cita no es un
contacto nuevo. Prueba: `marketing-summary.test.ts`. Commits 9671049, 1d54977.

**25. La proyección de pacientes nuevos usaba meses incompletos.** Ahora solo completos. Prueba: `acquisition-trend.test.ts`.
Commits 049136e, ad5ac19, 7dfc603, a9f7162.

### Punto de equilibrio y costo por minuto

**26. El punto de equilibrio podía salir sin la renta.**
Causa: si fallaba una de sus cinco peticiones, contaba como cero. Y con más de 50 costos fijos solo sumaba los 50 más nuevos.
Cambió: no enseña un número hecho con datos faltantes, y los suma todos. Commits 5ff5627, 77a9ad8.

**27. Un mes pasado se medía con los materiales de hoy.**
Cambió: usa al menos 90 días que terminan con el periodo elegido. Prueba: `variable-cost-share.test.ts`.
Commits 7338075, 0f4fedc.

**28. "Meta alcanzada" cuando los materiales cuestan lo mismo que el precio.**
Cambió: la meta queda en un número muy alto y finito, y el avance pasa de 100% cuando se supera. Prueba:
`equilibrium.test.ts`. Commits 2f88e47, 5ff5627, aa142b6.

**29. La pantalla de equilibrio ignoraba la meta guardada.** Ahora es la misma del panel, y simular sin cambiar nada ya no
mueve el punto. Prueba: `use-equilibrium.test.ts`. Commits d247d0c, aa142b6, aab478d, 6a7fef4.

**30. Un solo sábado con muchas citas hacía laborales todos los sábados.**
Cambió: cuenta días trabajados, con dos semanas de registros como mínimo y sin las semanas de vacaciones. Si no hay un patrón
claro usa los días elegidos. Prueba: `dates.test.ts`. Commits 27e32f6, 439d396, f6acd55, 3189237, de565eb.

**31. El ritmo para llegar a la meta usaba otros días.** Una clínica que abrió el 17 leía "21 días" cuando eran 7. Otra que
trabaja más días de los que configuró leía "7 días" cuando eran 10, sin el aviso de que no llega. Y casi la mitad de las que
aún no cobraban nada leía un día más que los que tiene el mes, por un redondeo. Pruebas: `equilibrium.test.ts`,
`use-equilibrium.test.ts`. Commits 77a9ad8, 2e5194d, fd2a0ee, afcd30b.

**32. El costo por minuto cambiaba según la pantalla.**
Causa: un activo sin meses de vida útil se cobraba entero cada mes en unas y nada en otras, y los días al mes se leían de dos
campos. Cambió: una sola cuenta para todas las rutas de esta zona, y la hora ya no sale de un minuto redondeado. Pruebas:
`depreciacion.test.ts`, `time-settings.test.ts`. Commits 271786a, efb3063, 43a1574.

**33. El redondeo de cada porción cambiaba el costo de un servicio.** Se redondea una vez. Prueba: `variable.test.ts`.
Commit ed2df37.

**34. Un gasto semanal sugería el "día 7".** Ahora sugiere el día de la semana. Prueba: `expense-recurrence.test.ts`.
Commit aee9c99.

### Textos que no describían la cuenta

**35.** El margen decía "$82.3%", los promedios decían que se dividía entre todos los días del periodo, un retorno de 2400%
decía "por debajo de lo esperado", "Días trabajados" eran días del calendario laboral, "Horas trabajadas" era un promedio por
día, el pastel de servicios decía "Por categoría", la ayuda de LTV/CAC llamaba ganancia a un ingreso, y el mismo número se
llamaba "Ganancia Real" y "Utilidad Neta". "Ganancia Total" de Rentabilidad ahora dice "Ganancia de los tratamientos", porque
solo descuenta el tiempo de sillón que usaron. Commits 154d739, 5abe03e, 281c2e8, ded5317, db62e79, c024ae0, ee93ef4.

## Usos reales probados

Con datos ficticios, comparando la pantalla con la cuenta independiente. Se repitieron los cinco con el código final:

1. **El mes con más tratamientos.** Mayo de 2026 de la clínica de prueba: ingresos $77,750.00, gastos $10,900.00, 30 pacientes,
   ticket $2,633.33, utilidad bruta $75,560.00, ganancia real $66,850.00. Igual en las dos cuentas.
2. **Un costo fijo más.** Equilibrio de $28,762.27. Con $3,000.00 más de costo fijo, $32,388.54. Al borrarlo regresa al
   centavo.
3. **Descuento, pago parcial y cancelación.** Precio de $1,080.00 con $400.00 pagados: suben $400.00 los ingresos y $680.00 lo
   que falta cobrar. Al cancelar regresan ingresos, pacientes, ticket y ganancias.
4. **Rango que cruza dos meses y dos años.** Del 15 de diciembre al 31 de enero, las dos partes suman el total al centavo.
5. **Un insumo que sube de precio.** De $50 a $90 la porción: el mes pasado no se movió y solo el tratamiento nuevo usa el costo
   nuevo.

La comparación también se hizo dos veces con la copia privada de los datos reales. La primera, mes por mes, por semana,
trimestre, año y todo el tiempo. La última, con el código final, en los meses más recientes, el año y el rango que cruza dos
años. No quedó ninguna diferencia.

## Errores encontrados en archivos de otra zona

No se tocaron. Cada uno se reprodujo con datos ficticios o leyendo el código que lo causa. Rutas relativas a
`apps/dental`.

### Cambian datos guardados o el dinero

| Dónde | Qué pasa y cómo se reproduce | Cambio propuesto |
| --- | --- | --- |
| `app/treatments/page.tsx:676`, `hooks/use-treatments.ts:434` | Al editar un tratamiento viejo, aunque solo se escriba una nota, el precio se redondea a pesos. Uno de $309.60 queda en $310.00, el saldo de $100.40 en $100.00, y el margen se recalcula con el costo de hoy | Llenar el formulario con pesos y centavos, usar el margen guardado, y no mandar precio, margen ni saldo si no se tocaron |
| `app/api/cron/complete-appointments/route.ts:61` | "Completar citas automáticamente" no completa ninguna. Escribe solo en Supabase y contesta 500. Además usa la fecha universal, que a las 18:01 ya es mañana | Escribir en Convex con el mismo cambio que hace el PUT, y usar `toClinicDateISO()` |
| `app/api/services/route.ts:111` y `:315`, `app/api/treatments/route.ts:87`, `lib/ai/ClinicSnapshotService.ts:751` | Un activo sin meses de vida útil se cobra entero cada mes. Tiempo dice $2.82 por minuto y Servicios $3.41, y cada tratamiento nuevo guarda el costo alto para siempre. También leen `work_days` cuando Tiempo usa `working_days_per_month` | Usar `calculateTotalMonthlyDepreciation` y `readWorkSchedule` de `lib/calc` |
| `app/api/settings/time/route.ts:101` | Guardar solo la meta desde el panel borra los días de la semana elegidos. El GET no los devuelve y el POST escribe vacío. Por eso el panel usa 20 días al mes en una tarjeta y lunes a viernes en otra | Devolver `working_days_config` en el GET y no tocarlo cuando no viene en el POST |
| `app/expenses/components/ExpenseForm.tsx:170`, `app/api/expenses/[id]/route.ts` | Elegir "Sin campaña" no la quita, y un gasto que deja de ser de marketing conserva la suya. `app/api/marketing/campaigns/roi/route.ts` se la sigue cobrando | Mandar `null`, y limpiar la campaña al cambiar de categoría |
| `app/api/treatments/[id]/route.ts:146` y su DELETE | La fecha de primera visita no regresa cuando la cita que la puso se mueve o se borra. La ficha dice una fecha y el panel otra | Calcularla con los tratamientos al leer, como el panel |
| `app/fixed-costs/page.tsx:51` | "Quincenal" se multiplica por 26/12. Un sueldo de $4,500 por quincena guarda $9,750 al mes en lugar de $9,000, y sube el equilibrio y los precios | Multiplicar por 2 |
| `app/api/inbox/convert/route.ts:132` | Convertir un contacto de WhatsApp en paciente no lo marca en Convex | Escribir en Convex |
| `convex/recurringExpenses.ts:94` | La copia automática de un gasto que se repite pierde su vínculo con el costo fijo. Visto en el código, no reproducido | Copiar `related_fixed_cost_id`. Hay que desplegar Convex |
| `app/api/treatments/route.ts:284` y `:628` | Si el tratamiento llega sin fecha se guarda con la fecha universal, que desde las 18:00 es mañana. Visto en el código, no reproducido | Usar `toClinicDateISO()` |
| `app/expenses/components/ExpenseForm.tsx:260` | Elegir "Insumos" o el tipo "Materiales" no marca "Gasto variable". Una compra de anestesia de $1,800 cuenta como costo fijo por encima del plan | Marcarlo al elegir una categoría o un tipo variable |

### Números que se leen mal

| Dónde | Qué se ve | Cambio propuesto |
| --- | --- | --- |
| `components/dashboard/marketing/AcquisitionTrendsChart.tsx:60` | "Adquisición en declive, -100%" en un mes con 20 pacientes nuevos. Compara el primer día con el último, y llama "promedio mensual" y "último mes" a días o semanas | Comparar mitades del periodo sin el tramo en curso, y nombrar según `granularity`, que el hook ya devuelve |
| `components/dashboard/RevenueChart.tsx:111` | El eje dice $1.2M cuando son $12,000. Los datos vienen en centavos | Dividir entre 100 antes de `formatChartAxis` |
| `components/dashboard/ProfitBreakdownCard.tsx:121` | Una pérdida se escribe sin signo menos | No usar `Math.abs` en utilidad neta y teórica |
| `app/page.tsx:712` | "Pacientes necesarios para alcanzar punto de equilibrio" usa la meta con 20% más, y un ticket inventado de $500 con menos de 5 tratamientos. En meses pasados divide entre un día | Usar `breakEvenRevenueCents - currentRevenueCents`, el ticket real, y mostrarlo solo en el mes en curso |
| `app/page.tsx:787` | "Quincena" pide semanas. "Ganancia" y "Cantidad" del pastel, y el filtro de categorías, no cambian nada | Mandar `biweek`, y usar `profit`, `count` y `category`, que la ruta ya devuelve |
| `app/page.tsx:575` | "Reintentar" solo recarga reportes, y nadie enseña el error del equilibrio | Llamar también a `refetch` de `useDashboard` y a `refreshData` de `useEquilibrium` |
| `components/dashboard/BreakEvenProgress.tsx:59`, `:87`, `:378` | Tras guardar la meta sigue la anterior, el avance se detiene en 100%, los días para llegar son los de la meta automática, y sobra un "0". A 320 px la etiqueta "Calculada" se sale | Recibir la meta del panel, quitar el tope del texto, y calcular los días con la meta que se enseña |
| `components/dashboard/BusinessMetricsGrid.tsx:102`, `ProfitBreakdownCard.tsx`, `PlannedVsActualCard.tsx` | Sin datos felicitan: "Vas bien encaminado", "Estás en punto de equilibrio". Sin ingresos el margen dice 0.0% | Mostrar "Sin datos" |
| `components/dashboard/PlannedVsActualCard.tsx:26` | Un peso más que el plan ya es alarma roja. En el teléfono, "Varianza por categoría" enseña el gasto y no la diferencia | Tolerar 5%, y enseñar `variance_cents` |
| `app/treatments/page.tsx:555` | La ganancia de un reembolsado o cancelado sale en verde y positiva | Usar las funciones de `lib/calc/metrics.ts` y `treatment-cost.ts` |
| `app/treatments/page.tsx:431` | Al elegir un servicio, el formulario dice precio $0 y margen 60%, y guarda otra cosa | Llenar precio y margen con los del servicio |
| `app/assets/page.tsx:164` | Un activo sin meses dice "$∞" al mes | Mostrar $0.00 |
| `app/time/page.tsx`, `app/time/components/CostBreakdown.tsx`, `hooks/use-time-settings.ts:97` | "1663.1999999999998 horas", categorías en inglés, y minutos calculados con horas ya redondeadas | Redondear solo al mostrar, y traducir |
| `hooks/use-time-settings.ts:117` | "Costo por hora" es el minuto ya redondeado por 60. Dice $193.20 y son $193.06 | Dividir el costo del mes entre las horas |
| `app/api/expenses/alerts/route.ts:78` | El último día del mes, desde las 18:00, la alerta dice "1602% por encima del presupuesto" | Usar `clinicToday()` |
| `components/dashboard/marketing/MarketingMetrics.tsx` | CAC de $0.00 y "Crítico 0.00x" cuando no llegó nadie o no se gastó | Mostrar N/D |
| `components/dashboard/marketing/ChannelROIChart.tsx:165` | Flecha roja en todas las campañas, y la única campaña es la mejor y la peor | Quitar la flecha sin tendencia, y no comparar una sola |
| `components/dashboard/advanced/CapacityUtilization.tsx:43` | Mes vacío: "podrías atender ~0 pacientes más" | No decir un número sin duración promedio |
| `components/dashboard/BreakEvenProgress.tsx:116` | Quien va adelantado pero aún no llega a 80% lee "Requiere atención" | Comparar el avance con los días transcurridos |
| `components/dashboard/marketing/CACTrendChart.tsx:78` | "Excelente" o "Requiere atención" salen de una serie acumulada, que siempre baja después de pagar la publicidad | Quitar la etiqueta mientras el periodo no termina |
| `components/dashboard/CampaignROISection.tsx:56` | No se actualiza cada cinco minutos con las demás tarjetas | Usar `useBackgroundRefresh` |
| `app/time/components/TimeSettingsForm.tsx:66` | El formulario enseña `time.min_hours_help` | Agregar el texto |
| `messages/es-overrides.json` | "Costos fijos, Fijos mensuales" en Punto de Equilibrio incluye la depreciación y no lo dice | "Fijos mensuales con depreciación" |
| `app/api/whatsapp/webhook/route.ts:620` | Un paciente que escribe por primera vez se guarda como contacto nuevo | Buscar antes el teléfono entre los pacientes |
| `hooks/use-api.ts` `fetchAll` | La recarga silenciosa enseña avisos rojos si falla | Permitir apagar el aviso |
| `components/ui/date-range-picker.tsx:289` | El rango no dice el año de inicio | Agregarlo cuando los años son distintos |
| `messages/en-overrides.json`, `messages/reports.*.json` | Textos en español dentro del inglés, y textos viejos que tapan los corregidos | Quitar esas claves |
| `lib/ai/ClinicSnapshotService.ts:434`, `lib/ai/actions/operational-actions.ts:205`, `lib/ai/actions/analytics-actions.ts:644` | Lara suma citas canceladas, futuras y reembolsadas, calcula otro punto de equilibrio y dice 0 pacientes al comparar periodos | Usar las funciones de `lib/calc` |

## Decisiones para Ismael

Son casos con dos respuestas razonables. La app se quedó como estaba. Los ejemplos son inventados.

1. **¿De qué mes es un pago que llega tarde?** En mayo se hace una corona de $5,000 y pagan $2,000. En diciembre pagan los
   otros $3,000. Hoy esos $3,000 suben los ingresos de mayo y diciembre no se mueve. La otra forma es que cuenten en
   diciembre, que sirve para cuadrar la caja, pero hay que empezar a guardar la fecha de cada pago. Un reembolso funciona
   igual. Recomendación: dejarlo por fecha del tratamiento y decirlo en la etiqueta.
2. **¿Qué pasa con el anticipo de una cita que se cancela?** Pagaron $400 y cancelaron. Hoy esos $400 desaparecen de los
   ingresos. Si se quedaron en el consultorio, falta dinero en las cuentas. Recomendación: preguntar al cancelar si se
   devolvió.
3. **¿Cuándo es nuevo un paciente?** Hoy cuenta desde que llega el día de su primera cita, aunque nadie la marcara como
   completada. Por eso puede haber 21 nuevos y 20 atendidos. Recomendación: contarlo cuando se completa su primer
   tratamiento.
4. **Pacientes por día.** Ana vino 5 veces en el mes y Beto una. Hoy son 2 personas entre 20 días, 0.1 por día. Contando cada
   visita son 6 entre 20, 0.3 por día, que es lo que se compara contra los pacientes necesarios. Recomendación: contar
   visitas.
5. **Días de trabajo.** Tiempo pide "20 días al mes" y además permite elegir lunes a viernes, que en un mes pueden ser 22. Cada
   pantalla usa uno. Recomendación: que manden los días de la semana y que el número se calcule solo.
6. **Dos tarjetas de "ROI por campaña" con reglas distintas.** Una cuenta a todos los pacientes de la campaña y solo su gasto
   directo. La otra, solo a los que llegaron en esas fechas, y les reparte la publicidad sin campaña. Con $1,000 en Volantes
   y $500 sin campaña, una dice que en Facebook se invirtieron $0 y la otra $500. Recomendación: dejar una sola, con pacientes
   nuevos y gasto directo.
7. **Equipo que ya se terminó de depreciar.** Un sillón de $36,000 a 36 meses comprado hace 5 años sigue sumando $1,000 al
   mes. Quitarlo baja el costo por minuto, dejarlo aparta dinero para reponerlo. Recomendación: dejarlo y avisar.
8. **Cambiar la renta hoy cambia los meses pasados.** No se guarda desde cuándo aplica un costo fijo. Si la renta sube de
   $10,000 a $12,000 en diciembre, la utilidad teórica de noviembre también baja $2,000. Recomendación: guardar la fecha.
9. **El mes en curso.** El día 5 se comparan 5 días contra el mes anterior completo, y la utilidad teórica carga la renta de
   todo el mes. Recomendación: comparar contra los mismos días del mes anterior.
10. **Capacidad.** Con 8 horas abiertas y 80% de productividad, llenar las 6.4 horas útiles hoy se lee como 80% ocupado.
    Recomendación: medir contra las horas productivas.
11. **Meta menor al punto de equilibrio.** Si se guarda una meta de $20,000 y el equilibrio es $30,000, el panel enseña $20,000 y
    la pantalla de equilibrio $30,000. Recomendación: no dejar guardar una meta que pierde dinero.
12. **Conversión sin contactos registrados.** Hoy dice cuántos de los pacientes registrados vinieron, aunque la tarjeta diga
    "Leads a pacientes". Recomendación: mostrar N/D hasta que haya contactos.
13. **Alerta de insumos bajos.** Nunca aparece. Si se enciende como está, marcaría casi todo, porque pocos usan las existencias.
    Recomendación: mostrarla solo para insumos con existencias capturadas.
14. **Comprar equipo.** Un autoclave de $25,000 registrado como gasto y como activo cuenta como gasto fijo de ese mes, y además
    se deprecia. Ese mes dice que se gastó casi el doble de lo planeado. Recomendación: no compararlo contra los costos
    fijos, porque ya entra por la depreciación.
15. **Pago parcial y todos los días del mes.** Siguen abiertas las dos preguntas de TASK-20261223-convex-only-gaps. Hoy un pago
    parcial cuenta en los ingresos por lo que ya se pagó, y los promedios usan días de trabajo.

## Para después

Casos raros o ideas de esta zona que no se arreglaron, porque casi nadie los va a notar:

- Todas las fechas usan la hora de la Ciudad de México. Un consultorio en Tijuana o Cancún cambia de día a otra hora.
- Las rutas `analytics/compare`, `analytics/refunds`, `analytics/predictions` y `analytics/treatments/frequency` no las usa
  ninguna pantalla, solo pruebas de Cypress, y cuentan con reglas más viejas. Se pueden borrar junto con
  `components/stats/RefundStats.tsx` y `hooks/use-predictions.ts`, que nadie usa.
- Un consultorio cerrado desde hace meses sigue viendo un pronóstico.
- La publicidad sin campaña también se reparte a campañas archivadas, que ya no salen en la lista, así que lo visible suma
  un poco menos que el total.
- En el simulador de equilibrio, escribir 12 cuando el costo variable real es 12.02% no mueve nada.
- La tasa de repetición cuenta tratamientos. Dos en la misma visita ya son "más de un tratamiento".
- Un activo con fecha de compra futura ya suma al costo por minuto.

## Archivos tocados

Todo lo de `apps/dental` es de lectura: ninguna ruta de esta lista guarda, borra ni cobra. Todas las rutas de la zona leen solo
la clínica a la que pertenece la persona y piden el permiso que corresponde a lo que contestan. Prueba:
`app/api/analytics/permissions.test.ts`. Commits dd08b37, af0c129, c975b2d.

- Fórmulas y formato: `lib/calc/**`, `lib/analytics.ts`, `lib/money.ts`, `lib/format.ts`, `lib/date-utils.ts`. Son nuevos
  `acquisition-trend`, `cac-trend`, `channel-roi`, `equilibrium`, `marketing-summary`, `period`, `planned-vs-actual`,
  `profit`, `service-breakdown`, `service-roi`, `service-trend`, `time-settings`, `treatment-cost` y `variable-cost-share`.
- Rutas: `app/api/dashboard/**`, `app/api/analytics/**`, `app/api/equilibrium/**`, `app/api/reports/**` y
  `app/api/time/cost-per-minute`.
- Hooks: los del panel, equilibrio, reportes, filtro de fechas y marketing. Es nuevo `hooks/use-analytics-query.ts`, con la
  carga y la recarga que cada uno repetía por su cuenta.
- Textos: `messages/es.json` y `messages/en.json`. Son nuevos `dashboard.plannedVsActual.insight.*`,
  `dashboard.plannedVsActual.categories.*`, `dashboardComponents.recentActivity.types.*`,
  `dashboardComponents.serviceROI.categories.*` y `dashboardComponents.serviceROI.unknownService`. No se quitó ninguno.
- Documentos: este y `docs/qa/numeric-oracles.md`.

## Cómo probarlo

1. `npm run dev:cloud` y entrar con el usuario de prueba.
2. Panel, clínica QA Dental Centro, fechas del 1 al 31 de mayo de 2026: deben salir los números del uso real 1.
3. Agregar un costo fijo de $3,000.00, ver Punto de Equilibrio, borrarlo y ver que regresa.
4. En `apps/dental`: `npx vitest run lib/calc hooks app/api/analytics lib/analytics.test.ts lib/date-utils.test.ts
   lib/money.test.ts lib/format.test.ts`. Son 508 pruebas.
5. `npm run typecheck:dental` da 186 errores, uno menos que antes de esta rama. `npm run i18n:check:dental` da cero textos
   faltantes.

## Convex, riesgos y cómo regresar

- No cambió nada en `convex/`. **No hay que desplegar Convex.**
- Ningún dato guardado se tocó. Solo cambian las cuentas que se hacen al leer.
- Los números van a cambiar en pantalla al publicar esto, sobre todo ingresos con reembolsos, promedios por día, CAC y
  pronósticos. Es lo esperado.
- Cada arreglo está en su propio commit, así que se puede revertir uno sin perder los demás.
- `cypress/e2e/stage/19-reports-dashboard-oracles.cy.ts` ya estaba en rojo por la decisión 15. No se modificó.
