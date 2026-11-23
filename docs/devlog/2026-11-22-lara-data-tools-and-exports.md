# Lara busca en todos los registros, y las exportaciones vuelven a servir

**TASK**: TASK-20261122-lara-data-tools, TASK-20261122-lara-query-history, TASK-20261122-export-fixes
**Versión**: 0.8.0

## Contexto

Con Lara funcionando de nuevo (0.7.4), una pregunta sencilla ("¿cuántos pacientes vinieron desde octubre por campaña?") respondió "0 atribuidos a campaña". El mismo día fallaron las dos exportaciones de datos.

## Problema y causa raíz

### Lara no veía los datos

Antes de cada pregunta la app le pegaba un resumen fijo: últimos 30 días, hasta 100 pacientes, sin `campaign_id` ni "referido por". Además el prompt le decía "tienes TODOS los datos" y "nunca digas que no tienes información", así que concluía en vez de admitir el hueco. Tampoco recibía el historial de la conversación.

### El respaldo se cancelaba

`validateMoneyFields` exige enteros en `fixed_cost_per_minute_cents` y `variable_cost_cents`. Postgres los llenaba con `DEFAULT 0`. Los servicios creados directo en Convex no los traían y toda la exportación se cancelaba.

### La exportación para IA salía vacía

`/api/clinic/[clinicId]/export` leía siempre de Supabase, que ya no existe. Cada error se registraba y se seguía, así que entregaba un archivo con 0 registros y la clínica como "Unknown", con código 200. La usan la pantalla de exportación y el icono de descarga de Lara.

## Qué cambió

### Herramientas de solo lectura para Lara (`lib/ai/data-tools`)

- `query_clinic_data`: filtra, agrupa, suma y pagina sobre 15 tablas, cualquier fecha. Une campaña, fuente, quién refirió, paciente y servicio por nombre.
- `describe_clinic_data`: columnas, cuántas están llenas, rangos de fechas y valores existentes.
- La clínica sale de la sesión, nunca del modelo. Se filtra en la consulta y otra vez en cada fila. `clinic_id` ni siquiera es un campo consultable.
- Cada tabla respeta el permiso del usuario. Si no puede ver campañas, tampoco ve el nombre de la campaña en pacientes o tratamientos.
- No hay escritura. Los cambios siguen pasando por la tarjeta de confirmación.

### Ciclo de búsqueda (`lib/ai/query-loop.ts`)

- Hasta 8 rondas y 260 segundos. Al llegar al límite obliga a responder con lo que hay.
- Incluye el historial. Descarta las preguntas sin respuesta, porque reenviar una bloqueada tumbaba la siguiente.
- Devuelve los bloques de razonamiento junto con los resultados, como pide Anthropic.

### Proveedor y chat

- Caché de prompt en modelos `anthropic/*`.
- Un bloqueo de Anthropic (`content_filter`) se muestra como bloqueo, no como error genérico.
- Si Lara propone una acción sin texto, el chat pone uno. Antes el mensaje vacío hacía fallar la siguiente pregunta con 400.
- `t('errors.*')` apuntaba a un espacio de traducción inexistente.

### Exportaciones

- Respaldo: los dos costos faltantes salen como 0, igual que en Postgres. Los servicios nuevos ya se crean con ellos.
- Para IA: lee del backend activo. Si una lectura falla, la exportación falla. Avisa si una tabla llega al tope de 10.000 filas.
- Para IA: se quitan tokens, secretos y datos de notificaciones push. Antes incluía los tokens de Google Calendar.

## Antes vs Después

| | Antes | Después |
|---|---|---|
| Rango de fechas | 30 días | Todo |
| Campaña del paciente | No la veía | Sí |
| "¿y cuánto dejaron los de esa campaña?" | Perdía el hilo | Entiende |
| Respaldo | Error de validación | Descarga |
| Exportación para IA | 0 registros, código 200 | Registros reales o error claro |

## Cómo probar

1. `npx vitest run lib/ai lib/export --coverage.enabled=false`.
2. En Lara: "¿cuántos pacientes vinieron desde octubre por campaña?" y después "¿y cuánto dinero dejaron?".
3. Configuración, Exportar: descargar el respaldo y la exportación para IA, y revisar que los conteos no sean 0.

Verificado con Fable 5.2 real y una clínica inventada de 130 pacientes: los números coincidieron con los calculados aparte. Verificado contra Convex de desarrollo: 15 tablas, exportación para IA y respaldo. No verificado con los datos de producción.

## Riesgos y rollback

- Coste medido: entre 0.08 y 0.24 USD por pregunta con un prompt de 16 mil tokens. El de una clínica real es más grande.
- Cada pregunta que busca tarda entre 9 y 18 segundos.
- El tope de 10.000 filas por tabla viene de Convex. Lara lo avisa.
- Rollback: revertir los commits de 0.8.0. No hay cambios de esquema ni de datos.

## Siguientes pasos

- TASK-20261122-lara-model-selector
- TASK-20261122-lara-sse-buffer
- TASK-20261122-lara-snapshot-cancelled
- TASK-20261122-backup-tokens
