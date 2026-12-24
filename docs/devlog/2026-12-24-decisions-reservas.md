# Decisiones de la depuración: solicitudes de la página pública y calendario

- Tarea: TASK-20261224-debug-decisions, parte de TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `claude/reglas-ismael-nube-dgi7l9`, que sale de `debug/union-2026-12-23`
- Versión: la sube quien junta las cinco partes
- De dónde salen: "Decisiones para Ismael" de la [bitácora de pacientes](2026-12-23-debug-pacientes.md), números 1, 10, 11, 12, 23, 24, 25 y 36

## Contexto

Una clínica puede compartir su página de reservas. El paciente elige servicio, día y hora, deja su contacto y manda una **solicitud**. No es una
cita todavía: alguien de la clínica tiene que confirmarla. La depuración general dejó ocho dudas sobre ese recorrido e Ismael ya las contestó.

## Problema

- La solicitud se guardaba y apartaba la hora, pero ninguna pantalla la enseñaba. Un paciente pedía las 10:00 del 5 de marzo, la página le decía
  que la clínica la revisaría, y en la clínica nadie la veía.
- Al confirmarla, la app elegía sola la ficha del paciente aunque el nombre coincidiera solo en parte o hubiera dos fichas iguales.
- La página ofrecía horas pegadas a las citas, sin respetar los minutos entre citas de Ajustes, y dejaba de ofrecer huecos que sí estaban libres.
- Se podía reservar sin dejar teléfono ni correo.
- Si el servicio subía de precio antes de confirmar, al paciente se le cobraba el nuevo y no el que vio.
- Una clínica sin costos configurados confirmaba citas que parecían pura ganancia, sin ningún aviso.

## Causa

Las dos acciones, confirmar y rechazar, ya existían en el servidor desde que se hizo la página pública, pero nunca se les hizo pantalla. Lo demás
sale de ahí: sin alguien que mire la solicitud, la app decidía sola la ficha, el precio y el costo.

## Qué cambió

### 1. Las solicitudes se ven en el calendario, con Confirmar y Rechazar (`47745fd2`, datos)

- La solicitud sale en las vistas de mes, semana y día, en morado y con su propio icono. Una cita sigue igual que antes.
- Arriba del calendario, "3 solicitudes por confirmar" abre la lista de todas, de cualquier mes. Las que ya pasaron van al final, no apartan lugar
  y solo se pueden rechazar.
- Al tocar una se ve quién es, qué pidió, cuánto cuesta, su teléfono para llamar o escribir, su correo y su nota, y si la hora sigue libre.
- Confirmar la vuelve una cita por cobrar. Rechazar pregunta antes y libera la hora.
- La app no le manda ningún mensaje al paciente. La ventana lo dice y pide avisarle.
- El aviso de reserva nueva abre esa solicitud: `/treatments/calendar?booking=<id>`.
- Las dos respuestas piden el mismo permiso, el de agendar citas (`treatments.create`). Antes rechazar pedía el de editar, y recepción podía decir
  que sí pero no que no.
- **Lo importante por dentro.** Antes se guardaban por separado la ficha, la cita y la respuesta. Si algo fallaba a la mitad quedaba una cita sin
  solicitud contestada, y dos personas podían contestar la misma. Ahora todo va en una sola operación de Convex, `answerRequest` en
  `convex/bookingAvailability.ts`: se guarda completo o no se guarda nada, y quien llega segundo se entera de qué contestó el primero.

### 2. Quien confirma elige la ficha (`8c1cf827`, datos)

- La app decide sola únicamente cuando hay una sola ficha con el mismo contacto y el nombre completo. No importan los acentos ni el orden.
- En los demás casos pregunta "¿De quién es esta cita?" y enseña las fichas que se parecen, con su contacto y cuántas citas tienen, y "Ficha
  nueva". No hay nada marcado de antemano, y sin elegir no se confirma.
- También sugiere una ficha con el mismo nombre y otro teléfono. Antes se abría una segunda ficha igual sin decir nada.

