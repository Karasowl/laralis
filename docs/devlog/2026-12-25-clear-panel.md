# El panel contesta cuánto se ganó y si la publicidad sirvió

Tarea: TASK-20261225-clear-panel. Versión 0.10.0.

## Contexto

Quien abre el panel llega con dos preguntas: cuánto se ganó de verdad y si la publicidad trajo pacientes. El panel tenía los
números, pero no la respuesta.

## Problema

- **Dos ganancias en la misma tarjeta.** "Desglose de Ganancias" restaba gastos de lo cobrado y, abajo, costos configurados de lo
  facturado. Terminaba con dos resultados y la diferencia entre los dos.
- **Una ganancia inflada sin aviso.** La ganancia real solo resta lo que está en Gastos. Si nadie registra el pago de un especialista
  o de un laboratorio, ese dinero aparece como ganancia. Tampoco decía que hay citas pasadas, ya pagadas, que no cuentan porque nadie
  las cerró.
- **Rentabilidad decía otra cifra.** Muestra lo que dejaron los tratamientos según su costo calculado, y no explicaba por qué no
  coincide con la ganancia real.
- **La publicidad sin campaña no se podía ligar.** Había un renglón "Sin campaña" y ninguna manera de corregirlo ahí.
- **Un objetivo que nadie puso.** El costo por paciente nuevo se comparaba con un tercio del valor de un paciente, presentado como
  si fuera una meta de la clínica. La gráfica no decía que bajar es mejor.
- **Un retorno inflado.** El total usaba solo las campañas con gasto ligado. Mientras menos se ligaba, mejor se veía.

## Qué cambió

### Ganancia

- `EarningsCard`: una cifra, una frase con lo cobrado y lo gastado, y lo que falta para que esté completa: citas pasadas sin cerrar
  y trabajo de laboratorio o de especialistas que los tratamientos costaron y que no está en Gastos. Cada cosa lleva a la pantalla
  donde se arregla y al final dice de cuánto sería la ganancia.
- `PriceCheckCard`: la segunda mitad de la tarjeta vieja, sola y con su pregunta: "¿Tus precios cubren tus costos?".
- `ProfitBridgeCard`, en Rentabilidad: los pasos que llevan de la ganancia de los tratamientos a la ganancia real. Siempre suman.
- Se quitó "Utilidad Bruta" del panel. Era una tercera ganancia.

### Cómo se reconoce el trabajo de fuera

No hay un campo que lo diga. Se captura como un insumo de una porción dentro de la receta del servicio. `isOutsideWork` lo reconoce
por su categoría o por su nombre, y `summarizeOutsideWork` lo compara con los gastos que hablan de laboratorio o de especialistas, o
que nombran a alguien de las recetas. Es una estimación y la tarjeta lo dice así. Una marca en el insumo sería más segura.

### Publicidad

- Un gasto se liga entero a una campaña (`campaign_id`) o se reparte (`campaign_shares`). El gasto sigue siendo uno solo y la suma no
  puede pasar de su monto. Esquema v10.
- La pestaña abre con la respuesta, en palabras.
- El costo por paciente nuevo se compara con el promedio de la propia clínica, y el promedio solo mira los meses con publicidad
  anotada. Quien llegó en los demás parece gratis y haría ver caro cualquier mes. Si el período tiene pacientes nuevos en un mes sin
  publicidad anotada, no se compara. Un mes así tampoco se dibuja en cero, que se leería como el mejor de todos.
- El retorno total cuenta también la publicidad sin ligar.

### Datos de pacientes

La bandeja de mensajes y el aviso de correo repetido mandan solo lo que la pantalla usa.

## Qué hay que publicar

Cambia `apps/dental/convex/recurringExpenses.ts`: un gasto recurrente repartido copia su reparto al mes siguiente. Convex se publica
antes que la app con `npm run convex:prod -- --deploy`. No hay datos que migrar.

## Cómo probar

`npx vitest run lib/calc components/dashboard app/api/analytics app/api/marketing app/api/expenses app/api/inbox app/api/patients`
desde `apps/dental`.

## Riesgos y cómo volver atrás

- Revertir la versión no borra los repartos, pero la app anterior vería esos gastos como "Sin campaña".
- El reconocimiento del trabajo de fuera puede fallar con un nombre raro. Solo afecta el aviso, nunca la ganancia real.

## Siguientes pasos

- TASK-20261225-outside-work: marcar el trabajo de fuera y proponer su gasto al completar el tratamiento.
