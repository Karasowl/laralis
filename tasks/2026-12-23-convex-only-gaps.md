---
id: TASK-20261223-convex-only-gaps
title: Arreglar lo que sigue dependiendo de Supabase y destapó Cypress
status: backlog
priority: P1
estimate: L
area: data
parent: null
links: [TASK-20260731-supabase-dependency-sweep, TASK-20260728-supabase-raw-clients, TASK-20261223-cloud-environment]
---

## Descripción

El 2026-12-23 se corrieron los 43 archivos de `cypress/e2e/stage` contra un Convex local, sin Supabase, que es como corre
producción. Pasan completos 20. Los otros 23 ya fallaban antes. Aquí está la causa de cada uno.

Las causas salen de las pruebas y del código. No se comprobaron en producción, salvo la de los recordatorios: en la copia
de los datos reales del 2026-12-23 hay 3 y los 3 están cancelados, así que hoy no se está repitiendo ninguno. Las 4 clínicas
tienen los recordatorios activados, por lo que puede pasar con la próxima cita que genere uno.

## Fallos de la app

Los primeros cinco se revisaron además leyendo el código.

| Prueba | Qué pasa | Dónde |
| --- | --- | --- |
| 17 | El recordatorio de cita se envía, pero se marca como enviado en Supabase y en Convex queda pendiente. El cron corre cada 15 minutos, así que lo repetiría hasta la hora de la cita | `app/api/cron/send-reminders/route.ts` |
| 34 | La bandeja de WhatsApp solo lee y escribe en Supabase. Sale vacía | `app/api/inbox/*`, `app/inbox/InboxClient.tsx` |
| 28 | Se acepta una cita encimada. Solo detecta choque si la hora es idéntica | `app/api/treatments/route.ts` |
| 25 | No se puede borrar la cuenta. La sesión y el código dependen de Supabase Auth | `app/api/auth/delete-account/route.ts` |
| 04 | No se puede borrar una clínica, contesta 404 | `app/api/clinics/[id]/route.ts` |
| 32 | Exportar da 500 si un activo no tiene `disposal_value_cents`. Desactivar la verificación en dos pasos da 500 | `lib/export/checksum.ts`, `/api/settings/security/mfa` |
| 17 | El cron que completa citas da 500 | `/api/cron/complete-appointments` |
| 40 | La cola de reintentos no procesa ninguno | `lib/notifications/retry-queue.ts` |
| 39 | El aviso de correo rebotado contesta 403 | `lib/email/webhooks.ts` |
| 35, 38 | No se guardan el estado "entregado" de WhatsApp ni el mensaje de prueba | `lib/whatsapp/service.ts`, `/api/settings/notifications/test-whatsapp` |
| 37 | Sin aviso push de inventario bajo ni de tratamiento nuevo | `/api/supplies`, `/api/treatments` |
| 41 | La conversación anterior de Lara no abre, contesta 404 | `/api/ai/sessions/[id]` |
| 18, 21 | El modo de prueba de Lara cuenta tablas en Supabase y da 500 | `app/api/ai/query/route.ts` |
| 16 | La configuración inicial no reconoce los costos fijos ni los activos, porque no se guarda `is_active` | `/api/setup/status`, `/api/fixed-costs`, `/api/assets` |
| 20 | Tras un 403 de una clínica ajena, esa clínica queda como activa y el usuario deja de ver la suya | Cookie de clínica activa |
| 05 | Se niega el acceso, pero con 503 y 404 en vez de 403 | `app/api/ai/query`, `/api/workspaces/[id]` |
| 13 | El gasto nuevo no trae `auto_processed` | `/api/expenses` |
| 00 | Al registrar un correo que ya existe, el mensaje no lo dice | `hooks/use-auth.ts` |

## Decisión de Ismael

- 19 y 21: si un pago parcial cuenta en los ingresos del mes. La app lo suma y la prueba no. También si el promedio de
  pacientes por día se divide entre todos los días del mes.

## Pruebas desactualizadas

- 07: fijar el idioma en español antes de la captura.
- 23: abrir mayo de 2026, donde están los datos. El caso de ingresos además es inestable.
- 24: regenerar 4 imágenes de referencia.
- 33: buscar el título dentro del contenido y no en el menú oculto.
- 35: los avisos sin firma solo se rechazan con `NODE_ENV=production`, y `dev:cloud` corre en desarrollo.

## Criterios de Aceptación

- [ ] Un recordatorio enviado queda como enviado en Convex y no sale dos veces
- [ ] Cada fallo de la app tiene arreglo o una decisión escrita de no hacerlo
- [ ] Los 43 archivos pasan con `npm run dev:cloud -- --cypress`
