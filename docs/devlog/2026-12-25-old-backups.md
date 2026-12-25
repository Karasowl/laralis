# Borrar los respaldos de más de 30 días

TASK-20261225-old-backups. Versión 0.9.1.

## Contexto y problema

La pantalla de Respaldos dice que se conservan 30 días y luego se eliminan, pero ninguna versión los había borrado y se
juntaron cientos. La 0.9.0 los iba a borrar de golpe la primera noche. Como no tiene vuelta atrás, se publicó sin ese
borrado y se le preguntó a Ismael, que lo aceptó.

## Causa

Hasta la 0.8.1, la limpieza buscaba los respaldos vencidos en Supabase, que ya no responde.

## Qué cambió

- `app/api/cron/snapshots/route.ts` guarda primero el respaldo del día de todas las clínicas y después borra los viejos. Si se acaba
  el tiempo, ninguna se queda sin su respaldo y lo que falte se borra la noche siguiente.
- Una clínica cuyo respaldo del día falló conserva los viejos.
- Se borra primero el archivo y después su fila. Al revés, un corte a la mitad dejaba un archivo con datos de pacientes que nadie
  volvía a encontrar. Lo encontró la revisión de este cambio.
- Los que una persona hizo a mano se quedan, porque a Ismael solo se le preguntó por los de cada noche.
- La respuesta de la tarea dice cuántos borró (`cleanedUp`) y en cuántas clínicas no pudo (`cleanupFailed`).

## Antes y ahora

| | 0.9.0 | 0.9.1 |
| --- | --- | --- |
| Respaldos automáticos de más de 30 días | Se quedan | Se borran cada noche, con su archivo |
| Respaldos hechos a mano | Se quedan | Se quedan, y la pantalla ya lo dice |
| Respaldo sin fecha | Se queda | Se queda |

## Cómo probar

`npx vitest run app/api/cron/snapshots lib/snapshots` desde `apps/dental`.

## Riesgos y cómo volver atrás

Lo borrado no se recupera. Revertir el commit solo evita que se borren más. No cambia nada en `convex/`, así que no hay que
publicar Convex.
