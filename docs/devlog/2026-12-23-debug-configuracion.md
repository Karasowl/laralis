# Depuración de la zona configuración

**Rama**: `claude/ismael-cloud-rules-d7zzqp`
**TASK**: TASK-20261223-convex-only-gaps
**Versión**: la sube el orquestador al juntar las ocho zonas

## Contexto

Ismael pidió depurar toda la app con ocho sesiones a la vez. Esta es la de configuración: cuenta, equipo, respaldos,
exportar e importar, reservas, avisos, mercadotecnia, calendario y bandeja.

Casi todo tenía la misma causa de fondo. La app guarda sus datos en Convex, pero estas pantallas seguían leyendo o
escribiendo en Supabase, que ya no existe. Además, Convex no hace nada por su cuenta: no borra en cascada, no pone
valores por defecto y no revisa permisos. Cada ruta tiene que hacerlo.

## Qué se corrigió

### Respaldos, reinicio y borrado

| Qué veía la persona | Causa | Qué cambió |
| --- | --- | --- |
| Un respaldo decía "listo" y al restaurar faltaban datos, por ejemplo los insumos de cada servicio | Guardaba solo algunas tablas y restauraba fila por fila | El respaldo está completo o no se guarda. Restaurar se hace entero o no cambia nada, y antes guarda una copia de seguridad para poder deshacerlo |
| "Reiniciar datos" prometía vaciar la clínica actual y la ruta borraba todos los espacios de la persona | La pantalla y la ruta hacían cosas distintas | Vacía solo la clínica que se ve y pide escribir su nombre |
| Borrar una clínica contestaba 404 | Le preguntaba a Supabase | Se borra con todo lo suyo en una sola operación |
| Al borrar un espacio quedaban datos sueltos, y quien creaba uno nuevo no podía abrirlo | Nadie borraba en cascada ni daba de alta al dueño | Se borra completo y el dueño queda dado de alta |
| Los respaldos no caducaban, aunque la pantalla decía 30 días | La limpieza escribía en Supabase | Caducan a los 30 días |

Tres casos especiales al restaurar:

- Un respaldo hecho con la versión anterior pudo quedar incompleto. Lo que no traía se deja como está hoy, y se avisa.
- Una cuenta de SMS o WhatsApp que está conectada se queda como está hoy.
- Si otra clínica ya usa la dirección de reservas del respaldo, se queda la de hoy, y se avisa.

**Cómo se comprobó.** En la app, con una clínica que tenía datos en todas las tablas: crear un respaldo, cambiar datos,
restaurar, comparar registro por registro y deshacer. Solo se agrega al historial la línea de quién restauró. También con
4,000 pacientes de notas largas, que tardan unos 5 segundos, y cortando la operación a la mitad en las pruebas: queda
como estaba antes. 49 pruebas en `lib/snapshots`, `lib/workspace-lifecycle.test.ts` y `tests/api/reset.test.ts`.

### Exportar e importar

| Qué veía la persona | Causa | Qué cambió |
| --- | --- | --- |
| Lo importado no era igual a lo exportado: faltaban pagos, descuentos, meses de depreciación, ajustes, categorías y roles | Se copiaban solo las columnas de una lista vieja | El archivo lleva todas las columnas de todas las tablas |
| Un activo sin valor de venta detenía toda la exportación con un error 500 | Un cálculo de verificación no aceptaba vacíos | Se quitó. Una huella detecta si el archivo cambió |
| Si la importación fallaba quedaba medio espacio creado | Escribía fila por fila | Entra completo o no entra nada |
| Después de importar, el dueño recibía "sin acceso" | No quedaba como miembro | Queda como dueño |

El archivo no lleva contraseñas ni llaves. La copia importada queda con los mensajes a pacientes apagados y sin la
dirección de reservas de la clínica original, para que no haya dos clínicas escribiéndole a la misma persona.

Solo entran las clínicas donde la persona puede exportar, incluidas las que estén apagadas, y dice cuántas faltan.

**Cómo se comprobó.** Exportando, importando en un espacio nuevo y comparando los 105 registros de las dos clínicas. Son
iguales, salvo la referencia a los respaldos que guarda el historial, porque los respaldos no viajan en el archivo. La
original no cambia. 11 pruebas en `lib/export`.

### Equipo y permisos

| Qué veía la persona | Causa | Qué cambió |
| --- | --- | --- |
| Las invitaciones y los roles propios nunca cargaban, y cada cambio terminaba en "refetch is not a function" | El componente llamaba a una función que no existe y las rutas preguntaban a Supabase | Se leen y se guardan en Convex |
| No se podía crear un rol propio, y borrar uno en uso dejaba gente sin permisos | Dependía de Supabase | Se crean, se cambian, y uno en uso no se borra |
| Nadie podía copiar el enlace de una invitación | El botón no existía y el correo está en espera | Se copia y se comparte a mano |
| Cambiar o quitar a alguien no siempre dejaba los permisos que decía la pantalla | Cada tabla se guardaba por su lado | Las rutas de la zona usan una sola comprobación de quién es, en qué clínica está y qué puede hacer |

