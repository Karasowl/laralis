# Que la app se entienda (0.11.0)

**Tareas:** TASK-20261225-app-is-clear, TASK-20261225-outside-work, TASK-20261225-google-calendar

## Contexto

Con el panel y la publicidad corregidos en la 0.10.0, Ismael pidió buscar lo mismo en toda la app: "la app a veces no se entiende".

## Problema

Se recorrieron todas las pantallas leyendo el código, y otra vez con una copia de los datos de una clínica. Salieron 78 puntos de estas clases:

- El mismo dato con dos nombres, o dos datos con el mismo nombre.
- Números que se contradecían entre pantallas, o que no decían qué contaban.
- Una meta mensual que nadie puso: el punto de equilibrio más 20%.
- Avisos que no decían qué hacer ni cuál era el problema.
- Interruptores que no mostraban su estado real, y casillas de permisos que no cambiaban nada.
- Promesas que la app no cumple, como copiar las citas a Google Calendar.

## Causa raíz

Cada pantalla se escribió por su cuenta y con las palabras del código (margen, ROI, CAC, utilidad, activos). No había una lista de palabras comunes, y varias cuentas se rehacían en cada lugar.

## Qué cambió

- **Palabras.** Un solo glosario para las cuatro zonas: "lo que te cuesta", "tiempo de consultorio", "te queda", "aparatos y mobiliario", "citas sin cerrar". En el menú, "Mercadotecnia" es "Campañas" y los costos están juntos en "Tus costos". La pestaña "Marketing" del panel es "Publicidad".
- **Panel.** Cada monto dice qué cuenta. Solo la meta dice si el mes va bien o mal. Los pronósticos y lo que paga un paciente usan el dinero cobrado. Fechas ya terminadas no dicen cuánto "necesitas". La frase de Rentabilidad que explicaba una diferencia ya no sale cuando se gastó más de lo previsto.
- **Costos.** La meta es el punto de equilibrio exacto, salvo que la persona ponga la suya. Lo planeado contra lo real ya no cuenta los pagos al laboratorio o a especialistas, ni los insumos.
- **Publicidad.** Lo que regresó se dice en pesos y no en porcentaje. Un gasto que se quedó en "Otros" con el concepto "Marketing" ya cuenta como publicidad.
- **Servicios e insumos.** Debajo del precio sale cuánto queda, con aviso si es poco o si se pierde. Las porciones de un insumo nuevo se piden, ya no empiezan en 1.
- **Tratamientos y pacientes.** Las citas de días pasados se cuentan y se cierran desde ahí. La ficha dice cuánto ha pagado el paciente y cuánto debe.
- **Configuración.** Solo queda lo que funciona. Los respaldos dicen qué traen. Google Calendar no se ofrece mientras las citas no se copien. Quien lo tenía conectado lo puede desconectar.

## Archivos tocados

- Cálculos: `lib/calc/{equilibrium,planned-vs-actual,outside-work,marketing,marketing-summary,channel-roi,ad-verdict,profit,visit-value,first-half}.ts`, `lib/analytics.ts`.
- Convex: `convex/lib/accessRules.ts` y `convex/treatmentList.ts`. No cambia ningún campo ni tabla.
- Pantallas y textos de `app/`, `components/` y `messages/`.

## Antes y después

| Dónde | Antes | Ahora |
| --- | --- | --- |
| Meta del mes sin meta propia | Punto de equilibrio + 20% | Punto de equilibrio |
| Pagos al laboratorio en lo planeado | Contaban como fijos si nadie los marcaba | No cuentan, aunque nadie los marque |
| Insumos en lo planeado | Contaban como fijos si nadie los marcaba | No cuentan, salvo que haya insumos en Costos fijos |
| "Te deben" en Rentabilidad | Precio menos lo cobrado | El mismo saldo que Tratamientos. Lo que dice Pagado con menos dinero anotado va en su propio renglón |
| Gasto en "Otros" que dice "Marketing" | No contaba como publicidad | Cuenta |
| Precio propuesto en Tratamientos sin precio guardado | Costo + 60% | Costo + 40%, igual que en Servicios |
| Citas viejas sin cerrar | Una tasa de finalización | Cuántas son y un botón para cerrarlas |

## Cómo probar

1. `npm run test:dental` y `npm run i18n:check:dental`.
2. Abrir Panel, Punto de equilibrio y Gastos en el mismo mes: la meta y lo planeado contra lo real deben coincidir.
3. En Tratamientos, tocar "Citas sin cerrar" y cerrar una con "Ya se hizo".
4. En Configuración, abrir Citas: el interruptor debe mostrar lo que está guardado.

## Riesgos y rollback

- Convex va primero. Sin él, la tarjeta de citas sin cerrar no aparece y el interruptor de las citas sigue sin mostrar su estado. Lo demás funciona.
- No cambia cómo se guarda nada. Para volver atrás basta con volver a la 0.10.0.

## Siguientes pasos

- TASK-20261225-outside-work: que el gasto del laboratorio o del especialista se proponga al completar el tratamiento.
- TASK-20261225-google-calendar: copiar las citas a Google Calendar desde Convex, y entonces volver a ofrecerlo.