### 3. Los minutos entre citas y las horas cada 15 minutos (`6c64806f`)

- Con 15 minutos de margen y una cita de 9:45 a 10:30, la página ofrece desde las 10:45. El margen se respeta antes y después de cada cita y de
  cada solicitud. No se suma a la apertura, al cierre ni a las horas bloqueadas.
- Se ofrece cada 15 minutos lo que esté libre. Con una cita de 10:00 a 10:45, las 10:45 ya aparecen.
- La regla está en un solo lugar, `isTimeFree` de `lib/calendar/booking-rules.ts`. La usan la lista de horas, la revisión al enviar y la que se
  hace al terminar de guardar.
- El margen es de la página pública. Quien agenda o confirma desde la clínica puede dejar dos citas pegadas.

### 4. Teléfono o correo, el que quiera (`bea739d9`)

- Hace falta al menos uno. Si la clínica tiene encendido "Pedir el teléfono", el teléfono sigue siendo obligatorio.
- El servidor pide lo mismo que la pantalla.

### 5. El precio es el del día en que se pidió (`a8e025b4`, datos)

- La página siempre enseña el precio, así que la solicitud lo guarda en `quoted_price_cents`. Lo lee el servidor de su propio catálogo. El
  navegador nunca lo manda.
- La cita nace con ese precio y con ese saldo. Si hoy cuesta otra cosa, la ventana lo dice: "Es el precio que vio el paciente al pedirla. Hoy
  cuesta $1,700.00."

### 6. Confirmar sin costos configurados (`7fff577f`)

- Se puede. Antes de confirmar avisa que la ganancia de esa cita va a salir más alta de lo que es, y a quien puede abrirlas le enseña las dos
  pantallas que faltan: Configuración de Tiempo y Costos Fijos.
- El costo de una cita se congela al crearla, por eso el aviso dice "completa antes".

### Encontrado al probar

- Rechazar una solicitud terminaba diciendo "Su hora vuelve a estar libre" aunque ahí ya hubiera una cita (`9d017c83`). Ahora lo dice solo cuando
  es cierto.

## Campos y tablas nuevas de Convex

| Dónde | Campo | Tipo | Quién lo escribe |
| --- | --- | --- | --- |
| `public_bookings` | `quoted_price_cents` | entero en centavos, o `null` | `POST /api/public/book` al recibir la solicitud |

No hay tablas nuevas. El respaldo, la exportación y el borrado de la clínica trabajan con la fila completa, así que ya incluyen el campo.

Función nueva de Convex: `bookingAvailability.answerRequest`. `checkSlotAvailable` se queda porque la versión publicada todavía la usa.

## Antes y después

| Caso | Antes | Después |
| --- | --- | --- |
| Llega una solicitud | Nadie la ve | En el calendario y en la lista de pendientes |
| Dos personas la contestan a la vez | Se podían guardar las dos respuestas | Gana la primera y la otra ve cuál fue |
| Reserva María Elena con el teléfono de María | La cita iba a la ficha de María | Se elige |
| Cita de 9:45 a 10:30 con 15 minutos de margen | Se ofrecían las 10:30 | Se ofrece desde las 10:45 |
| Hueco a las 10:45 | No se ofrecía | Se ofrece |
| Reserva sin contacto | Se aceptaba | Pide teléfono o correo |
| Limpieza pedida a $1,500, hoy $1,700 | Se cobraban $1,700 | Se cobran $1,500 |
| Clínica sin costos | Confirmaba sin avisar | Confirma y avisa |

## Archivos principales

- Servidor: `app/api/bookings` (`answer.ts`, `pending.ts`, `request-patient.ts`, `route.ts`, `[id]/route.ts`), `app/api/public/book/route.ts`,
  `app/api/public/availability/route.ts`, `convex/bookingAvailability.ts`
- Reglas: `lib/calendar` (`booking-rules.ts`, `schedule.ts`, `answer-request.ts`, `booking-request.ts`, `pending-request.ts`,
  `server-conflicts.ts`)