La regla del equipo es una: nadie da más de lo que tiene. Cuenta lo escrito a mano y lo que trae cada rol, en cada clínica
por separado. Una invitación vale lo que su autor puede dar el día en que se acepta, y a quien ya está en el equipo no le
cambia nada. La única excepción es que una persona administradora puede contratar doctores.

**Cómo se comprobó.** Invitar, aceptar, cambiar de rol, quitar y volver a invitar, con cada rol, por la pantalla y por la
dirección directa. La regla se comparó con la del servidor en 25 tipos de personas y 1,700 respuestas, sin ninguna
diferencia. 53 pruebas en `lib/security`.

### Cuenta y seguridad

| Qué veía la persona | Causa | Qué cambió |
| --- | --- | --- |
| Guardar el perfil, cambiar la contraseña y cerrar las otras sesiones no hacían nada | Dependían de Supabase | Funcionan en Convex. La contraseña nueva vale en los dos sistemas de entrada |
| No se podía borrar la cuenta | El código llegaba de Supabase | Se confirma con la contraseña y antes dice qué se pierde |
| La verificación en dos pasos daba error y a veces no se podía ni terminar ni cancelar | Dependía de Supabase y tenía estados sin salida | Se activa, se cambia de teléfono, se recupera y se quita |
| Abrir las preferencias cambiaba el tema, y elegir un tema deshacía lo demás | La pantalla aplicaba lo guardado al cargar y guardaba todo a la vez | Solo cambia lo que se elige |
| Los avisos de error y de "guardado" no aparecían | Se mandaban a un sistema de avisos que nadie dibuja | Aparecen |

**Cómo se comprobó.** En la app con cuentas inventadas: contraseña mala, corta y buena, entrar con la vieja y con la
nueva, dos navegadores abiertos, los dos pasos completos, y borrar una cuenta comparando que las demás quedan igual.

### Avisos, reservas, mercadotecnia y calendario

| Qué veía la persona | Causa | Qué cambió |
| --- | --- | --- |
| Las alertas al teléfono nunca llegaban, ni la de una reserva ni la de existencias bajas | Cada alerta lleva una etiqueta de más de 32 caracteres y los servidores de avisos no la aceptan. Las pruebas usaban una corta | Llegan. La etiqueta se acorta |
| Con dos clínicas, la tarjeta decía "activadas" en la segunda sin estarlo | Le preguntaba solo al navegador, que tiene una suscripción para todas | Pregunta también a la clínica |
| Guardar los avisos borraba ajustes que la pantalla no muestra | Se guardaba solo lo que la pantalla conoce | Se cambia lo que se toca y lo demás se conserva |
| Si los ajustes no cargaban, aparecían valores inventados y al guardar reemplazaban a los buenos | La pantalla no distinguía un error de "vacío" | Dice que no cargó y ofrece intentar de nuevo |
| Un insumo sin mínimo salía como "bajo" en Insumos y no avisaba | Aquí contaba 0 y en la lista 10. Además decía unidades y son porciones | Usa la misma regla y dice porciones |
| Publicar todos los servicios dejaba la página de reservas vacía | "Todos" se guardaba como una lista vacía | Se publica lo que se elige |
| Dos clínicas podían tener la misma dirección de reservas | Nada lo impedía | La segunda recibe un aviso |
| Campañas y plataformas se borraban con un toque | No había confirmación | Pregunta, y dice si hay pacientes que lo impiden |
| Se podía crear dos veces la misma campaña o plataforma | Convex no aplica la regla que tenía la base anterior | Avisa que ya hay otra con ese nombre |
| Los gastos de publicidad casi nunca contaban en el retorno por mes | Pedía que la categoría dijera a la vez "marketing" y "publicidad" | Usa la misma regla que el resto de la app |
| El mensaje de prueba de WhatsApp siempre pedía un teléfono | Buscaba el de la clínica en Supabase | Usa el de la clínica |

**Cómo se comprobó.** Cada pantalla en la app, con valores malos, con la red cortada y mirando lo guardado. Las alertas
al teléfono, con la librería real preparando el envío y sin mandarlo, y con un navegador simulado en dos clínicas.

### Bandeja

| Qué veía la persona | Causa | Qué cambió |
| --- | --- | --- |
| Siempre estaba vacía | Los mensajes se guardaban en Convex y la bandeja leía Supabase | Lee y guarda en Convex |
| En el teléfono los mensajes tenían entre 24 y 60 píxeles de alto, y la página saltaba sola | Lista, encabezado y mensajes compartían la misma pantalla | Primero la lista, luego la conversación, y volver regresa a su lugar |
| Un mensaje que no salió se veía igual que uno enviado | No se enseñaba el fallo | Dice "No se envió" y el texto sigue escrito |
| Convertir un contacto podía repetir un paciente | No se buscaba si ya existía | Avisa si el correo o el nombre ya están. Todo se guarda junto, así que si falla se puede repetir |

