# Pendientes de la zona panel

Archivo temporal. Sirve para que otra sesión continúe desde esta rama. **Se borra al entregar.** El encargo completo y sus
reglas están en el mensaje con el que se abrió la sesión. Lo ya corregido está en `2026-12-23-debug-panel.md`.

## Dónde va

- Los errores de la primera pasada están corregidos hasta el commit `2c696009`, con sus pruebas cortas pasando y sin errores
  de tipos nuevos (187, los mismos de `main`).
- **La segunda pasada por todas las pantallas se cortó el 24 de diciembre**, antes de que los cinco buscadores entregaran su
  reporte. Lo que encontraron se armó leyendo todo lo que dejaron escrito, y son los puntos de abajo. Como hubo errores
  nuevos, la cuenta de pasadas seguidas sin nada nuevo está en cero.
- El último commit de código, `86fca0ce`, solo trae tres pruebas que fallan a propósito. Son las de los puntos 1 y 2. En la
  app no cambia nada.
- Las dos revisiones de otro agente (guardar la meta mensual y permisos) ya se hicieron y quedaron sin cambios pedidos. No se
  repiten.
- La velocidad ya se midió y está en la sección 9 del documento.
- El barrido de tamaños ya se hizo: 320, 360, 390, 430, 768, 1024, 1280, 1440, 1920 y 844x390, en claro y oscuro, en español
  e inglés, con la clínica de prueba, una vacía y una con un solo dato.
- El código de esta rama se probó en una copia aparte junto con el de las otras siete, sin unir ramas: sin errores de tipos en
  esta zona y con sus 209 pruebas pasando.

## Qué falta, en este orden

1. Corregir "Errores de esta zona". El 26 se puede dejar como está.
2. Resolver "Dudas".
3. Escribir en el documento principal dos correcciones que ya están en el código y ahí no aparecen. Falta verlas en la app:
   - `295eaa99`, para la sección 4.2. El detalle abierto de un servicio pasaba solo al de otro servicio cuando los números se
     refrescaban y cambiaba el orden. Ahora recuerda el servicio y no su lugar (`panel/ServicePie.tsx` y
     `panel/service-slices.ts`). Tiene prueba.
   - `2c696009`, para la sección 3. Con la meta cumplida exacta decía "Superaste tu meta por $0.00". Ahora dice "Llegaste
     justo a tu meta" (`BreakEvenProgress.tsx`). No tiene prueba.
4. Otra pasada por todas las pantallas, hasta que dos seguidas no encuentren nada nuevo. Conviene empezar por "Sin revisar".
5. Probar en la app que una pestaña cuyo código no se puede bajar lo dice y deja reintentar (`panel/LazyPiece.tsx`). Sus
   pruebas pasan.
6. **Los cinco usos reales** del encargo.
7. Borrar este archivo y correr una sola vez `npm run test:dental`, `npm run typecheck:dental` y
   `npm run i18n:check:dental`. Lo que ya traía `main`: 10 pruebas rotas y 187 errores de tipos.
8. No se hace PR. La entrega termina con `CHECKPOINT_READY <sha>`.

## Errores de esta zona sin corregir

Los archivos se cuentan desde `apps/dental`, y las líneas son las del commit `86fca0ce`. Un archivo sin carpeta, o que empieza
con `panel/`, `marketing/`, `profitability/` o `advanced/`, está en `components/dashboard/`. Si un punto no dice otra cosa, la
clínica es QA Dental Centro y el reloj del navegador está en el 20 de mayo de 2026 a mediodía. Todos se vieron en la app, y la
causa se buscó leyendo el código. Ningún cambio propuesto está probado.

### Números y avisos que dicen algo falso

**1. La línea gris punteada de "Tendencias de Adquisición" no tiene nombre.**
- Cómo se repite: pestaña Marketing, con cualquier paciente nuevo. La versión original decía "Promedio" y se perdió al
  rehacer la gráfica.
- Dónde: `marketing/AcquisitionTrendsChart.tsx:90-92`, con la leyenda en 55-60.
- Cambio: cuando `!isEmpty`, sumar a la leyenda `{ name: t('average'), color: 'currentColor', dashed: true }`. El texto
  `dashboard.marketing.average` ya existe en los dos idiomas.
