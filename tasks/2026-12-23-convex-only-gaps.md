---
id: TASK-20261223-convex-only-gaps
title: Arreglar lo que sigue dependiendo de Supabase y destapó Cypress
status: done
priority: P1
estimate: M
area: data
parent: null
links: [TASK-20260731-supabase-dependency-sweep, TASK-20260728-supabase-raw-clients, TASK-20261223-cloud-environment, TASK-20261223-debug-general]
---

## Descripción

El 2026-12-23 se corrieron los 43 archivos de `cypress/e2e/stage` contra un Convex local, sin Supabase, que es como corre
producción. En `main` pasaban completos 20.

El 2026-12-24 se corrieron con el paquete completo de la 0.9.0. Pasaron completos 38. Los otros 5
eran de avisos a pacientes o al equipo, que estaban en espera por orden de Ismael. El detalle está en "Corrida final" de
`docs/devlog/2026-12-24-cypress-union.md`.

## Los avisos, resueltos el 2026-12-25

Los cinco archivos que faltaban (17, 35, 37, 39 y 40) pasan completos con la 0.9.2. Qué pasaba y qué cambió está en
`docs/devlog/2026-12-25-patient-notices.md`, junto con lo que falta decidir.

## Pregunta sobre los pagos parciales, ya contestada

19 y 21: la app suma a los ingresos del mes lo que ya se pagó de un tratamiento a medias, y las dos pruebas esperaban que no.
Ismael decidió el 2026-12-24 que **sí cuenta**, porque es el dinero que entró. En la clínica ficticia son $77,750.00. Las dos
pruebas, `docs/qa/oracles.md` y `docs/qa/numeric-oracles.md` ya esperan esa cantidad.

La otra pregunta que había aquí ya tiene respuesta en el código: los promedios por día se dividen entre los días
trabajados, y la prueba 19 lo comprueba así.

## Resuelto

Lo que fallaba en `main` y arreglaron las zonas:

| Prueba | Qué pasaba |
| --- | --- |
| 00 | Al registrar un correo que ya existe, el mensaje no lo decía |
| 04 | No se podía borrar una clínica |
| 05 | Se negaba el acceso con 503 y 404 en vez de 403 |
| 13 | El gasto nuevo no traía `auto_processed` |
| 16 | La configuración inicial no reconocía los costos fijos ni los activos |
| 17 | La tarea que completa las citas daba 500 |
| 18, 21 | El modo de prueba de Lara daba 500 |
| 20 | Tras un rechazo, la clínica ajena quedaba como activa y la persona dejaba de ver la suya |
| 25 | No se podía borrar la cuenta |
| 28 | Se aceptaba una cita encimada |
| 32 | Exportar y desactivar la verificación en dos pasos daban 500 |
| 34 | La bandeja de WhatsApp salía vacía |
| 37 | Sin aviso push de inventario bajo |
| 38 | El mensaje de prueba de WhatsApp no se guardaba |
| 41 | La conversación anterior de Lara no abría |

Lo que se rompió o se notó al juntarlas, arreglado el 2026-12-24:

| Prueba | Qué pasaba |
| --- | --- |
| 00 | Una acción de Lara pedida sin sesión contestaba 400 en vez de 401 |
| 42 | Sin internet, la entrada culpaba al correo y a la contraseña |
| Ninguna | Al cerrar sesión sin internet, la sesión seguía abierta y no se avisaba |
| 24 | En los formularios de paciente y de servicio, las cajas de una misma fila no empezaban a la misma altura |
| 32 | En la app local no se podía activar la verificación en dos pasos |

## Pruebas que se pusieron al día

- 07, 23, 24, 33 y 35, que estaban en esta lista. La 35 tiene un caso que solo se puede probar en una versión de producción y
  en desarrollo sale como pendiente.
- 00, 05, 16, 31 y 42, porque la app cambió a propósito. El motivo de cada una está en la bitácora.

## Criterios de Aceptación

- [x] Un recordatorio enviado queda como enviado en Convex y no sale dos veces
- [x] Cada fallo de la app tiene arreglo o una decisión escrita de no hacerlo
- [x] Los 43 archivos pasan con `npm run dev:cloud -- --cypress`. Pasaban 38 el 2026-12-24 y los otros 5 pasan desde el 2026-12-25