- Calendario: `app/treatments/calendar` (`use-booking-requests.ts`, `use-request-check.ts`, `use-request-answer.ts`, `use-request-window.ts` y en
  `components` los `Request*.tsx`, `BookingRequests.tsx`, `PatientChoice.tsx` y `SidePanel.tsx`)
- Página pública: `app/book/booking-form.ts`, `app/book/booking-calendar.ts`, `app/book/components/DetailsStep.tsx`

## Textos

- Nuevos: `treatments.calendar.status.request`, `treatments.calendar.requests.*`, `booking.hints.contact`, `booking.errors.contactRequired`
- Cambian: `settings.booking.rules_description`, `settings.booking.buffer_minutes_help`, `settings.booking.require_phone_desc`
- Se va: `booking.hints.emailConfirmation`

## Cómo probarlo

1. `npm run dev:cloud` y entrar como recepción.
2. En otra ventana sin sesión, abrir `/book/qa-dental-centro` y pedir una limpieza.
3. En Tratamientos, Calendario, tocar "solicitudes por confirmar", abrir la solicitud y confirmarla.
4. Buscarla en Tratamientos y en la ficha: pendiente y por cobrar.
5. Pedir otra, rechazarla y volver a la página: la hora se ofrece otra vez.

Pruebas automáticas: `npx vitest run app/api/bookings app/api/public app/book app/treatments/calendar lib/calendar convex/bookingAvailability.test.ts
--coverage.enabled=false` desde `apps/dental`.

## Usos reales, con la app compilada y la clínica ficticia

1. **Citas que ya existían.** Se compararon 18 pantallas con la versión de partida: mes, semana y día, en teléfono, tableta y laptop, con citas
   pendientes, completadas, canceladas, reembolsadas, encimadas, sin hora y pasada la medianoche. Salen idénticas, píxel por píxel.
2. **Pedir y confirmar.** Pedida desde un teléfono de 360 sin sesión, vista por recepción y confirmada. Aparece en el calendario, en Tratamientos y en
   la ficha, y debe $1,500.
3. **Rechazar, doble toque y dos personas a la vez.** La hora vuelve a ofrecerse. El doble toque manda una sola respuesta. Con dos personas gana una y
   la otra lee qué se contestó. Nunca quedan dos citas ni dos fichas.
4. **La misma hora.** Con dos solicitudes la ventana avisa, y al confirmar una la otra ya no se puede. Agendar a mano encima de una solicitud avisa y
   deja guardar, y después la solicitud solo se puede rechazar.
5. **María Elena y José Pérez.** En los dos casos pregunta. La cita queda en la ficha elegida.
6. **Recepción, asistente, doctor y solo lectura.** Los tres primeros contestan. Solo lectura ve la solicitud sin botones, y el servidor tampoco se lo
   permite.
7. **Pegar y deshacer.** Nombre, teléfono, correo y nota pegados desde otra app. Cancelar después la cita libera la hora y la solicitud no reaparece.
8. **Con otros ajustes.** 15 minutos entre citas, teléfono opcional, precio que sube antes de confirmar y clínica sin costos.

También Escape y Atrás, que cierran una ventana a la vez.

## Riesgos y cómo volver atrás

- **Convex se publica antes que la app.** Confirmar y rechazar usan `answerRequest`. Si la app sale primero, las dos fallan con un error y no guardan
  nada a medias.
- Al publicar van a aparecer todas las solicitudes que nadie contestó, también las de hace meses.
- Las que ya estaban guardadas no tienen `quoted_price_cents`. Se confirman con el precio de ese día, como hasta ahora.
- Revertir regresa la app a como estaba. El campo nuevo y la función de Convex pueden quedarse.

## Para después

- El panel cuenta las solicitudes sin contestar como citas del día y de la semana, también las viejas
  (`app/api/dashboard/appointments/route.ts`). Es de la parte de panel.
- Ideas que no se construyeron: confirmar a otra hora, rechazar de una vez todas las que ya pasaron, y abrir desde el aviso la cita que ocupa la
  hora.
