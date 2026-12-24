# Pendientes de la zona panel

Archivo temporal. Sirve para que otra sesión continúe desde esta rama si la que empezó se corta. **Se borra al entregar.**
El encargo completo y sus reglas están en el mensaje con el que se abrió la sesión. Lo ya corregido está en
`2026-12-23-debug-panel.md`.

## Dónde va

- Los errores confirmados están corregidos en el código, con sus pruebas cortas pasando y sin errores de tipos nuevos (187, los
  mismos de `main`). La versión de producción compila y el código inicial de `/` bajó de 437 a 307 kB.
- Las dos revisiones de otro agente (guardar la meta mensual y permisos) ya se hicieron y quedaron sin cambios pedidos. No se repiten.
- Comprobado dentro de la app: números contra los datos crudos, meta mensual, permisos, respuestas que fallan o tardan, teclado,
  marketing, monedas, "Todo el tiempo", días trabajados y la gráfica de servicios.
- Lo que la zona de cálculo encontró en archivos de esta zona está atendido. Además se probó en una copia aparte, sin unir ramas, el
  código de esta rama junto con el de las otras siete: sin errores de tipos en esta zona y con sus 205 pruebas pasando.

## Qué falta, en este orden

1. Mirar las gráficas a 1280 en oscuro y a 360 con pérdidas, con ceros y con siete cifras.
2. **Barrido de tamaños**: 320, 360, 390, 430, 768, 1024, 1280, 1440, 1920 y 844x390, en claro y oscuro, en español e inglés, con la
   clínica de prueba, una vacía y una con un solo dato, comparando con cómo se veía en `main`.
3. **Medir la velocidad** de `main` y de esta rama compiladas para producción, a 360 de ancho, procesador 4 veces más lento y 4G
   lento, y contar las peticiones.
4. **Dos pasadas completas seguidas sin errores nuevos.**
5. **Los cinco usos reales** del encargo.
6. Completar `2026-12-23-debug-panel.md` (le faltan los arreglos desde el commit `fix(access): keep open what each person could already
   read` en adelante y quitar los "pendiente de repetir en la app" de lo ya visto), borrar este archivo y correr una sola vez
   `npm run test:dental`, `npm run typecheck:dental` y `npm run i18n:check:dental`. Lo que ya traía `main`: 10 pruebas rotas y 187
   errores de tipos.
7. No se hace PR. La entrega termina con `CHECKPOINT_READY <sha>`.

## Para quien junte las ramas

- Con la rama de cálculo chocan once textos de `messages/es.json` y `messages/en.json`. Cualquiera de las dos versiones funciona. Las de
  esta rama distinguen singular y plural. En `reports.advanced.revenuePredictions.insufficientData` su número pasa a ser de meses
  completos con ingresos, así que ahí conviene su frase con el plural de esta.
- "Todo el tiempo" cuenta los días y los costos desde 2020 hasta que la ruta de ingresos de la zona de cálculo mande desde qué día hay
  datos. Al juntarlas se corrige solo.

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

Los datos de prueba tienen tratamientos completados después del 20. Con el reloj en junio, Mes pasado dice 30 pacientes, CAC $220.00, valor
por paciente $2,633.33 y ROAS 9.5x.

Con metas propias: $150,000 da 52% y 16 días al ritmo actual con 9 por delante, $200,000 da 27 días, $95,000 da 4 días y $80,000 da
97%. Guardar una meta de verdad cambia los ajustes de la clínica de prueba, así que después va `npm run dev:cloud -- --reseed`.

## Cosas que conviene saber

- Un globo de una gráfica se queda quieto si el reloj del navegador de prueba está detenido.
- `next/dynamic` solo compila si sus opciones van escritas dentro de cada llamada. Tipos y pruebas no lo detectan.
- El costo variable automático usa los últimos 90 días del reloj del servidor, así que con el reloj simulado sale el 35% por defecto.
- `messages/en-overrides.json` y `messages/es-overrides.json` le ganan a `en.json` y `es.json`.
- Cada navegador de prueba tiene que iniciar sesión por su cuenta, porque el pase de sesión cambia con cada uso.