**Cómo se comprobó.** Once conversaciones inventadas, en 320, 360, 390, 768, 1024, 1280, 1366 y 1920 de ancho y con el
teléfono acostado. Atender, poner y quitar el bot, responder, convertir, cerrar, buscar, una respuesta lenta y un mensaje
que llega solo. El envío de respuestas por WhatsApp quedó fuera, como pidió Ismael.

## Lo que encontró la zona de cálculo en estos archivos

- `app/api/inbox/convert/route.ts`: ya estaba corregido en esta rama.
- `app/api/marketing/campaigns/roi/route.ts` le cobra a una campaña un gasto que dejó de ser de marketing. Se reprodujo.
  La causa está en el formulario de gastos, que conservaba la campaña, y la rama de costos ya la corrige. Aquí no hay
  nada que cambiar. Un gasto viejo que quedó así se arregla abriéndolo y guardándolo.

## Convex

Hay que desplegar Convex. Son dos archivos nuevos que no cambian nada de lo que ya hay:

- `convex/rowBatch.ts`: guarda, cambia y borra muchas filas como una sola operación.
- `convex/account.ts`: comprueba la contraseña, cierra sesiones y borra la cuenta.

La app de hoy sigue funcionando igual con ellos puestos, así que conviene desplegar Convex primero y la app después. Al
revés, restaurar, reiniciar, importar, borrar una clínica, cambiar la contraseña y borrar la cuenta contestarían con un
error y no cambiarían nada.

## Pruebas de Cypress

Se cambiaron las que buscaban cosas que ya no existen: 05, 07, 15, 23, 25, 33, 34, 35 y 37. La 35 tiene un caso que solo
puede probarse en una versión de producción, y en desarrollo ahora sale como pendiente en lugar de rojo.

Siguen en rojo por archivos de otra zona, y deberían pasar al juntar las ramas:

| Prueba | Qué falta |
| --- | --- |
| 05, el caso de Lara | `app/api/ai/query` contesta 503 antes de revisar el permiso |
| 20 | Tras un rechazo, la clínica ajena queda guardada como activa, en `lib/clinic.ts` |
| 35, estados de entrega | Es parte de los mensajes de WhatsApp, que están en espera |
| 37, dos casos | `/api/supplies` y `/api/treatments` no mandan la alerta |

Las imágenes de referencia de la 24 no se volvieron a tomar aquí. Las ocho ramas cambian esas pantallas, así que hay que
tomarlas una vez, con todo junto: `CYPRESS_UPDATE_SNAPSHOTS=true` y la prueba 24.

## Al juntar las ramas

- El único choque es en `messages/es.json` y `messages/en.json`. En `inbox`, `team`, `snapshots`, `export` y `settings`
  conviene la versión de esta rama, porque sus pantallas usan esos textos.
- Con la rama de costos, `hooks/use-campaigns.ts` queda sin uso y se puede borrar.

## Errores en archivos de otra zona

- `lib/google-calendar.ts`: las citas no llegan al calendario conectado. Todavía lee y escribe en Supabase. La conexión
  ya se guarda en Convex, con `lib/security/calendar-connection.ts`.
- `app/api/cron/send-reminders/route.ts:350`: al tocar el recordatorio en el teléfono se abre `/appointments`, que no
  existe. Debe ser `/treatments`.
- `app/layout.tsx:67`: `enableSystem={false}` impide el tema automático. Mientras siga así, Preferencias no lo ofrece.
- `i18n/request.ts:20`: quien no ha elegido idioma ve la app en inglés.
- `public/icons`: no existen los dos íconos que usan las alertas, así que salen con el del navegador.

## Para después

- Ajustes personales que se guardan y nada usa: avisos personales y zona horaria. Está en las decisiones para Ismael.
- Quedan ramas de Supabase que ya nunca se ejecutan en `app/api/workspaces`, `app/api/notifications/push` y `lib/push`.
- Las alertas al teléfono salen siempre en español.

## Cómo probarlo

```bash
npm run dev:cloud -- --cypress
npx vitest run --coverage.enabled=false lib/export lib/security lib/snapshots lib/notifications lib/push app/api/inbox app/inbox app/api/settings app/api/marketing
```

Las 151 pruebas de la zona pasan. También se probaron con las ocho ramas juntas, en una copia aparte. No hay errores de tipos nuevos y
los dos idiomas tienen los mismos textos.

## Riesgos y cómo volver atrás

- Los commits que tocan datos o acceso van separados de los de pantalla, así que se pueden revertir por su cuenta.
- Un archivo exportado con la versión anterior se sigue pudiendo importar. Uno exportado con esta versión no se abre en la
  anterior.