- La prueba ya está escrita en `marketing/AcquisitionTrendsChart.test.tsx`. Hoy falla también porque en las pruebas la gráfica
  no tiene cómo medir su espacio. Le falta esto arriba:

```tsx
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))
```

**2. En la gráfica de CAC, un mes con costo entre dos meses sin costo no se dibuja.**
- Cómo se repite: un período de 14 meses con pacientes nuevos un mes sí y otro no. No sale ni línea ni punto, aunque al tocar
  ese mes dice "nov 2025, CAC $500.00". Se vio a 360 en claro y a 1280 en oscuro.
- Dónde: `marketing/CACTrendChart.tsx:122`. Solo pone el punto cuando hay un único mes con costo en toda la gráfica (`drawn`,
  línea 41).
- Cambio: la función va en `marketing/marketing-view.ts`, y su prueba ya está escrita en `marketing/marketing-view.test.ts`.

```ts
/** The line joins points in a row. One without neighbours needs its own dot to be seen. */
export function isLonePoint(points: CacView['points'], index: number): boolean {
  const hasCost = (at: number) => (points[at]?.cacCents ?? null) !== null
  return hasCost(index) && !hasCost(index - 1) && !hasCost(index + 1)
}
```

```tsx
dot={({ key, cx, cy, index }) => isLonePoint(view.points, index)
  ? <circle key={key} cx={cx} cy={cy} r={4} fill={CAC_COLOR} />
  : <g key={key} />}
```

**3. "Pacientes necesarios" se compara contra un número ya redondeado hacia arriba.**
- Cómo se repite: reloj en junio y "Mes pasado". Mayo cobró $77,750.00 y su punto de equilibrio era $75,076.92, así que lo
  cubrió. Aun así las tarjetas dicen "2/día laboral", "-42%" y "0.8 pacientes por día menos de los necesarios". Hacían falta
  1.10 por día y se atendieron 1.15. Pasa igual el 31 de mayo con "Este mes", y a mitad de mes dice "-41%".
- Dónde: `panel/monthly-goal.ts:163` redondea con `Math.ceil`, y las líneas 191 a 197 comparan contra ese resultado. Lo pinta
  `BusinessMetricsGrid.tsx:122`, `168`, `175` y `195`.
- Cambio: comparar contra el número exacto y redondear solo lo que se escribe. En un período terminado que cubrió su punto de
  equilibrio, decir "El punto de equilibrio ya está cubierto" (`breakEvenCovered`, que ya existe).

**4. Un período que todavía no empieza se lee como si estuviera en curso.**
- Cómo se repite: elegir solo el 10 de junio, o solo el 25 de mayo. Dice "El período sigue en curso. Quedan $1,559.99 de lo
  planeado para todo el período", pacientes en "-100%" y "1.0 pacientes por día menos de los necesarios".
- Dónde: `panel/panel-period.ts:96-99` solo distingue terminado y sin terminar. De ahí salen `panel/PeriodOverview.tsx:89`,
  `161` y `177`, `PlannedVsActualCard.tsx:42`, `132` y `138`, y `BusinessMetricsGrid.tsx:194-196`.
- Cambio: si el primer día es posterior a hoy, decir que el período todavía no empieza y no comparar nada.

**5. El último día del mes pide acelerar cuando ya no quedan días.**
- Cómo se repite: reloj en el 31 de mayo, con la meta sin cumplir. Dice "Al ritmo actual necesitas 5 días laborales y este mes
  ya no queda ninguno. Necesitas acelerar el ritmo para alcanzar la meta este mes". Sin ingresos dice "Ya no quedan días
  laborales este mes. Comienza a registrar tratamientos para ver tu progreso real". En `/equilibrium` dice "Necesitas aumentar
  tu ritmo diario".
- Dónde: `BreakEvenProgress.tsx:318-337` y `app/equilibrium/components/ProgressSection.tsx:45-52`, `118` y `122`.
- Cambio: con cero días por delante, dejar solo "Ya no quedan días laborales este mes y faltan $X para la meta". Ese texto ya
  existe (`suggestion.noDaysLeft`) y ya sale en la línea 345.

