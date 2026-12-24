# Pendientes de la zona panel

Archivo temporal. Sirve para que otra sesión continúe desde esta rama si la que empezó se corta. **Se borra al entregar.**
El encargo completo y sus reglas están en el mensaje con el que se abrió la sesión. Lo ya corregido está en
`2026-12-23-debug-panel.md`.

## Dónde va

- El código de los arreglos está escrito, con sus pruebas cortas pasando y sin errores de tipos nuevos (187, los mismos de `main`).
- La versión de producción compila. El código inicial de `/` bajó de 437 a 307 kB.
- **Nada de lo nuevo se ha visto todavía dentro de la app.** Los errores sí se repitieron en la app con el código de `main`.

## Qué falta, en este orden

1. **Comprobar cada arreglo en la app.** En `2026-12-23-debug-panel.md` cada punto sin comprobar dice "pendiente de repetir en la app".
2. **Dos revisiones de otro agente, una por tema.** Miran solo esa parte y piden cambios solo por pérdida de datos o huecos.
   - Guardar la meta mensual: `components/dashboard/panel/MonthlyGoalDialog.tsx`, `goal-amount.ts`, `BreakEvenProgress.tsx`.
   - Permisos: `components/dashboard/panel/use-panel-access.ts`, `DeniedPanel.tsx`, `app/page.tsx`, `app/equilibrium/page.tsx` y
     `app/marketing/page.tsx`.
3. **Medir la velocidad** de `main` y de esta rama compiladas para producción, a 360 de ancho, procesador 4 veces más lento y 4G lento.
4. **Dos pasadas completas seguidas sin errores nuevos**: 320, 360, 390, 430, 768, 1024, 1280, 1440, 1920 y 844x390, en claro y
   oscuro, en español e inglés, con la clínica de prueba, una vacía y una con un solo dato.
5. **Los cinco usos reales** del encargo, comparando con cómo se veía cada pantalla en `main`.
6. Completar `2026-12-23-debug-panel.md`, borrar este archivo y correr una sola vez `npm run test:dental`,
   `npm run typecheck:dental` y `npm run i18n:check:dental`. Lo que ya traía `main`: 10 pruebas rotas y 187 errores de tipos.
7. No se hace PR. La entrega termina con `CHECKPOINT_READY <sha>`.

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

- `next/dynamic` solo compila si sus opciones van escritas dentro de cada llamada. Tipos y pruebas no lo detectan.
- El costo variable automático usa los últimos 90 días del reloj del servidor, así que con el reloj simulado sale el 35% por defecto.
- `messages/en-overrides.json` y `messages/es-overrides.json` le ganan a `en.json` y `es.json`.
- Cada navegador de prueba tiene que iniciar sesión por su cuenta, porque el pase de sesión cambia con cada uso.
