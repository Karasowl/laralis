# Meta de ganancia y cobros del mes

TASK-20261231-profit-goal · [Cambios de la rama](https://github.com/Karasowl/laralis/compare/main...feat/monthly-profit-goal) · 0.13.0

## Qué cambió

El panel solo permitía fijar cobros. Presentaba la ganancia como definitiva aunque incluyera un costo externo estimado. Era fácil restar ese costo dos veces o tomar el 100% del punto de equilibrio por una ganancia.

- En el panel y en Punto de equilibrio se puede elegir cuánto cobrar o cuánto ganar al mes. En el segundo caso, se suman la ganancia y los costos fijos con depreciación. Se divide por la fracción que queda después de los costos variables. El porcentaje mide los cobros necesarios.
- La API de Tiempo guarda solo la opción elegida. El campo es opcional en el [esquema v12](../database/schemas/SCHEMA-v12-2026-12-31.md).
- El panel y Rentabilidad distinguen las estimaciones. Los cobros cuentan en el mes del tratamiento. La proyección de citas abiertas incluye los costos externos de esas citas.

## Cómo probar

Con $20,000 de costos fijos y 25% de costos variables, elegir "Quiero ganar" y escribir $10,000. Se deben mostrar $40,000 al mes y $2,000 por día para 20 días. Subir los costos fijos a $23,000. Al recargar, la ganancia sigue en $10,000 y el cobro sube a $44,000. Volver a cobros o borrar la meta. Editar el horario y verificar que se respete la elección.

Las pruebas de `lib/calc/profit-goal`, `app/api/settings/time/route`, `app/equilibrium/page.texts`, `PeriodOverview` y `EarningsCard` cubren la cuenta y las pantallas. Los mensajes principales son `dashboardComponents.breakEvenProgress.owner.profit`, `editGoal.profitAmount` y `dashboardComponents.earnings.estimated`.

## Límites y reversión

El cálculo depende de los costos configurados. Si falta historial de tratamientos, se avisa del supuesto del 35%. El resultado del período usa gastos registrados y costos externos estimados. No reconstruye el flujo de caja. Al volver a la versión anterior se ignora el campo nuevo y las clínicas que eligieron ganancia verán el punto de equilibrio. Conservar el campo para recuperar la meta.