**6. Al agrupar por Quincena salen quincenas que están fuera del período, en $0.00.**
- Cómo se repite: del 1 al 15 de mayo sale también la quincena del 16 al 31 en $0.00, cuando esos días sí cobraron $45,250.00.
  Del 20 al 24 de mayo sobra la del 1 al 15. Del 20 de febrero al 20 de mayo sobra la primera de febrero. Del 10 al 14 de mayo
  la etiqueta dice del 1 al 15. Las sumas están bien en las cuatro agrupaciones.
- Dónde: `halfMonths` en `panel/chart-points.ts:28-40`, que se usa en la línea 65. Los puntos de más los manda
  `app/api/dashboard/charts/revenue/route.ts`.
- Cambio: quitar en el panel los puntos de las quincenas que no tocan el período, y recortar la etiqueta de las que lo tocan a
  medias, como ya hacen las semanas.
- Al juntar con la rama de cálculo, su ruta ya no manda las quincenas de más. Si `halfMonths` sigue igual, las dos cuentas no
  coinciden y la fecha sale con el formato de la ruta (línea 66).

**7. "0.0 por día trabajado" cuando sí se atendió a alguien.**
- Cómo se repite: atender en un día que el horario no marca como laboral. Por ejemplo, un sábado en una clínica de lunes a
  viernes. Dice "1.0/día", "0.0 por día trabajado" y "-100%". También sale el 1 de mayo con "Este mes", y con "Ayer" en una
  clínica que trabaja 13 días al mes.
- Dónde: `panel/monthly-goal.ts:186`.
- Cambio: si hubo pacientes, contar al menos un día trabajado, como ya hace `countWorked` con el dinero en la línea 48.

**8. La nota de "Análisis de Costos" no sigue la simulación.**
- Cómo se repite: en `/equilibrium`, simular 40% de costo variable. La tarjeta dice 40.0% y 60.0%, y abajo sigue diciendo que
  se usa una estimación del 35.0%.
- Dónde: `app/equilibrium/components/ContributionAnalysis.tsx:80-88` usa `numbers`, que son los datos sin simular. Lo llama
  `app/equilibrium/page.tsx:200-204`.
- Cambio: quitar la nota mientras el costo variable esté simulado.

**9. "En declive, -100%, revisa tu estrategia de marketing" con un solo paciente nuevo.**
- Cómo se repite: una clínica con un paciente nuevo el 12 de mayo y el reloj en el 25 de mayo, o "Mes pasado" visto en junio.
- Dónde: `marketing/marketing-view.ts:48` y `90-92` solo piden cuatro puntos en la gráfica, sin mirar cuántos pacientes hay. El
  aviso sale de `marketing/AcquisitionTrendsChart.tsx:21-27` y `48`.
- Cambio: pedir también un mínimo de pacientes nuevos, por ejemplo cinco. Con menos, N/D y sin consejo. Va de la mano de la
  decisión 15 del documento.

**10. "Oportunidades de crecimiento" quiere decir dos cosas distintas.**
- Cómo se repite: en la clínica de un solo dato, Rentabilidad dice que no hay servicios que convenga promover ni revisar, y
  Pacientes y Capacidad enseña ese mismo servicio como oportunidad. En la clínica grande una lista trae un servicio y la otra
  los tres. Así venía en la original.
- Dónde: `profitability/ServiceOpportunities.tsx:29-46` usa las joyas ocultas y los que hay que revisar.
  `app/reports/ReportsAdvanced.tsx:71` y `183-209` usa `lib/analytics.ts:365-374`, que son todos los que dejan ganancia.
- Cambio: llamar a la segunda lista por lo que es, por ejemplo "Servicios que más dejan por tratamiento". El texto es
  `advanced.services.growthOpportunities` y está en `messages/reports.es.json:112`, `messages/es.json:3117`,
  `messages/es-overrides.json:233` y sus tres pares en inglés.

**11. Un servicio con un solo tratamiento es "Bajo volumen" en un lado y "Estrella" en otro.**
- Cómo se repite: clínica con un solo dato, pestaña Rentabilidad. En "Servicios por Ganancia por Tratamiento" dice "Bajo
  volumen", y en la matriz está entre las Estrellas, "Alta ganancia, alta frecuencia - ¡Mantener!". Así venía en la original.
- Dónde: `profitability/ServiceRanking.tsx:13` y `116` usa cinco ventas. `profitability/service-category.ts:7-9` usa la
  categoría que manda la ruta.
- Cambio: se arregla con la decisión 16 del documento, usando el mismo cinco en los dos lados.

