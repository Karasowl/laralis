# Avisos: el recordatorio sale una vez y a su hora

TASK-20261223-convex-only-gaps. Versión 0.9.2. Sin PR.

## Contexto y problema

Los avisos eran lo único que la depuración general dejó en espera. Cinco archivos de Cypress seguían en rojo: 17, 35, 37, 39 y 40.
Al arreglarlos salieron otros fallos del recordatorio que ninguna prueba veía.

## Causa

Los avisos se escribieron para Supabase, que ya no responde. Leían de Convex, pero anotaban en Supabase lo que pasaba. Además,
Supabase tenía disparadores que movían el recordatorio junto con la cita, y en Convex no existen.

## Qué cambió

| Qué pasaba | Ahora |
| --- | --- |
| Un recordatorio enviado seguía pendiente y salía otra vez cada 15 minutos | Se aparta antes de enviarlo. Si algo falla a la mitad, prefiere no salir a salir dos veces |
| La hora se calculaba con el reloj del servidor. El de una cita de las 10:00 salía a las 4:00 | Se calcula con el reloj de la clínica |
| Mover una cita dejaba el recordatorio en el día anterior | Se mueve con ella, y si ya había salido se avisa del nuevo día |
| Una cita reabierta no volvía a tener recordatorio | Lo recupera |
| Una reserva confirmada desde la página pública no tenía recordatorio | Lo tiene |
| El SMS del recordatorio nunca salía, porque se buscaba con otro nombre | Sale cuando la clínica lo tiene encendido |
| Un paciente sin correo no recibía nada | Recibe el SMS, si la clínica lo tiene encendido |
| Los mensajes que fallaban por un momento no se reintentaban | Se reintentan a los 5, 15 y 60 minutos, tres veces como máximo |
| Un correo rebotado contestaba 403 | Queda como rebotado. Un fallo nuestro contesta 500 y el proveedor lo vuelve a mandar |
| Un WhatsApp entregado se quedaba en "enviado" | Queda como entregado, también en la bandeja |
| Un tratamiento nuevo no avisaba a los teléfonos del equipo | Avisa una vez |

La tarea de cada 15 minutos ya no lee completas las tablas de pacientes, tratamientos y servicios. Lee los recordatorios y solo
las filas de los que tocan, que es lo que Convex cobra.

## Archivos

- `app/api/cron/send-reminders/`: `due-reminders.ts` (qué toca), `send-reminder.ts` (enviarlo) y `reminder-sms.ts` (los textos)
- `lib/notifications/`: `reminder-time.ts` (la hora), `schedule-reminders.ts` (seguir a la cita), `rows.ts` (Convex) y `retry-queue.ts`
- `lib/whatsapp/`: `templates.ts` y `delivery-status.ts` salieron de `service.ts`, que pasaba de 600 líneas
- `lib/email/webhooks.ts`, `app/api/webhooks/resend/route.ts`, `app/api/cron/retry-notifications/route.ts`
- `app/api/treatments/created-push.ts`, `route.ts` y `[id]/update-treatment.ts`, `app/api/bookings/answer.ts`

No cambia nada en `convex/`, así que no hay que publicar Convex. El esquema pasa a v9 por el estado `processing`. No hay textos
nuevos de pantalla, solo los de la versión.

## Cómo probar

```bash
npx vitest run lib/notifications app/api/cron app/api/treatments
npm run dev:cloud -- --cypress
```

Con la app abierta, los cinco archivos de Cypress como dice `docs/ENTORNO-NUBE.md`. También se probó en la app: crear una cita,
moverla, cancelarla, reabrirla, y correr dos veces la tarea. La segunda vez no encuentra nada que enviar.

## Riesgos y cómo volver atrás

- **Cuando funcionen las cuentas de Resend y Twilio, empezarán a salir mensajes a pacientes** de las clínicas que tienen los
  recordatorios encendidos. En la copia del 2026-12-25 las cuatro los tienen, y ninguna tenía recordatorios pendientes.
- Un recordatorio que se corta a la mitad se queda en `processing` y no se vuelve a intentar.
- Revertir el commit regresa la repetición. Antes de hacerlo conviene apagar los recordatorios en Configuración.

## Falta

- El correo y el SMS de confirmación al crear, mover o confirmar una cita no salen sobre Convex. No se encendieron: mandarían
  mensajes nuevos a pacientes y lo decide Ismael.
- El recordatorio de 2 horas aparece en los ajustes de SMS, pero nada lo programa.
- Google Calendar tampoco recibe las citas nuevas sobre Convex.
- Verificar el dominio en Resend y activar la cuenta de Twilio (TASK-20261223-sender-accounts).