**12. El ROAS y la relación LTV/CAC se clasifican con un número y se escriben con otro.**
- Cómo se repite: un ROAS de 3.996 se escribe "4.0x" y dice Bueno, con "4x o más es excelente" al lado. Según el código, la
  relación tiene el mismo problema entre 2.95 y 2.99: se escribe "3.0x" y se clasifica como menor de 3.
- Dónde: `marketing/MarketingMetrics.tsx:70`, `95` y `122`, y `getLTVCACRatioQuality` en `lib/calc/marketing.ts:138`, que es de
  la zona de cálculo.
- Cambio: clasificar con el mismo decimal que se enseña. Es un caso raro.

**13. Los domingos "Esta semana", y el día 30 de un mes de 30 días "Este mes", pasan a llamarse "Ingresos del período".**
- Cómo se repite: poner el reloj en uno de esos días y elegir ese filtro. Si la pantalla se queda abierta al pasar la
  medianoche, el filtro se queda en las fechas viejas.
- Dónde: `detectPreset` en `components/ui/date-range-picker.tsx:131-158` compara primero con "Últimos 7 días" y "Últimos 30
  días", que esos días son las mismas fechas. Lo usan `panel/PeriodOverview.tsx:119` y `panel/panel-period.ts:47`.
- La rama de piezas ya lo corrige en `components/ui/date-range.ts:107-134`, que compara primero con la semana y el mes. Hay que
  verlo en la app al juntarlas.

### Lo que se queda cargando

**14. En un espacio de trabajo sin clínicas, el panel, `/equilibrium` y `/marketing` cargan para siempre.**
- Cómo se repite: que `/api/clinics` conteste `{ data: [] }`. En la app pasa al borrar la única clínica de un espacio cuando
  hay otro espacio con clínicas. Hoy esa ruta todavía borra en la base anterior, y la rama de ajustes ya lo cambia, así que el
  caso aparece al juntarlas.
- Dónde: `panel/use-panel-access.ts:51`, `loading: !failed && (loading || !currentClinic)`. La rama de plataforma tampoco lo
  cubre.
- Cambio: cuando ya terminó de cargar y no hay clínica, enseñar un `EmptyState` que lo diga, con enlace a los ajustes de
  clínicas. El texto que ya existe, "No hay contexto de clínica disponible" (`common.noClinicContext`), habla como sistema, así
  que conviene uno más claro.

**15. Una petición lenta de insumos detiene la meta y las cuatro tarjetas de arriba, que no usan ese dato.**
- Cómo se repite: retrasar diez segundos `/api/dashboard/supplies`.
- Dónde: `panel/OverviewTab.tsx:62`, `panel/PeriodOverview.tsx:102` y `120`, y `panel/KpiCards.tsx:73-84`.
- Se hizo a propósito, para que el aviso de insumos por agotarse no empuje los números al aparecer.
- Cambio: esperar solo un tiempo corto, o poner el aviso debajo de los números.

### Lo que no cabe, se tapa o se corta

**16. El globo de la gráfica de ROI por campaña se sale de la pantalla cuando el nombre es largo.**
- Cómo se repite: una campaña "Implantes para adultos mayores mayo" y tocar su barra. Se sale 25 px a 360 y 63 px a 320. A 390
  cabe. A 320, con la letra del teléfono al 130%, el de ingresos se sale 20 px y el de campañas 40. Con pesos colombianos a
  320, 15 px.
- Dónde: `panel/ChartTooltip.tsx:20` (`max-w-[16rem]`) y `marketing/ChannelROIChart.tsx:84-103`.
- Cambio: en pantallas angostas, dejarlo en unos 170 px y permitir que el nombre pase de renglón.

**17. El globo del desglose de servicios se queda abierto encima de otras cosas.**
- Cómo se repite: con el dedo, tocar una rebanada y después el título de otra tarjeta, o la X del detalle.
- Dónde: `panel/ServicePie.tsx:93-103` y el botón de cerrar en 142-150.
- Cambio: enseñar el globo solo con ratón, porque el detalle de abajo dice lo mismo. La otra opción es cerrarlo junto con el
  detalle.

**18. En el simulador, el campo con error queda escondido debajo del encabezado fijo.**
- Cómo se repite: `/equilibrium` a 390x664, y también a 320x640. Escribir 45 en días de trabajo, bajar y tocar Aplicar.
- Dónde: `app/equilibrium/page.tsx:155` pone el foco en el campo, y el navegador lo deja justo en el borde de arriba.
- Cambio: después del foco, `scrollIntoView({ block: 'center' })`, o `scroll-mt-24` en los campos de
  `app/equilibrium/components/SimulationControls.tsx:95-136`.

**19. Montos partidos en dos renglones.**
- Cómo se repite: cantidades de siete cifras a 360, y en las cinco tarjetas de Marketing también a 1280. Pesos colombianos y
  chilenos a 320. Pesos mexicanos a 360 con la letra al 115% o 130%, en `/equilibrium`.
- Dónde: `BusinessMetricsGrid.tsx:83`, `ServiceROIAnalysis.tsx:73`, `MetricCard.tsx:38`, `marketing/MarketingMetrics.tsx:47`,
  `marketing/CACTrendChart.tsx:133`, `140` y `150`, `MarketingROITable.tsx:76`, `129` y `133`, `panel/ServicePie.tsx:155`, y en
  `app/equilibrium/components/`, `MonthlyGoalSection.tsx:46`, `61` y `77`, `FinancialBase.tsx:37` y `50`, y
  `ProgressSection.tsx:106` y `112`.
- Cambio: letra más chica cuando el monto es largo, o una sola columna en lo más angosto. Nunca cortar cifras.

**20. Con la letra del teléfono al 130% hay textos que se salen de su caja.**
- Cómo se repite: a 320, "Semana" se encima 7 px sobre "Quincena". En Rentabilidad se salen "Oportunidades", "Por Tratamiento"
  y "Tratamientos Totales". "14 tratamientos · $2,070.00/tratamiento" se sale 18 px a 360 y 58 a 320, y con pesos colombianos
  se sale 4 px a 320 aun con la letra normal.
- Dónde: `panel/ChartOptions.tsx:27` (`h-11 px-1 text-xs`), `ServiceROIAnalysis.tsx:39` y `127`, y
  `profitability/ServiceRanking.tsx:34` y `76`.
- Cambio: dejar que esos textos pasen de renglón.

**21. Los nombres de las campañas pierden un pedazo de la primera letra en la gráfica de ROI.**
- Cómo se repite: en todos los anchos. "Blanqueamiento" pierde 4.5 px y "Campaña única" 2. Además, varias campañas que empiezan
  igual se leen todas "Promoción de…".
- Dónde: `marketing/ChannelROIChart.tsx:77` y `80`, y `shortLabel` en `panel/ChartTooltip.tsx:75`, que corta a 14 letras.
- Cambio: un poco más de ancho para el eje, o cortar una letra antes.

**22. El texto del botón "Restablecer a Valores Base" se sale de su botón.**
- Cómo se repite: en `/equilibrium`, abrir el simulador entre 411 y 424 px de ancho en español, y entre 375 y 405 en inglés. Se
  sale 7 px por arriba y 6 por abajo, y su ícono queda aplastado a 8 px. La original usaba las mismas clases.
- Dónde: `app/equilibrium/components/SimulationControls.tsx:139-147`.
- Cambio: un botón debajo del otro en pantallas chicas (`flex-col sm:flex-row`), o `h-auto min-h-11` en el botón y `shrink-0` en
  el ícono.

**23. Los tres números de abajo de "Tendencias de Adquisición" quedan a distinta altura.**
- Cómo se repite: a 320, 360, 390 y 430 px. Uno de los títulos ocupa dos renglones y su número baja 16 px. Pasa igual en
  `/equilibrium` a 320.
- Dónde: `marketing/AcquisitionTrendsChart.tsx:117-137` y `app/equilibrium/components/ProgressSection.tsx:103-116`.
- Cambio: alinear los números al fondo de cada columna.

### Idioma y formato

**24. Con la app en inglés, "Planeado vs Real" deja categorías de fábrica en español.**
- Cómo se repite: un gasto fijo con categoría Equipos.
- Dónde: `PlannedVsActualCard.tsx:22-33` y `59-60`. Faltan Equipos, Administrativos, Personal, Otros y las que llevan
  subcategoría, como "Equipos / Dental", "Insumos / Anestesia", "Mantenimiento / Instalaciones", "Marketing / Eventos" o
  "Servicios / Gas". Los nombres están en `lib/types/expenses.ts:66-97`. La tabla de Gastos sí las traduce
  (`app/expenses/components/ExpenseColumns.tsx:33`).
- Cambio: sumarlas a `CATEGORY_KEYS`.

**25. Los porcentajes y promedios no siguen el formato de números de la clínica.**
- Cómo se repite: una clínica en pesos colombianos. Sale "43.4%" junto a "$ 7.425.000,00". En México no se nota.
- Dónde, todos con `toFixed`: `BusinessMetricsGrid.tsx:124-125`, `188`, `195` y `208`, `ProfitBreakdownCard.tsx:126`,
  `panel/PeriodOverview.tsx:137` y `144`, `panel/ServicePie.tsx:81`, `99` y `159`, `marketing/AcquisitionTrendsChart.tsx:124` y
  `129`, `marketing/MarketingMetrics.tsx:95`, `104` y `122`, `advanced/CapacityUtilization.tsx:41`,
  `advanced/PatientAnalysis.tsx:81` y `84`, `app/reports/ReportsAdvanced.tsx:243`, y en `app/equilibrium/components/`,
  `ContributionAnalysis.tsx:25`, `MonthlyGoalSection.tsx:80` y `SimulationControls.tsx:37`.
- Cambio: usar `formatPercent` de `usePanelCurrency()`.

### Se puede dejar

**26. Con un período de 400 días agrupado por día, las flechas del teclado no llegan a todos los puntos.** A 1280 alcanzan 343.
Es un límite de la librería de gráficas (`panel/KeyboardChart.tsx`), y la versión original no se podía recorrer con teclado.

## Errores nuevos en archivos de otra zona

Ninguno de estos archivos se tocó. Lo que dice de las otras ramas sale de leer su código, sin probarlo en la app.

### Siguen abiertos

**1. El filtro dice "Desglosar por" después de elegir Quincena.**
- Cómo se repite: en Resumen, elegir Quincena en los botones de la gráfica y mirar el filtro de arriba.
- Dónde: `components/ui/smart-filters.tsx:410-418`. En la rama de piezas, `components/ui/filter-controls.tsx:301`.
- Cambio: sumar `biweek` a la lista. El texto ya existe (`messages/es.json:1078`).

**2. Al abrir el filtro de fechas con el teclado a 768 px o menos, el foco se queda en la página de atrás.**
- Cómo se repite: a 390, abrir el filtro con Enter y usar Tab. Recorre 24 controles de la página que está detrás. A 1280
  funciona bien.
- Dónde: `components/ui/drawer.tsx`. La librería `vaul` 1.1.2 solo mueve el foco si se le pide con `autoFocus`. La rama de
  piezas tampoco lo pide.
- Cambio: pasar `autoFocus` en `Drawer`.

**3. Al imprimir, la barra de arriba del teléfono tapa números desde la segunda hoja.**
- Cómo se repite: imprimir el panel en carta o A4. Tapa "$90,092.30" y "Facturado $79,000.00". Las leyendas de las gráficas
  también pierden sus puntos de color. La barra venía igual en la original, lo de los puntos no se comparó.
- Dónde: `components/layouts/MobileHeader.tsx:24` (`lg:hidden fixed top-0`). Ninguna rama lo cambia.
- Cambio: ponerles a la barra, al menú de abajo y al botón flotante la clase `no-print`, que ya existe en
  `app/globals.css:122`, y `print-color-adjust: exact` a los puntos de las leyendas.

**4. Después de "Limpiar todo" el teclado pierde su lugar.** El botón desaparece y el foco regresa al inicio de la página.
`components/ui/smart-filters.tsx:146-156`, y 94-105 en la rama de piezas. Cambio: pasar el foco al primer filtro. Es pequeño.

**5. La depreciación no resta el valor de rescate.** En el ejemplo da $2,000.00 al mes en lugar de $1,666.67. Está en la rama de
cálculo, `app/api/analytics/profit-analysis/route.ts:149` y `159-168`. Ese valor solo existe en los datos de prueba, porque
ninguna pantalla lo pide.

**6. Nombres fijos en rutas que hoy ninguna pantalla pide.** "Servicio sin nombre" y "Unknown". Las líneas son de la rama
de cálculo: `app/api/dashboard/charts/services/route.ts:63`, `91` y `98`,
`app/api/analytics/services/top/route.ts:92` y `199`, `app/api/analytics/treatments/frequency/route.ts:148` y `233`,
`app/api/analytics/patients/stats/route.ts:77` y `187`, y `app/api/analytics/expenses/route.ts:91` y `153`.

### Ya corregidos en otra rama, solo hay que verlos al juntar

- **Un centavo de diferencia entre "Desglose de Ganancias" y "Planeado vs Real".** Hoy: $1,509.68 y $1,509.67. Últimos 7 días:
  $10,567.74 y $10,567.75. En la rama de cálculo las dos rutas suman los costos de la misma manera.
- **Comparar con el año pasado alrededor de un 29 de febrero.** Febrero de 2028 pedía del 1 de febrero al 1 de marzo de 2027. Lo
  corrige `getSamePeriodLastYear` en la rama de cálculo, por medio de `hooks/use-date-filter.ts`, que es el que usa el panel.
- **El botón flotante de Lara tapa cosas al final de la página.** A 768, 1024, 1280 y 1440 la flecha de Actividad Reciente, y a
  768 y 1280 la de Simular Escenarios. La rama de piezas deja espacio abajo en todos los anchos
  (`components/layouts/AppLayout.tsx:159`).
- **Textos cortados en los filtros,** como "Mismo período año pasado". La rama de piezas quita ese límite.
- **La X de los diálogos** medía 16x16 y se llamaba "Close" en español. La rama de piezas la deja en 44 px y con su texto.
- **"Dialog content"** en inglés para los lectores de pantalla. En la rama de piezas solo queda en
  `components/ui/responsive-modal.tsx:67`, que ninguna pantalla usa.
- **"1 campañas activas"** en `/marketing`. La rama de ajustes ya distingue singular y plural.
- **La clave `expenses.expenses.title`** a la vista en `/expenses`, en los dos idiomas. La rama de costos ya la cambió.

## Para quien junte las ramas

- Con la rama de cálculo chocan once textos de `messages/es.json` y `messages/en.json`. Cualquiera de las dos versiones
  funciona. Las de esta rama distinguen singular y plural. En `reports.advanced.revenuePredictions.insufficientData` su número
  pasa a ser de meses completos con ingresos, así que ahí conviene su frase con el plural de esta.
- "Todo el tiempo" cuenta los días y los costos desde 2020 hasta que la ruta de ingresos de la zona de cálculo mande desde qué
  día hay datos. Mientras tanto dice "0.0/día" y "-99%". Al juntarlas se corrige solo.

Lo que sigue salió de leer las ramas, sin probarlo en la app:

- "Este año" llega hasta hoy en esta rama y hasta el 31 de diciembre en la de piezas. El panel lo va a tratar como un período
  en curso.
- Las ramas de piezas y de ajustes cambiaron los mismos 52 textos de `messages/es.json` y los dejaron distintos. Son de equipo,
  copias de seguridad, ajustes y mensajes. La de piezas sobre todo puso acentos, y la de ajustes los volvió a redactar para esas
  pantallas, así que conviene la de ajustes.
- "Todo el tiempo" empieza en 2000 en la rama de cálculo, y en 2020 o sin fecha en la de piezas. El panel acepta las tres.
- Con la rama de plataforma, cuando falla una petición sale su aviso "Algunos datos no se pudieron cargar. Reintentar" además
  del aviso del bloque. Son dos avisos para la misma falla.

## Dudas

- **LTV/CAC con publicidad pagada, pacientes nuevos y nada facturado.** Hoy dice "Crítico, 0.0x" y que no es sostenible. Puede
  que solo sea muy pronto para medirlo. Sale de `app/api/analytics/marketing-metrics/route.ts:173-174`.
- **Clínica con costos y sin ajustes de tiempo.** Enseña "13 / 20" y "20 días laborales al mes" sin decir que ese 20 es un
  supuesto (`panel/break-even.ts:58` y `83`). La original usaba el mismo 20.
- **El título de la meta encimado con su etiqueta de estado,** con la letra al 130%. Se midió una sola vez y no se confirmó.

## Qué se revisó en la segunda pasada

**Sin errores:**

- Las cuentas hechas a mano contra la pantalla en muchos períodos, con el centavo de arriba como única diferencia. Los puntos de
  las gráficas y los montos de la actividad reciente.
- El cambio de medianoche y de mes, y veinte horarios de trabajo distintos.
- Ceros, pérdidas, 24 meses, treinta campañas y cantidades en millones, a 360, 768 y 1280, en claro y oscuro. Lo que sí salió
  mal con esos datos son los puntos 16, 19 y 21.
- Todo el panel con Tab a 1280, los filtros y las pestañas con flechas, y las ayudas con teclado.
- El diálogo de la meta: 27 maneras de escribir el monto, doble clic y fallas al guardar.
- Cada petición de las cuatro pestañas contestando 500, 403 y 404, sin red y sin datos. La sesión, las clínicas y los permisos
  fallando.
- `/reports` y su regreso, la clínica vacía, la de un solo dato en los bordes del mes y las comparaciones en inglés.

**Sin revisar:**

- El cambio de hora, con zonas como Madrid y Tijuana.
- Cinco cambios rápidos de período con las respuestas llegando en desorden.
- El simulador de `/equilibrium` solo con teclado.
- Siete cifras a 320 en oscuro, y las predicciones con el teléfono acostado.
- Las ayudas y los menús a 1920.
- Teléfonos de verdad, Safari, el teclado en pantalla y los lectores de pantalla.
- Cambiar de espacio de trabajo con el panel abierto, y la publicación de una versión nueva mientras alguien lo usa.

**Cosas pequeñas que se vieron y se dejaron:**

- Los porcentajes enteros de las rebanadas a veces suman 99 o 101.
- Las cantidades grandes de pacientes y tratamientos no llevan separador de miles.
- Una clínica en otra moneda lee "$1" y "peso" en los ejemplos de las ayudas.
- Si falla `/api/services`, las listas de Pacientes y Capacidad dicen "Servicio" y un código en lugar del nombre.
- El texto de las pestañas sin elegir tiene un contraste de 4.40, y lo recomendado es 4.5. Viene del tema de toda la app.
- A 360, la gráfica de ROI no enseña todas las marcas de su eje.

## Números para comprobar

Clínica QA Dental Centro, mayo de 2026, con el reloj del navegador en el 20 de mayo a mediodía:

| Dato | Valor |
|---|---|
| Meta mensual | 86%, $77,750.00 de $90,092.30 |
| Punto de equilibrio | $75,076.92 |
| Ingresos y gastos | $77,750.00 y $10,900.00 |
| Pacientes atendidos y nuevos, hasta el 20 | 20 y 20 |
| Tratamientos | 31, 30 completados |
| Utilidad bruta | $75,560.00 (95.6%) |
| Ganancia real | $66,850.00 (86.0%) |
| Ticket promedio | $2,633.33 |
| CAC, valor por paciente y ROAS, hasta el 20 | $330.00, $2,500.00 y 7.6x |
| Del 14 al 20 de mayo | $20,500.00 y 7 pacientes |
| Semana del 18 al 24 de mayo | $32,500.00 |
| Abril | $0.00 |

Los datos de prueba tienen tratamientos completados después del 20. Con el reloj en junio, Mes pasado dice 30 pacientes, CAC
$220.00, valor por paciente $2,633.33 y ROAS 9.5x.

Con metas propias: $150,000 da 52% y 16 días al ritmo actual con 9 por delante, $200,000 da 27 días, $95,000 da 4 días y
$80,000 da 97%. Guardar una meta de verdad cambia los ajustes de la clínica de prueba, así que después va
`npm run dev:cloud -- --reseed`.

Las otras dos clínicas no vienen en los datos de prueba, así que hay que crearlas desde la app. Una está vacía. La de un solo
dato tiene una paciente, un tratamiento completado de $800.00 el 12 de mayo, un gasto de $300.00 y un costo fijo de $10,000.00.

## Cosas que conviene saber

- Un globo de una gráfica se queda quieto si el reloj del navegador de prueba está detenido.
- El costo variable automático usa los últimos 90 días del reloj del servidor, así que con el reloj simulado sale el 35% por
  defecto.
- `messages/en-overrides.json` y `messages/es-overrides.json` le ganan a `en.json` y `es.json`.
- Cada navegador de prueba tiene que iniciar sesión por su cuenta, porque el pase de sesión cambia con cada uso.
