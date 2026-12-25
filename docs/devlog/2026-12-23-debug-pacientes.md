# Depurar pacientes, citas, cobros, recetas y reservas

**Tareas que cierra**: TASK-20261123-patient-clear-fields, TASK-20261123-source-filter y las pruebas 17 y 28 de
`tasks/2026-12-23-convex-only-gaps.md`
**Versión**: la sube quien junta las ocho ramas

## Contexto

Ismael pidió depurar toda la app con ocho sesiones a la vez. Esta es la de pacientes: lo que la doctora y su asistente
usan todos los días para registrar pacientes, agendar, cobrar, recetar y recibir reservas por internet.

## Cómo se buscó

- La app se recorrió con un navegador de verdad y la clínica inventada, con más de 300 pacientes y más de 800 tratamientos, en los diez
  tamaños de pantalla que pide el encargo, en claro y oscuro, en español e inglés, y con la hora de México.
- Se hicieron tres búsquedas. La primera dejó 461 errores confirmados en toda la app. La segunda encontró 96 más en esta zona y 29 en
  otras. La tercera encontró 54 en esta zona y 13 en otras.
- Cada error se repitió antes de tocar nada. Lo que no se pudo repetir se descartó o quedó como sospecha.
- Los errores de lógica tienen una prueba que falla con el código anterior.
- Al cerrar ya no se buscó más. De lo encontrado se corrigió lo que pierde o cambia datos, cobra o calcula mal, o se nota en el uso
  normal. Lo demás está en "Para después".

En cada error se cuenta qué veía la persona, la causa, qué cambió y cómo se comprobó.

## Citas, cobros y datos guardados

Estos cambios tocan cómo se guardan los datos, los cobros o los permisos, y llevan la revisión de otro agente.

### Una cita encimada se aceptaba si no empezaba a la misma hora exacta
- **Se veía:** con una cita de 10:00 a 11:00 se podía agendar otra a las 10:30, sin aviso.
- **Causa:** la app solo comparaba la hora de inicio. Tampoco miraba al reactivar una cita cancelada, al moverla de día ni
  al confirmar una reserva.
- **Cambio:** compara el tiempo completo que ocupa cada cita, contando su duración, al crear, mover, alargar, reactivar y
  confirmar. Si dos personas toman la misma hora a la vez, se queda la primera. Una cita reembolsada deja libre su hora.
- **Comprobado:** pruebas de la ruta y dos pestañas a la vez en la app.

### El tratamiento guardaba el costo que mandaba el navegador
- **Se veía:** la ganancia podía salir mal si la pantalla llevaba rato abierta o si el servicio había cambiado.
- **Causa:** el servidor aceptaba el costo por minuto y el de materiales tal como llegaban.
- **Cambio:** el servidor calcula el costo del día al crear. Al editar conserva el que ya estaba guardado.
- **Comprobado:** pruebas de la ruta, y la cuenta hecha a mano sobre un servicio con insumos.

### Editar un tratamiento sin cambiar nada le cambiaba el precio
- **Se veía:** un tratamiento de $1,250.50 quedaba en $1,251.00 al abrirlo y guardarlo, y se movían el saldo y lo pagado.
- **Causa:** el formulario redondeaba a pesos y mandaba todos los campos, no solo los que cambiaron.
- **Cambio:** conserva los centavos y manda solo lo que la persona cambió.
- **Comprobado:** pruebas del formulario y uso en la app.

### Cambiar el estado desde una lista vieja borraba un cobro
- **Se veía:** si la asistente cobraba desde su teléfono y la doctora marcaba la cita como completada desde una lista que no
  se había actualizado, el cobro desaparecía.
- **Causa:** al cambiar el estado se volvían a mandar el precio, el saldo y lo pagado que estaban en pantalla.
- **Cambio:** el menú de estado manda solo el estado.
- **Comprobado:** repetido antes del arreglo con dos pestañas, y prueba de la ruta.

### Se guardaba o se cobraba dos veces si se cortaba la conexión
- **Se veía:** al registrar un pago con mal internet salía un error. La persona lo volvía a intentar y quedaban dos pagos. Lo
  mismo pasaba con un tratamiento, un paciente, una receta o una reserva.
- **Causa:** el primer envío sí se había guardado, y el segundo se tomaba como otro.
- **Cambio:** el cobro lleva el saldo que la persona tiene a la vista y se rechaza si ya cambió. Lo demás lleva un número por
  formulario abierto, así que repetir el envío da el mismo registro. El aviso dice que puede haberse guardado.
- **Comprobado:** pruebas que repiten el envío, y cortar la respuesta en el navegador.

### Se podía cobrar un tratamiento cancelado o reembolsado, y reembolsar una cita que no había ocurrido
- **Se veía:** el botón de cobrar seguía ahí, y el saldo de un cancelado se sumaba a lo que debía el paciente.
- **Causa:** ni la pantalla ni el servidor miraban el estado antes de cobrar o de reembolsar.
- **Cambio:** la app no lo ofrece y el servidor lo rechaza. Solo se reembolsa lo completado.
- **Comprobado:** pruebas de la ruta y uso real en la app.

### Un cambio podía guardarse en otra clínica
- **Se veía:** con la clínica Centro en una pestaña y la Norte en otra, editar o cobrar en la primera fallaba o caía en la
  segunda.
- **Causa:** la clínica se tomaba de la última que se abrió en el navegador, no de la que estaba en pantalla.
- **Cambio:** cada petición dice de qué clínica es la pantalla que la manda.
- **Comprobado:** pruebas de la ruta y dos pestañas con clínicas distintas.

### Bajar el saldo editando se saltaba el permiso de cobrar
- **Se veía:** alguien sin permiso de cobrar podía dejar en cero lo que debía un paciente con solo editar el tratamiento.
- **Causa:** el permiso solo se revisaba en el botón de cobrar.
- **Cambio:** bajar lo que debe un paciente pide el permiso de cobrar por cualquier camino.
- **Comprobado:** prueba de la ruta con la cuenta de doctor.

### Se guardaban cantidades que no cuadran
- **Se veía:** un saldo mayor que el precio, lo pagado más lo que se debe por encima del total, un saldo marcado sin monto que
  quedaba como pagado, un precio vacío que se guardaba como gratis, o un alta con precio 0 que guardaba el del catálogo.
- **Causa:** el servidor aceptaba cada número por separado y convertía lo vacío en cero.
- **Cambio:** rechaza lo que no cuadra y dice qué campo corregir. Un reembolsado ya no puede volver a ser cita.
- **Comprobado:** pruebas de la ruta y del formulario.

### Un servicio sin insumos no se podía registrar
- **Se veía:** al guardar una consulta o una revisión salía que faltaban datos.
- **Causa:** la app exigía insumos en todos los servicios. La regla escrita dice que son opcionales
  (`2025-10-18-fix-service-recipe-requirement-too-strict.md`).
- **Cambio:** se guarda con costo de materiales en cero.
- **Comprobado:** prueba de la ruta.

### Borrar un paciente no revisaba su clínica ni todos sus registros
- **Se veía:** se podía borrar un paciente que tenía recetas o más de cinco tratamientos, y el aviso no los contaba todos.
- **Causa:** el borrado no comprobaba la clínica y solo miraba los primeros cinco tratamientos.
- **Cambio:** comprueba la clínica y cuenta tratamientos y recetas. Si tiene alguno, no se borra y dice cuántos son.
- **Comprobado:** pruebas de la ruta.

### Un paciente podía quedar ligado a la campaña o al referido de otra clínica
- **Se veía:** nada en pantalla, pero los reportes de esa clínica quedaban mal.
- **Causa:** la ruta guardaba el número que llegaba sin mirar de quién era.
- **Cambio:** se rechaza si existe y es de otra clínica. Si se borró, no impide guardar lo demás.
- **Comprobado:** pruebas de la ruta.

### Las citas pasadas no se completaban solas
- **Se veía:** las citas de ayer seguían como pendientes.
- **Causa:** la tarea de cada día contestaba con error porque escribía en la base anterior, y tomaba el día de Londres, que a
  esa hora ya es mañana en México.
- **Cambio:** trabaja sobre la base actual, con el día de la clínica, y anota la primera visita del paciente.
- **Comprobado:** pruebas de la tarea.

### Confirmar una reserva podía duplicar al paciente o ponerla en el expediente de un familiar
- **Se veía:** un hijo que reservaba con el teléfono de su mamá quedaba en el expediente de ella. Un teléfono escrito con
  espacios creaba otro paciente. Dos personas confirmando a la vez dejaban dos citas y dos pacientes.
- **Causa:** se buscaba al paciente solo por teléfono o correo exactos, y cada confirmación creaba registros nuevos.
- **Cambio:** compara también el nombre y no se fija en espacios ni guiones. Confirmar dos veces da la misma cita. Si la
  confirmación se quedó a medias, repetirla la termina. La cita lleva el costo del día.
- **Comprobado:** pruebas de la ruta. Con el código anterior fallan cinco de siete.

### La primera visita quedaba en el futuro
- **Se veía:** el panel contaba como paciente nuevo a quien solo había reservado.
- **Causa:** al confirmar una reserva se anotaba la fecha de la cita como primera visita.
- **Cambio:** se anota cuando la cita se completa, como dice `docs/HOW-LARALIS-WORKS.md`.
- **Comprobado:** pruebas de la confirmación y de la tarea de cada día.

### Recetas guardadas a medias o repetidas
- **Se veía:** si se cortaba la conexión podía quedar una receta sin todos sus medicamentos, o dos iguales.
- **Causa:** la receta y sus medicamentos se guardaban en pasos separados y sin comprobar el final.
- **Cambio:** primero se guardan los medicamentos y al final la receta. Repetir el envío da la misma. Dos recetas al mismo
  tiempo no comparten número.
- **Comprobado:** pruebas de la ruta con fallos en cada paso.

### Volver a enviar un formulario pisaba lo que alguien había hecho después
- **Se veía:** se guardaba un tratamiento y se cortaba la conexión. Mientras tanto la recepción registraba un pago desde otro
  aparato. Al volver a intentar, ese pago desaparecía.
- **Causa:** el segundo envío escribía otra vez el registro completo.
- **Cambio:** si alguien lo tocó después, contesta que ya estaba guardado y no escribe nada. Lo mismo si se habían guardado tres
  tratamientos y el segundo envío pide uno.
- **Comprobado:** pruebas de la ruta, y cortar la respuesta en el navegador.

### Corregir el precio borraba una deuda o inventaba un cobro
- **Se veía:** un tratamiento de $2,000 con $800 pagados se corregía a $2,500 y los $500 de diferencia quedaban como pagados. Si
  al teclear el precio se pasaba por una cantidad menor que lo pagado, el saldo se vaciaba y al terminar quedaba pagado completo.
- **Causa:** al editar se movía lo pagado en lugar del saldo.
- **Cambio:** lo pagado se queda quieto y se mueve lo que se debe. Un precio menor que lo ya pagado se rechaza. Quien no tiene
  permiso de cobrar tampoco puede dejar algo como pagado moviendo el precio. Si alguien cobró mientras el formulario estaba
  abierto, enseña el saldo de ahora antes de guardar.
- **Comprobado:** pruebas de la ruta y del formulario, y la cuenta hecha a mano con las cuentas de dueña y de doctor.

### Un pago se cobraba dos veces si se perdía la respuesta
- **Se veía:** el pago se guardaba pero la respuesta no llegaba. El aviso decía que se podía intentar otra vez sin repetirlo, y al
  intentarlo se cobraba por segunda vez.
- **Causa:** la ventana ya tenía el saldo nuevo, así que el segundo intento parecía un cobro distinto.
- **Cambio:** la ventana recuerda el cobro que quedó en duda. Si el saldo bajó justo en esa cantidad lo da por hecho y se cierra.
- **Comprobado:** prueba de la ventana, y cortar la respuesta en la app con un abono y con el pago completo.

### Un Enter de más volvía a cobrar, o le cobraba a otra persona
- **Se veía:** en la laptop, tres Enter seguidos cobraban todo lo que faltaba. Cuando el paciente ya no debía nada, el cursor caía
  en el botón de cobrar del renglón de abajo, y dos Enter más le cobraban a esa persona.
- **Causa:** al cerrarse la ventana el cursor regresaba al botón que cobra.
- **Cambio:** después de cobrar el cursor queda en el menú del renglón, y si el renglón sale de la lista, en el menú del siguiente.
  La tecla Enter que abrió la ventana tiene que soltarse antes de cobrar. La rueda del ratón ya no cambia el precio, la duración,
  el saldo ni el pago cuando el cursor está ahí.
- **Comprobado:** pruebas de las ventanas y cobrar en la app solo con el teclado.

### Dos personas cambiando la misma cita a la vez
- **Se veía:** la doctora marcaba la cita como completada en el instante en que la recepción cobraba, y el cobro desaparecía.
  También se podía mover una cita a una hora que otra persona estaba tomando en ese momento.
- **Causa:** al cambiar el estado se escribía otra vez el saldo leído un momento antes, y la hora solo se miraba antes de guardar.
- **Cambio:** cambiar el estado escribe solo el estado. La hora se mira otra vez después de guardar y, si se encimó, el cambio se
  deshace y lo dice.
- **Comprobado:** pruebas de la ruta con las dos peticiones cruzadas, y peticiones al mismo tiempo en la app.

### Un tratamiento reembolsado volvía a deber al editarlo
- **Se veía:** corregir algo en un tratamiento reembolsado lo dejaba otra vez con deuda.
- **Causa:** la edición calculaba el saldo como si nunca se hubiera devuelto el dinero.
- **Cambio:** su precio, su margen, su saldo y su estado quedan fijos, y el formulario los enseña apagados con la palabra
  Reembolsado. La fecha, la duración y las notas se pueden corregir.
- **Comprobado:** pruebas de la ruta y del formulario, y editar uno en la app.

### Un equipo sin meses de vida útil encarecía cada tratamiento
- **Se veía:** un equipo de $60,000 sin vida útil anotada entraba completo en los costos de un solo mes. Con 9,600 minutos de
  trabajo al mes eran $6.25 de más por minuto en cada tratamiento nuevo.
- **Causa:** la cuenta de Tratamientos lo sumaba entero, y la pantalla de Tiempo no cobra nada por él.
- **Cambio:** las dos hacen la misma cuenta.
- **Comprobado:** prueba de la ruta con los mismos datos en las dos.

### La primera visita se quedaba en un día sin tratamiento
- **Se veía:** se capturaba un tratamiento con el año equivocado o a nombre de otro paciente, se corregía, y el expediente seguía
  diciendo que la primera visita fue ese día. Los pacientes nuevos del mes se contaban mal.
- **Causa:** la fecha solo podía moverse hacia atrás.
- **Cambio:** al mover, cancelar, borrar o cambiar de paciente un tratamiento, se lee otra vez de los completados que quedan. El día
  que alguien escribió a mano se respeta.
- **Comprobado:** pruebas de la regla y de la ruta, y 126 pasos al azar comparados con una cuenta llevada aparte.

### La reserva de un familiar caía en el expediente de otro
- **Se veía:** una madre y una hija comparten teléfono y un nombre. La cita y la deuda de la hija podían quedar en el expediente de
  la madre. Al revés, un expediente con dos teléfonos escritos en el mismo campo no se reconocía y se creaba otro paciente.
- **Causa:** bastaba un nombre en común, y el campo del teléfono se leía como un solo número.
- **Cambio:** el nombre más corto tiene que estar completo dentro del más largo. Si puede ser de dos personas, se crea un paciente
  nuevo. Se reconoce cualquiera de los teléfonos del expediente. Si la persona corrige su nombre antes de enviar, se busca otra vez.
- **Comprobado:** pruebas de la confirmación, y reservas de familias inventadas en la app.

### Confirmar otra vez una reserva deshacía lo que se había hecho con la cita
- **Se veía:** una confirmación que se quedó a medias se repetía más tarde, y la cita regresaba a su primera versión sin lo cobrado
  ni el cambio de hora.
- **Causa:** se escribía otra vez la cita completa.
- **Cambio:** si la cita ya existe no se toca. Una reserva que ya tiene cita no se puede rechazar, y una hora que ya pasó no se
  puede confirmar. El teléfono o el correo nuevo que dejó el paciente llena el campo vacío de su expediente, y si ya había otro,
  queda en las notas de la cita.
- **Comprobado:** pruebas de la ruta.

### Cambiar de hora después de perder la conexión dejaba dos solicitudes
- **Se veía:** la persona enviaba las 10:00, se cortaba la señal, elegía las 11:00 y la clínica recibía las dos. La primera dejaba
  su hora ocupada.
- **Causa:** cada hora se tomaba como una solicitud distinta.
- **Cambio:** elegir otra hora mueve la misma solicitud.
- **Comprobado:** pruebas de la ruta y uso en la app.

### Una receta mezclaba medicamentos de dos versiones
- **Se veía:** si un cambio se cortaba a la mitad, la receta se veía y se imprimía con los medicamentos que ya se habían quitado. Y
  al corregir un segundo medicamento desde otra computadora regresaba la dosis vieja del primero, sin avisar.
- **Causa:** los medicamentos se guardaban aparte, y Editar abría con lo que había en pantalla aunque ya hubiera cambiado.
- **Cambio:** cada receta guarda la lista de sus medicamentos junto con el resto del cambio (campo nuevo `item_ids`, las recetas
  viejas siguen sirviendo sin él). Si alguien la cambió mientras tanto, no guarda encima y enseña la versión actual.
- **Comprobado:** pruebas de la ruta con fallos en cada paso y con dos personas editando.

### La tarea de cada noche completaba citas que acababan de cambiar
- **Se veía:** una cita cancelada o movida mientras corría la tarea quedaba como completada.
- **Causa:** trabajaba con la lista leída al principio.
- **Cambio:** mira cada cita otra vez antes de completarla.
- **Comprobado:** pruebas de la tarea.

### Las citas que pasan de la medianoche
- **Se veía:** con una cita de 23:30 y 90 minutos se podía dar también la de las 00:15, y la vista de día decía "Ocupado hasta las
  27:00".
- **Causa:** solo se comparaban las citas del mismo día.
- **Cambio:** compara también con el día anterior y el siguiente.
- **Comprobado:** pruebas de la regla y de las rutas, y agendarlas en la app.

### Una reserva con apellido repetido, o escrita desde un iPhone, caía en otra ficha
- **Se veía:** Lucía López López reservaba con el teléfono de su mamá, Lucía Ruiz López, y la cita y la deuda quedaban en la ficha de la
  mamá. A quien se apellida D'Acosta se le abría una segunda ficha si reservaba desde un iPhone.
- **Causa:** cada palabra del nombre se buscaba por separado, así que López López cabía en Ruiz López. El iPhone escribe otro
  apóstrofo, y eso contaba como otro nombre.
- **Cambio:** cada palabra cuenta una sola vez, y el apóstrofo y el guion no hacen diferencia.
- **Comprobado:** pruebas del nombre, y las dos reservas hechas y confirmadas en la app.

### Con un padre y un hijo que se llaman casi igual, la app elegía a uno
- **Se veía:** José Pérez García y su hijo José Pérez López comparten el teléfono. Una reserva a nombre de José Pérez caía en el expediente
  de uno de los dos, sin que nadie lo decidiera.
- **Causa:** una solicitud anterior, o la ficha que la página había ligado, decidía sola sin mirar que había dos personas posibles.
- **Cambio:** el nombre decide entre todas las fichas a la vez. Con el nombre completo va a la suya. Si puede ser cualquiera de las dos, no
  elige a ninguna y abre una nueva. Dos fichas con el nombre idéntico son la decisión 36.
- **Comprobado:** pruebas de la confirmación, y las dos solicitudes confirmadas en la app.

### Confirmar otra vez una solicitud a medias deshacía correcciones y podía encimar dos citas
- **Se veía:** la confirmación se cortaba, alguien corregía el expediente, y al confirmar otra vez regresaban los datos viejos. Una cita
  guardada en ese mismo momento quedaba en la misma hora. Una hija que reservaba con el correo de su mamá abría una ficha nueva cada vez.
- **Causa:** la segunda confirmación escribía otra vez la ficha completa, la hora solo se miraba antes de guardar, y la ficha de la hija no
  puede llevar el correo que ya es de su mamá.
- **Cambio:** la ficha que ya existe no se toca, la hora se mira otra vez después de guardar y se queda la primera, y las solicitudes
  anteriores de la hija dicen cuál es su ficha.
- **Comprobado:** pruebas de la ruta.

### Un envío colgado pisaba al que lo había corregido
- **Se veía:** la persona enviaba su reserva y se cortaba la señal. Corregía el teléfono o la hora y la enviaba otra vez. El primer envío
  llegaba después y regresaba el teléfono equivocado o borraba la hora ya enviada. Si recargaba la página, la clínica recibía dos
  solicitudes, porque su propia hora le salía ocupada.
- **Causa:** los envíos no decían cuál era el último, y al recargar el formulario pasaba por otro.
- **Cambio:** cada intento lleva su número y gana el último, lleguen en el orden que lleguen. La pestaña recuerda el formulario hasta que
  la solicitud queda guardada.
- **Comprobado:** pruebas de la ruta y del formulario. En la app, cortar la respuesta, corregir el teléfono, recargar y enviar otra vez:
  queda una sola solicitud, con el teléfono corregido.

### Una solicitud rechazada y enviada otra vez no le llegaba a la clínica
- **Se veía:** la persona volvía a enviar desde el mismo formulario y leía que la clínica ya la tenía. La clínica no tenía nada que
  contestar.
- **Causa:** el envío repetido encontraba la solicitud rechazada y la daba por buena.
- **Cambio:** entra como nueva, detrás de quien haya pedido esa hora mientras tanto.
- **Comprobado:** pruebas de la ruta, y rechazarla y enviarla otra vez en la app.

### Un servicio creado en la app salía en la página pública y nadie lo podía reservar
- **Se veía:** la página lo ofrecía con su precio y sus horas, y al enviar rechazaba la solicitud.
- **Causa:** la ruta pedía que el servicio dijera que está activo. La base anterior llenaba ese dato sola y Convex no lo hace.
- **Cambio:** solo se rechaza el que dice que está apagado.
- **Comprobado:** prueba de la ruta, y crear un servicio, publicarlo y reservarlo en la app.

### Dejar apretado Enter al cobrar abría el cobro del siguiente paciente
- **Se veía:** al cobrar con el teclado y soltar tarde la tecla, se abría el menú del renglón de abajo y elegía su primera opción, que para
  la recepción es cobrar. Un Enter más le cobraba todo a esa otra persona.
- **Causa:** la tecla que cerró la ventana seguía apretada sobre el botón que recibía el cursor.
- **Cambio:** después de cerrar una ventana, esa tecla no hace nada hasta que se suelta.
- **Comprobado:** pruebas de las ventanas, y cobrar en la app con la cuenta de recepción dejando apretado Enter.

### Escribir el monto detrás del saldo cobraba todo
- **Se veía:** la ventana abre con lo que se debe, por ejemplo 850.75. Tocar el monto y escribir 300 dejaba 850.75300, que se tomaba como
  850.75, y se cobraba completo.
- **Causa:** el campo aceptaba más de dos decimales y los cortaba.
- **Cambio:** el primer toque selecciona el monto, así que lo que se escribe toma su lugar. Una cantidad con más de dos decimales no se
  acepta, tampoco en el precio ni en el saldo del formulario. Con ratón, al soltar el botón el navegador quitaba esa selección y el 300 volvía
  a quedar detrás. No se podía cobrar, pero estorbaba. Se vio al cerrar y ya funciona con ratón y con dedo.
- **Comprobado:** pruebas de la ventana, y en la app, en laptop y en teléfono: tocar el monto, esperar de 0 a 1 segundo y escribir 300 deja 300.

### Un precio mal escrito y corregido dejaba debiendo lo que ya estaba pagado
- **Se veía:** alguien que no puede cobrar escribía 100 en lugar de 1000 en un tratamiento pagado. Al corregirlo, el paciente quedaba
  debiendo $900 que ya había dado.
- **Causa:** lo pagado bajaba junto con el precio y nadie recordaba cuánto era.
- **Cambio:** el tratamiento recuerda lo que el precio más bajo se llevó (campo nuevo `paid_before_lower_price_cents`) y lo devuelve al
  corregirlo. Si quien baja el precio sí puede cobrar, se olvida, porque en ese caso la persona ya dijo cuánto se pagó.
- **Comprobado:** pruebas de la ruta, y repetirlo en la app con la cuenta de doctor.

### Cobrar un tratamiento viejo perdía lo que el paciente ya había dado
- **Se veía:** un tratamiento viejo con $300 por cobrar de $1,000 se terminaba de pagar y en los ingresos solo aparecían los $300.
- **Causa:** no traía anotado cuánto se había pagado, y el pago nuevo se sumaba a un campo vacío.
- **Cambio:** lo pagado se lee como el precio menos lo que se debe, igual que al editar.
- **Comprobado:** pruebas de la ruta y de la ventana.

### Volver a guardar un cambio de dinero decía que alguien había movido el saldo
- **Se veía:** se guardaba el cambio, la respuesta se perdía, y al volver a intentar decía que el saldo había cambiado. Era su propio cambio.
- **Causa:** el segundo intento se comparaba con lo que había antes del primero.
- **Cambio:** si lo guardado es lo mismo que la persona está mandando, se da por hecho.
- **Comprobado:** pruebas de la ruta y del formulario.

### Se devolvía una cantidad vieja si alguien cobraba con la ventana de Reembolsar abierta
- **Se veía:** la ventana decía que se devolvían $500 cuando el paciente ya llevaba pagados $1,000. Si otra persona había borrado el
  tratamiento, la ventana se quedaba abierta sin salida.
- **Causa:** la ventana guardaba una copia de cuando se abrió.
- **Cambio:** lee la lista igual que la de cobrar, y el servidor rechaza una cantidad distinta de la que está en pantalla. Si el
  tratamiento ya no existe, lo dice y se cierra.
- **Comprobado:** pruebas de la ventana y de la ruta.

### Dos personas con el mismo formulario abierto se borraban las notas o los medicamentos
- **Se veía:** la recepción escribía "Alergia a la penicilina" en las notas mientras la doctora tenía el mismo formulario abierto. La
  doctora guardaba lo suyo y la alergia desaparecía. Con los medicamentos de una receta pasaba lo mismo.
- **Causa:** se guardaba el texto completo sin mirar si había cambiado.
- **Cambio:** si alguien lo cambió, no guarda encima. Sale "Esto cambió" con lo que dice ahora junto a lo que la persona escribió, y ella
  decide. Si lo que cambió fue el paciente, también lo dice.
- **Comprobado:** pruebas de los tres formularios y de sus rutas, y en la app con dos cuentas.

### Volver a guardar después de perder la respuesta dejaba el dato equivocado
- **Se veía:** se guardaba un cambio y se perdía la respuesta. La persona regresaba el dato a como estaba, guardaba, y la ventana se
  cerraba sin mandar nada: quedaba lo equivocado. En una receta podían perderse los medicamentos recién agregados.
- **Causa:** el formulario comparaba con lo que había al abrirse, y para él no había nada que guardar.
- **Cambio:** después de una respuesta perdida se manda otra vez lo que pudo haberse guardado mal. Conserva el paciente ya corregido y el
  abono que otra persona haya registrado mientras tanto, y nunca se guarda en el registro de otro paciente.
- **Comprobado:** pruebas de los formularios y de las rutas.

### Un signo que el PDF no imprime cambiaba una dosis
- **Se veía:** "①500 mg", pegado desde otra app, salía impreso como "1500 mg". Las viñetas de Word salían como interrogación.
- **Causa:** el signo se cambiaba por su número sin dejar espacio junto a la cifra siguiente.
- **Cambio:** ningún signo se junta con una cifra, y los que no tienen equivalente se quitan sin cambiar el sentido.
- **Comprobado:** pruebas con esos textos, 200,000 textos al azar, y leer en la app el PDF de una receta con esos signos.

### Mandar otra vez el alta de un paciente dejaba el origen que ya se había quitado
- **Se veía:** se registraba a un paciente con una campaña y se cortaba la respuesta. La persona quitaba el origen, o el día en que llegó, y
  volvía a guardar. Quedaba lo que había quitado, y los reportes de la campaña contaban un paciente de más.
- **Causa:** el segundo envío escribe sobre lo que guardó el primero, y un dato que ya no viene conservaba su valor viejo.
- **Cambio:** cuando el primer envío sí quedó guardado, lo que la persona quitó se borra. Un alta nueva no cambia.
- **Comprobado:** prueba de la ruta que falla con el código anterior.

### Corregir el día de un tratamiento nuevo y mandarlo otra vez dejaba la primera visita en el día equivocado
- **Se veía:** se guardaba un tratamiento con la fecha mal y se perdía la respuesta. La persona corregía la fecha y guardaba. El tratamiento
  quedaba bien y la ficha seguía diciendo que la primera visita fue el día equivocado.
- **Causa:** al reenviar solo se miraba el día nuevo, y nadie quitaba el que había puesto el primer envío.
- **Cambio:** la primera visita se mueve igual que cuando se edita el tratamiento. Si alguien ya la había escrito a mano y el primer envío no
  la cambió, se queda.
- **Comprobado:** pruebas de la ruta que fallan con el código anterior, y 20,000 historias inventadas de envíos y reenvíos.

### Con Cantidad 3, el saldo escrito se guardaba completo en cada tratamiento sin decirlo
- **Se veía:** tres tratamientos iguales de $850.75 con un saldo de $552.25. Quien escribía lo que se debía por los tres dejaba al paciente
  debiendo $1,656.75.
- **Causa:** la ayuda del precio y la del saldo eran las mismas con uno que con tres.
- **Cambio:** no cambia cómo se guarda. Con más de uno, las ayudas dicen que es de cada uno y cuánto suman todos: "Por los 3 debe
  $1,656.75". Repartir el saldo entre todos es una decisión de Ismael.
- **Comprobado:** pruebas de la suma en centavos y de los textos en los dos idiomas, y en la app a 360 y 1280.

### Corregir el nombre en el alta rápida de paciente dejaba dos fichas
- **Se veía:** desde un tratamiento se daba de alta a alguien con el apellido mal escrito y se perdía la respuesta. Al corregirlo y volver a
  guardar quedaban las dos fichas.
- **Causa:** cada envío lleva un número que dice si es un segundo intento, y ese número cambiaba con una sola letra.
- **Cambio:** el número se conserva mientras la persona siga en la misma ventana. Otra persona, desde otra ventana, lleva otro.
- **Comprobado:** pruebas del formulario, y en la app con la respuesta cortada.

### Una respuesta lenta cambiaba el tratamiento de otra persona
- **Se veía:** se daba de alta a alguien desde un tratamiento nuevo y la conexión tardaba. La persona cerraba y abría el tratamiento de otro
  paciente. Al llegar la respuesta, ese tratamiento pasaba a ser del paciente recién creado. Con un servicio nuevo, tomaba otro precio y
  otros minutos y conservaba su saldo, así que la diferencia contaba como pagada.
- **Causa:** el mismo formulario sirve para todos, y nadie miraba si la ventana desde la que se pidió seguía abierta.
- **Cambio:** lo que llega cuando esa ventana ya se cerró no toca el formulario. El paciente o el servicio sí queda en su lista.
- **Comprobado:** pruebas del formulario, y en la app con una respuesta lenta.

### No se podía corregir el teléfono de un paciente viejo sin apellido o con una fecha imposible
- **Se veía:** un paciente guardado hace tiempo con un espacio en blanco como apellido, o con una fecha de nacimiento en el futuro. Al
  corregirle el teléfono pedía escribir el apellido o la fecha, y no guardaba.
- **Causa:** al guardar se revisaban con las reglas de hoy todos los datos, también los que nadie había tocado.
- **Cambio:** al editar solo detiene el guardado un error en lo que la persona cambió. Lo que se escribe mal ahora se sigue rechazando.
- **Comprobado:** pruebas del formulario y uso en la app.

### Una campaña creada con la conexión lenta se le ponía a otro paciente
- **Se veía:** desde la ficha de Ana se creaba la campaña "Marzo" y tardaba. La persona cerraba y abría a Luis. La campaña quedaba puesta en
  Luis, y al guardar cualquier cambio suyo cambiaba también su origen.
- **Causa:** la misma que en los tratamientos.
- **Cambio:** si la ventana ya se cerró, la campaña queda creada y no se le pone a nadie.
- **Comprobado:** pruebas del formulario.

### El precio podía subir solo con el saldo ya escrito, y la diferencia contaba como pagada
- **Se veía:** en un tratamiento nuevo se elegía Resina de $1,234.57 y se marcaba que se debía todo. Si otra persona subía el precio del
  servicio a $1,500 antes de guardar, el formulario tomaba el precio nuevo y conservaba el saldo. Quedaban $265.43 como pagados.
- **Causa:** el formulario pone el precio de ahora si nadie tocó lo que trajo el servicio, y no miraba si ya se había escrito lo que se debe.
- **Cambio:** con un saldo marcado, el precio que estaba en pantalla se queda.
- **Comprobado:** prueba del formulario.

### Cerrar la ventana rápida mientras guardaba cambiaba al paciente o el servicio que ya se había elegido
- **Se veía:** en un tratamiento nuevo para Olmo se abría "Agregar paciente" para dar de alta a Eva. Al guardar tardaba, y la persona
  cerraba esa ventana con la X y seguía. Cuando llegaba la respuesta, el tratamiento pasaba a ser de Eva y así se guardaba. Con un servicio
  nuevo cambiaban también el precio y los minutos.
- **Causa:** el selector elige lo que se acaba de crear aunque su ventana ya no esté. La pieza es de otra zona y se usa en toda la app.
- **Cambio:** en Tratamientos, lo que llega con su ventana cerrada ya no reemplaza lo elegido. La persona o el servicio nuevo queda en la
  lista para elegirlo. Con la ventana abierta entra solo, como siempre. Un paciente que llega tarde tampoco entra si la persona ya volvió a
  abrir esa ventana o la lista.
- **Comprobado:** pruebas del formulario que fallan con el código anterior, y en la app a 360 y 1280 con el guardado detenido unos segundos:
  el tratamiento quedó con Olmo, $800.00 y su saldo de $300.00, y Eva quedó registrada. También con la ventana o la lista abiertas otra vez.

### El precio escrito se cambiaba solo al terminar de llegar un servicio nuevo
- **Se veía:** se creaba un servicio desde el tratamiento y, mientras se actualizaba la lista, la persona escribía el precio o los minutos. Al
  llegar la lista se ponían los del servicio encima, sin avisar. Un servicio creado con el asistente trae precio 0, así que el tratamiento
  podía quedar en $0 y pagado.
- **Causa:** los datos del servicio se escribían en el formulario sin mirar si alguien ya había escrito otra cosa.
- **Cambio:** lo que la persona escribió se queda, y el recargo se calcula con ese precio.
- **Comprobado:** prueba del cálculo que falla con el código anterior, y en la app: escribir $1,850 y 90 minutos mientras llegaba la lista guardó
  $1,850.00 y 90 minutos.

### Una campaña que tardaba en crearse sustituía el origen elegido a mano
- **Se veía:** al editar a un paciente se creaba una campaña y tardaba. Mientras, la persona elegía otra campaña o "Sin registrar". Al llegar la
  campaña nueva, el origen cambiaba otra vez a esa y así se guardaba.
- **Causa:** la campaña nueva se ponía siempre, sin mirar si la persona ya había elegido otra cosa.
- **Cambio:** solo se pone si el origen sigue como estaba al pedirla. La campaña queda creada en los dos casos.
- **Comprobado:** pruebas del formulario que fallan con el código anterior, y en la app con la respuesta detenida.

## Tratamientos

- **"Todo el tiempo" escondía las citas futuras.** La lista pasaba de 898 a 793 y la tasa de finalización de 86.3% a 98.2%.
  Causa: el filtro ponía hoy como último día. Ahora no pone fechas. Prueba del filtro y uso en la app.
- **La lista se congelaba al escribir en el buscador.** Con un procesador lento, escribir "limpieza" tardaba más de 6
  segundos. Causa: cada letra volvía a pedir la página. Ahora espera a que se termine de escribir. Medido en la app.
- **No se podía guardar un precio que no fuera múltiplo de diez.** 385 de los 903 tratamientos de prueba no se podían editar.
  Causa: el campo solo aceptaba saltos de diez. Ahora acepta centavos. Prueba del formulario.
- **La doctora, la asistente y la recepción no podían guardar.** Causa: una revisión de requisitos contaba la falta de permiso
  para ver costos como si a la clínica le faltaran datos. A la dueña le pasaba con internet lento. Ahora lo comprueba el
  servidor al guardar. Probado con cada cuenta.
- **Volver atrás perdía el lugar.** Causa: los filtros y la página solo vivían en la pantalla, y el navegador intentaba
  regresar antes de que estuvieran las filas. Ahora van en la dirección y se vuelve a la misma fila, también en el teléfono y
  en el calendario. Medido en la app: sale de la altura 7558 y regresa a la 7558.
- **Abrir un tratamiento desde otra pantalla abría el formulario vacío.** Causa: solo lo buscaba en la página que se veía.
  Ahora lo pide por su número. Prueba de la pantalla.
- **"Crear" en el alta rápida de paciente guardaba también el tratamiento de atrás.** Causa: los dos formularios recibían el
  mismo envío. Prueba de la ventana.
- **Un tratamiento con una fecha mal guardada dejaba toda la lista en blanco,** y un año escrito con dos cifras se guardaba en
  el año 26. Ahora la lista lo aguanta y el formulario pide una fecha válida. Pruebas de la regla y uso en la app.
- **El motivo del reembolso se borraba** si fallaba o si se tocaba Escape mientras se guardaba. Prueba de la ventana.
- **Sin conexión salía `common.updateError`** o "No hay tratamientos" con todo en $0.00. Ahora dice qué pasó y ofrece volver a
  intentar. Si lo que falla es un filtro, ya no deja la lista anterior como si fuera la respuesta. Pruebas con error 500.
- **Las tarjetas de arriba enseñaban los totales del filtro anterior** mientras llegaban los nuevos. Prueba de la pantalla.
- **A 1280 de ancho solo se veían fecha, hora, paciente y acciones,** y los ingresos salían cortados. Ahora entran servicio,
  precio, estado y lo que se debe, y los importes completos. Medido de 768 a 1920.
- **El botón de Lara tapaba "página siguiente".** Queda espacio debajo de la lista.
- **Buscar sin acentos o con el apellido primero no encontraba nada.** "garcia" daba 0 y "García" 53. Ahora busca palabra por
  palabra y sin acentos, igual que en Pacientes. Prueba de la búsqueda.
- **Con más de 2,000 tratamientos, los nuevos no salían.** Causa: la consulta tomaba los 2,000 más viejos. Prueba de la ruta.
- **Un cancelado o reembolsado enseñaba saldo y ganancia en verde.** Prueba de la tabla.
- **La ventana de guardar esperaba a que volviera a bajar toda la lista.** Ahora se cierra en cuanto el servidor confirma.
- **Los avisos y las validaciones salían en inglés** o con claves sin traducir. Se tradujeron y se quitaron textos sin acentos.
- **Un tratamiento viejo no se podía editar ni cancelar** si no tenía hora o si su saldo era mayor que el precio. Causa: el
  formulario revisaba todas las reglas, también en lo que nadie había tocado. Ahora revisa solo lo que se cambia.
- **Un servicio de $0 se registraba con un precio inventado,** su costo más 60%. Ahora queda en $0.
- **El formulario ofrecía los precios y los pacientes de la mañana.** Un precio corregido o un paciente registrado en otra
  computadora no llegaban hasta recargar. Ahora cada vez que se abre los lee otra vez, y si no puede, lo dice.
- **Sin señal la ventana se quedaba trabada para siempre,** con todos los botones apagados. A los 30 segundos avisa y se puede
  volver a enviar sin repetir. Si la sesión terminó, lo dice en lugar de pedir que se intente otra vez.
- **Se perdía lo escrito de cuatro maneras:** cerrar mientras guardaba cerraba después la siguiente ventana, el botón Atrás del
  teléfono sacaba de la página, corregir un campo y pasar al siguiente dejaba el cursor en ningún lado, y una cita tocada en el
  calendario que llegaba tarde reemplazaba a la que se estaba escribiendo. Pruebas de cada una y uso en la app.
- **Al avisar que faltaba configurar los costos, los enlaces para arreglarlo borraban lo escrito.** Ahora se abren en otra pestaña.
- **Crear un paciente desde el formulario no decía por qué fallaba.** El motivo quedaba tapado por un mensaje general.
- **Reembolsar y borrar no decían de quién era el tratamiento** ni cuánto dinero se devolvía, y en el teléfono la ventana tapa la
  lista. Ahora lo dicen.
- **El menú de estado abría en Pendiente con el teclado,** y un segundo Enter cambiaba un tratamiento completado sin que nadie se
  diera cuenta. Ahora abre en el estado que tiene, las flechas eligen otro, y el cursor regresa al terminar.
- **El buscador perdía letras en un teléfono lento** y la lista decía que no había nadie. Causa: copiaba lo que regresaba de la
  dirección encima de lo que se estaba escribiendo.
- **Con la página traducida por el navegador se caía la pantalla** al buscar, cobrar o reembolsar. Los teléfonos traducen solos.
- **Un enlace a los tratamientos de un paciente de otra clínica enseñaba una lista vacía** sin explicar nada. Ahora lo dice.
- **El monto rojo junto a las notas no decía qué era.** Ahora dice "Debe $300.00".
- **A 1280 y 1366 la tabla se recorría de lado** entre 2 y 32 píxeles. Ahora cabe. Medido en nueve páginas.
- **En tableta los botones medían 36 y 40 píxeles.** La regla miraba el ancho de la pantalla y no si se usa el dedo.
- **Cuando un renglón salía de la lista, el cursor regresaba al principio de la página.** Ahora sigue en el renglón de al lado.
- **El formulario avisaba que la cita chocaba consigo misma** mientras se guardaba o al volver a intentar. Causa: al preguntar quién
  tiene esa hora no decía cuál cita era. Pruebas de la ruta y del formulario.
- **En un teléfono lento no se veía qué faltaba configurar.** Los enlaces salían arriba del formulario, fuera de la vista. Causa: subía a
  buscarlos antes de que estuvieran pintados. Prueba del formulario.
- **Un error seguía en rojo después de corregirlo desde otro campo,** y un tratamiento nuevo se abría con los errores del anterior.
  Pruebas del formulario.
- **Con la base muy cargada, guardar un tratamiento nuevo podía contestar vacío,** sin decir qué pasó. Causa: la ruta no esperaba el resultado
  y su propio fallo se le escapaba. Ahora contesta que falló, como las demás. Prueba de la ruta.
- **Con la página traducida por el navegador, el formulario tumbaba la pantalla** al abrirlo y cerrarlo, o al tocar el campo Estado. Causa:
  sus opciones eran textos sueltos, que el traductor cambia por otros. Pruebas con la página traducida y uso en la app a 360 y 1280. Guardar
  y "Cerrar sin guardar" todavía fallan con la página traducida, y el arreglo está en otra zona (`components/ui/form-modal.tsx`).
- **Con la página traducida, unos números se quedaban con el valor viejo:** el botón Pagos pendientes, el precio y los minutos de la tabla, y
  Total y Pagado al cobrar. Pruebas con la página traducida y uso en la app.
- **Los tratamientos de un solo paciente podían parecer los de toda la clínica.** Si la lista de pacientes no se podía leer, no salía de quién
  eran ni el botón Quitar filtro, y los $1,200 que pagó una persona se leían como el ingreso de la clínica. Ahora el aviso sale siempre, y el
  nombre se toma también de las filas. Solo dice que el paciente no está en esta clínica cuando ya terminó de leer. Pruebas de la página y uso
  en la app con la lista fallando y con la lista lenta.
- **El filtro Paciente traía a todos sin orden.** Ahora van en orden alfabético. Prueba de la página y uso en la app con más de 300 nombres.
- **Los botones de "¿Cerrar sin guardar?" salían partidos en dos líneas** a 820, 1280 y 1920. La ventana es un poco más ancha.
- **En tema claro, el monto propuesto al cobrar casi no se leía.** Abre seleccionado, y el texto seleccionado de la app es casi blanco. Ahora
  se lee en claro y en oscuro. Visto en la app.

## Pacientes

- **No se podía vaciar un teléfono, un correo o una nota.** La app decía que guardó y no guardaba. Causa: el campo vacío se
  ignoraba. Prueba de la ruta y uso real en la app, vaciando y deshaciendo.
- **Con más de 500 pacientes, los demás no aparecían,** ni recién registrados ni buscándolos. Causa: la ruta cortaba en 500.
- **El filtro por edad se equivocaba por un día en el cumpleaños.** Causa: la fecha de nacimiento pasaba por la hora de
  Londres. Pruebas de la edad con el día exacto del cumpleaños.
- **El filtro por origen no encontraba a nadie.** Causa: miraba un campo que el formulario ya no llena. Prueba del filtro.
- **Lo gastado y el saldo incluían tratamientos reembolsados,** y la lista contaba distinto que la ficha. Ahora las dos usan
  la misma cuenta. Prueba con la cuenta hecha a mano.
- **El alta proponía hoy como fecha de nacimiento.** Prueba del formulario.
- **La lista tardaba casi tres segundos en salir.** Causa: esperaba por datos de mercadotecnia que solo usa el formulario, y
  bajaba todos los tratamientos para contarlos. Medido en la app.
- **Los botones de llamar y WhatsApp armaban mal el número** si llevaba espacios, guiones o el 52. Pruebas del número.
- **Un paciente sin conexión aparecía como "no encontrado",** y las tarjetas de su ficha en cero. Ahora ofrece volver a
  intentar. Pruebas de la ficha.
- **Una fecha de nacimiento mal guardada dejaba toda la lista en blanco.** Prueba de la tabla.
- **La búsqueda no encontraba por nombre completo, sin acentos ni por teléfono.** Prueba de la búsqueda.
- **Un nombre pegado desde una hoja de cálculo guardaba tabuladores o dobles espacios.** Ahora queda un espacio entre palabras.
- **Agregar desaparecía con la lista vacía,** abrir el alta desde la página 3 volvía a la 1, y pasar de página dejaba la vista
  abajo. Uso en la app.
- **Los botones de guardar quedaban fuera de la pantalla** en alturas chicas y con el teléfono acostado, y el teclado se quedaba
  detrás de la ventana. Medido a 320 por 568, 360 por 740 y 844 por 390.
- **La ficha decía "1 tratamiento completado" con cuatro completados y tres reembolsados.** Ahora dice "1 completado sin
  reembolso".
- **Llamar y WhatsApp juntaban dos números en uno que no existe.** El campo es uno solo y la gente escribe dos teléfonos o una
  extensión. Ahora usan el primero.
- **Un teléfono copiado de WhatsApp no encontraba al paciente,** por el código del país y los signos invisibles que trae, y se
  registraba dos veces. O'Farrill solo salía con el mismo tipo de apóstrofo. Pruebas de la búsqueda.
- **Un paciente registrado sin apellido no se podía corregir,** porque el formulario lo exigía. Ahora solo lo pide en las altas.
- **Un origen registrado por error no se podía quitar.** Ahora hay una opción "Sin registrar".
- **Junto a quien refirió al paciente salía "null"** cuando esa persona no tiene apellido.
- **Teléfono y Género tenían otro borde** y en oscuro no se veían.
- **La ficha se cortaba en tableta,** el correo y el servicio se partían a media palabra, y la tasa de finalización no decía qué
  contaba. Medida de 360 a 1440.
- **Con la página traducida por el navegador, cambiar el origen del paciente tumbaba la pantalla** y se perdía lo escrito. Causa: un
  texto suelto junto al signo de cada origen. Prueba con la página traducida.
- **La ficha abierta no se enteraba de lo que otra persona escribía.** Los tratamientos se ponían al día al volver a la app, y las notas y el
  teléfono no. Ahora todo se vuelve a pedir. Si esa lectura falla se queda lo que había, y si el paciente ya no existe, lo dice. Pruebas de
  la ficha y uso en la app.
- **Buscar la primera parte de un teléfono copiado de WhatsApp no encontraba a nadie,** por ejemplo "+52 55 7000". Causa: el 52 contaba como
  parte del número. Pruebas de la búsqueda y uso en la app.
- **Con la página traducida, la lista seguía diciendo lo que el paciente debía antes de pagar.** Lo mismo con sus fechas, el número de
  tratamientos y la duración. Prueba con la página traducida.

## Calendario

- **Las citas salían un día corridas después de las 18:00.** La semana, el día y la tarjeta Hoy enseñaban las de mañana.
  Causa: la fecha se sacaba con la hora de Londres. Ahora los días se manejan como texto y hoy avanza solo a medianoche. Prueba
  con el reloj a las 19:30 de México, que falla en el código anterior.
- **La vista de día escondía citas** antes de las 8:00, después de las 19:59 y las que no tienen hora. De 22 se veían 16.
  Ahora el día se estira y las que no tienen hora van arriba. Prueba con las 22.
- **Una cita larga dejaba horas que parecían libres.** Las medias horas que ocupa dicen hasta cuándo. Prueba.
- **Si fallaba la carga se veía un calendario vacío,** como si el día estuviera libre. Ahora avisa y ofrece reintentar.
- **Bajaba todos los tratamientos de la clínica para pintar un mes.** Eran 947 KB para usar 99 citas. Ahora pide solo el mes.
- **Un paciente sin apellido dejaba la pantalla en blanco.** Prueba.
- **Volver o recargar regresaba siempre al mes de hoy.** La vista y la fecha van ahora en la dirección.
- **Los meses y días salían en el idioma del navegador** y no en el de la app.
- **Canceladas y reembolsadas llevaban la palomita de completado,** la leyenda decía P, EP y C, y los puntos del teléfono no
  cuadraban con el número. Cada estado tiene su signo y la leyenda la palabra completa.
- **En la semana no se podía agendar en un día que ya tenía citas,** y en el mes la segunda cita salía cortada sin decir cuántas
  había. Ahora salen dos y "+20 más", que abre el panel del día.
- **Nada se podía usar con teclado** y las flechas no tenían nombre. Días, citas y huecos reciben el foco y dicen qué son.
- **El número de hoy no se veía en claro,** el servicio casi no se leía y el último renglón quedaba debajo del micrófono.
- **Abierto toda la noche seguía diciendo que hoy era ayer,** y el botón Hoy no hacía nada. Ahora cambia solo a medianoche.
- **En el teléfono todos los nombres de un día lleno salían cortados,** y en el mes cabían cuatro letras junto a la hora. Ahora el
  nombre sale completo.
- **Una cita que tardaba en abrir se ponía encima de la ventana de cobrar a otra persona,** y se llevaba el teclado a media cantidad. Causa: al
  llegar solo se miraba si había otro tratamiento abierto. Ahora tampoco se abre encima de cobrar, reembolsar o eliminar. Pruebas de la página
  y uso en la app con una cita que tardaba 9 segundos.
- **Con la página traducida, la hora, los minutos y la fecha podían ser los de antes** en las citas de hoy, la semana y el mes. Uso en la app
  con y sin traducción.

## Recetas

- **Los filtros de estado, paciente y fechas no filtraban.** Causa: la dirección con los filtros se armaba y no se usaba.
- **Si no se guardaba, la ventana se cerraba y se perdía lo escrito.** Ahora se queda abierta con el motivo.
- **Un toque fuera de la ventana borraba la receta.** Ahora pregunta antes de cerrar si hay algo escrito.
- **Las fechas salían un día antes,** y después de las 18:00 una receta nueva traía la fecha de mañana.
- **No se podía editar una receta.** El menú no lo ofrecía. Se corrige solo lo que se cambió.
- **En el PDF la firma salía encima de las indicaciones** con tres o cuatro medicamentos, y con más, uno quedaba cortado entre
  dos hojas. Ahora cada medicamento va entero y cada hoja dice de quién es. Pruebas del PDF y lectura de las hojas.
- **El PDF cambiaba el sentido de algunos signos.** "Mayor o igual a 38 °C" escrito con su signo salía como "e 38 °C", y un
  "5-7 días" pegado desde Word salía "57 días". Prueba con esos textos.
- **Al PDF le faltaban las indicaciones adicionales, la dirección y el teléfono del consultorio,** y una receta cancelada
  parecía válida. Ahora salen, y la cancelada lleva la marca en todas las hojas.
- **Aceptaba una vigencia anterior a la receta** y textos más largos de lo permitido. Los errores salían en inglés.
- **Buscar por paciente decía que no había recetas.** Busca en número, paciente, diagnóstico y medicamento.
- **En el teléfono no se podía ver, descargar ni cancelar una receta.** Las tarjetas llevan estado y menú.
- **Cancelar no decía cuál receta era,** con un botón Cancelar junto a otro Cancelar receta.
- **Descargar el PDF no avisaba** ni al tardar ni al fallar.
- **Elegir paciente era recorrer cientos de nombres sin orden.** Ahora hay buscador.
- **Los filtros y la búsqueda se borraban** al abrir otra pantalla y volver. Ahora van en la dirección, igual que en Pacientes.
- **Un PDF que no llegaba dejaba el botón girando.** A los 30 segundos avisa.
- **Lo que otra persona recetó no salía hasta recargar.** La lista se lee otra vez al volver a la ventana.
- **Lo pegado desde WhatsApp se imprimía mal.** Un reloj, un número en un recuadro o una viñeta pegada al texto salían como otro
  signo o desaparecían. Ahora se imprimen con su equivalente. Pruebas con esos textos y lectura de las hojas.
- **Al quitar un medicamento el cursor se perdía.** Queda en el de al lado.
- **Dos pacientes con el mismo nombre se veían iguales al elegir.** Ahora llevan el teléfono o el correo.
- **Un paciente recién registrado no aparecía en la receta que ya se estaba escribiendo.** Decía "Sin resultados" siempre, y la única salida
  era cerrar y perder los medicamentos. Ahora la lista se vuelve a pedir al volver a la app y al abrir el selector, y mientras llega siguen los
  que estaban. Lo mismo vale para el formulario de tratamiento. Pruebas del selector y uso en la app.
- **Buscar o filtrar desde la página 2 abría los resultados por el final,** y las recetas más recientes quedaban en la página anterior. Ahora
  empieza por la primera página y conserva el orden que la persona eligió. Pruebas de la página y uso en la app.
- **El detalle abierto seguía enseñando la dosis de antes** aunque la lista de atrás ya tuviera la nueva, y editar desde ahí terminaba en un
  aviso de que la receta había cambiado. Ahora enseña la de la lista. Prueba de la página y uso en la app.
- **Con la página traducida, el filtro Estado tumbaba la pantalla,** y el número de cada medicamento se quedaba con el de antes al quitar uno.
  Pruebas con la página traducida y uso en la app.

## Reserva pública

- **En oscuro no se leía el nombre del servicio.** La página usa ahora los colores del tema.
- **Al cambiar de día se quedaban las horas del día anterior,** y se podía pedir una hora del viernes creyendo que era del
  sábado. Cada respuesta queda ligada al día que la pidió.
- **Si otra persona tomaba el horario, salía un error en inglés** dentro del formulario. Ahora vuelve al calendario, lo explica y
  conserva lo escrito. Uso real con dos pestañas.
- **Se podían pedir días que la clínica no acepta,** por muy pronto, muy lejos, fuera de horario o ya pasados. El calendario y el
  servidor usan la misma regla y el reloj de la clínica.
- **Con el teléfono en otra zona horaria, tocar el 28 pedía el 27.**
- **Un doble toque podía mandar dos solicitudes,** y repetirla tras perder la conexión decía que la hora estaba ocupada por la
  propia solicitud.
- **Se podía enviar con un correo a medias o con puros espacios en las notas obligatorias.** El mensaje sale junto a cada campo.
- **El botón atrás del teléfono sacaba de la página y borraba lo escrito.** Ahora vuelve al paso anterior.
- **La confirmación prometía un correo y un recordatorio que nadie manda.** Dice que todavía no es una cita confirmada y cómo
  puede contestar la clínica.
- **Una clínica desactivada seguía recibiendo solicitudes,** y un enlace con mayúscula decía que la clínica no existía.
- **No se podía reservar con teclado,** el indicador prometía cuatro pasos de tres, y sin servicios la página quedaba vacía.
- **Se aceptaba un teléfono al que le faltaba un dígito,** y la página decía que la clínica llamaría ahí. Ahora pide diez dígitos, o
  el signo de más y la clave si es de otro país.
- **Con la señal colgada el botón se quedaba en Enviando** y las horas en Buscando. A los 30 segundos avisa, y enviar otra vez no
  repite la solicitud.
- **Después de enviar, un corte de señal enseñaba la página de error del navegador** y la persona volvía a pedir la cita. Ahora la
  confirmación abre en la misma página. También dice de qué clínica es y dónde está, y solo promete una llamada si la persona dejó
  un teléfono.
- **Con la página traducida por el teléfono, elegir otro día o enviar dejaba la pantalla en blanco.**
- **Después de enviar dos reservas, volver a la primera confirmación enseñaba los datos de la segunda.** Pedir otra cita abría además la
  lista de servicios a la mitad. Pruebas de la página y uso en la app.
- **La confirmación abierta otro día o en otra pestaña no decía de qué clínica era.** Ahora dice la clínica, su dirección y su teléfono.
  Prueba de la página y uso en la app.

## Botones que no se pueden usar

La asistente, la recepción, el doctor y la cuenta de consulta veían Agregar, Editar, Registrar pago, Reembolsar o Eliminar
aunque no pudieran, y se enteraban con un mensaje en inglés después de llenar todo. Ahora cada quien ve solo lo que puede
hacer. Las reglas del servidor no cambiaron. Comprobado en la app con las cuentas de dueña, doctor, asistente, recepción y
consulta.

## Usos reales que se probaron

Con el código final, la app compilada y la clínica inventada, con 336 pacientes y 852 tratamientos.

1. **Agendar y cobrar la mitad en un teléfono de 360.** Paciente que ya existía, con nombre muy largo. El servicio propone $2,500.00, se guarda
   sin pagar, se cobran $1,250.00 y quedan $1,250.00 por cobrar. La lista y lo guardado coinciden, y nada se sale de la pantalla.
2. **Completar el pago otro día y luego reembolsar.** Recepción cobra los $1,250.00 que faltan y el saldo queda en $0. Después se completa y se
   reembolsa: dice "Se devuelven $2,500.00", guarda el motivo y ya no ofrece cobrar.
3. **Vaciar el teléfono de un paciente y deshacerlo.** Control Z lo devuelve dentro del formulario. Al salir sin guardar pregunta. Guardado
   vacío queda vacío, y al volver a ponerlo todo lo demás sigue igual que antes.
4. **Encontrar un tratamiento entre 852.** Filtro Completado, que deja 732, página 3, abrir la ficha y volver: mismo filtro, misma página, misma
   fila y misma altura, en laptop y en teléfono.
5. **Reservar la misma hora desde dos pestañas.** Una dice "¡Solicitud enviada!". La otra dice "Ese horario se acaba de ocupar. Elige otro, tus
   datos siguen guardados.", conserva lo escrito y guarda a otra hora.
6. **Pegar desde otra app.** Un nombre y un teléfono copiados de WhatsApp con espacios de sobra, y "$1,850.75" copiado de Notas, que se guarda
   como $1,850.75. Después aparece al buscarlo por nombre y por teléfono.

### Lo corregido en la tercera búsqueda, visto en la app

- **Tratamientos.** Tres iguales con su suma a la vista, la mamá y la hija con el mismo teléfono, un cobro con la respuesta perdida que se guarda
  una sola vez, un precio mal escrito que se corrige, quien no puede bajar el saldo, un tratamiento viejo, un reembolso con la cantidad que
  cambió en otra pestaña, y los $200.00 que cobró la recepción mientras la dueña volvía a guardar, que no se pierden.
- **Respuestas lentas.** Paciente, servicio y campaña creados con la respuesta detenida, con la ventana abierta, cerrada y con otro
  tratamiento delante. En ningún caso cambió lo que la persona había elegido o escrito.
- **Pacientes.** La ficha que se pone al día al volver, el teléfono con +52 a medias, y el teléfono de un paciente viejo sin apellido.
- **Calendario.** Una cita que tarda no se abre encima de cobrar, reembolsar o eliminar. Mover una cita guarda una sola y corrige la primera
  visita.
- **Recetas.** Buscar desde la página 2, el paciente recién registrado, el detalle que se pone al día, el PDF, y una respuesta perdida que no
  duplica medicamentos.
- **Reservas.** La hija con el teléfono o el correo de su mamá queda en su propia ficha, también la segunda vez. José Pérez López va a la suya, y
  José Pérez a secas abre una nueva. Borrar a un paciente con una solicitud pendiente y confirmarla después le abre una ficha con sus datos.
  Corregir el teléfono tras perder la respuesta deja una sola solicitud, y una rechazada que se vuelve a enviar sí le llega a la clínica.
- **Página traducida.** Tratamiento, cobro, filtros, ficha y recetas con los textos cambiados como lo hace el navegador.
- **Dos personas a la vez.** Confirmar y rechazar la misma solicitud, con 0 a 200 milésimas de diferencia, la deja confirmada y con su cita en
  8 de 8. Dos datos distintos de la misma receta se quedan los dos en 10 de 10.
- **Tamaños.** Pacientes, Tratamientos y la ficha de 390 a 1920 y con el teléfono acostado, las ventanas de 390 a 1440, y los nombres del
  calendario desde 320. Nada de esta zona se sale ni se encima. El menú del encabezado sí se sale a menos de 414, y es de otra zona.

## Al juntar las ocho ramas

El 24 de diciembre se juntaron en una copia las ocho ramas del trabajo: esta, `uwxg9z` (`7130c050`), `7y679h` (`bb3cf58f`), `d7zzqp`
(`92976966`), `vtuwvb` (`2336c0f6`), `xmd0sc` (`ce76743c`), `f28ak7` (`dba77afd`) y `31rhmu` (`398097dd`). Esta no choca con ninguna. Entre las
demás solo chocan `messages/en.json` y `messages/es.json`.

**Lo que se ajustó aquí para que encajen.** La rama de las ventanas compartidas cambió dos cosas que estos formularios daban por hechas:

- **Agregar un paciente podía dejar el tratamiento a nombre del anterior.** En un tratamiento de Luis se agregaba a Eva, se guardaba bien y el
  formulario seguía con Luis. Para saber si la ventana rápida seguía abierta se miraba si el botón del selector había desaparecido, y con esa
  rama ya no desaparece. Ahora se mira la ventana que mandó el alta. Funciona con las dos versiones.
- **"¿Cerrar sin guardar?" se preguntaba dos veces,** porque esa rama también pregunta. Ahora sale una sola vez.
- Las pruebas que buscaban un botón por un nombre o un detalle que otra rama cambió ya sirven con las dos versiones.

**Lo que se probó con todo junto,** compilado y con la clínica inventada: los seis usos de arriba, los cobros con la respuesta perdida, el
monto a cobrar en laptop y en teléfono, un paciente, un servicio, un precio y una campaña que llegan tarde, también con su ventana abierta
otra vez, y cerrar Paciente, Tratamiento y Receta con la X, Escape, Cancelar, Atrás del navegador y Atrás de Android. Se guardó y se cobró lo
mismo que con esta rama sola, y Atrás del navegador, que aquí sale sin preguntar, ahí ya pregunta. Las pruebas de esta zona también pasan. Se
usaron las funciones de Convex de esta rama, como cuando se publica la app antes que Convex.

**Cuidado al juntar los textos.** Dos ramas cambiaron de forma distinta 74 claves y hay que elegir un texto. Ninguna es de esta zona. Son de
`team` (22), `snapshots` (14), `settings` (11), `dashboardComponents` (6), `equilibrium` (4), `inbox`, `services` y `dashboard` (3 cada una),
`assets` (2), y una de cada uno de estos: `common.retry`, `time.min_hours_help`, `export.pageDescription`, `permissions.resources.leads`,
`businessSetup.assets.priceHelp` y `reports.advanced.revenuePredictions.insufficientData`. Unas traen la palabra en singular o plural con
`{days, plural, ...}` y otras no, y se puede perder la corrección sin que nada avise. En la copia que se probó se dejó el texto de la rama que
entró primero, en el orden de la lista de arriba.

## Lo que no se pudo comprobar

- Un iPhone, Safari y Firefox reales, un lector de pantalla y el traductor de Chrome. La traducción se imitó cambiando los textos igual que él.
- La receta impresa en papel. El PDF sí se abrió y se leyó.
- Los correos, SMS, WhatsApp y Google Calendar, que quedaron fuera de este trabajo, y la inteligencia de Lara, que aquí no tiene llave.
- Las pruebas de Cypress. El programa no se puede bajar en este entorno. Las que tocan esta zona son 01 a 06, 09, 14, 16, 17, 20, 22, 26 a 30,
  33, 36 y 37.
- Que la base falle a la mitad de confirmar una reserva o de guardar un tratamiento. Eso se comprobó solo con pruebas.
- Los datos reales de una clínica y una base con más de 2,000 tratamientos reales.

## Cómo probarlo

1. `npm run dev:cloud` levanta la app con la clínica inventada en el puerto 3000. La cuenta es `qa-owner@laralis.test`.
2. Repetir los seis usos de "Usos reales que se probaron". Para la conexión cortada o lenta sirven las herramientas del navegador, en Red.
3. Desde `apps/dental`, las pruebas de la zona: `npx vitest run app/patients app/treatments app/prescriptions app/book app/api/patients
   app/api/patient-sources app/api/treatments app/api/prescriptions app/api/medications app/api/bookings app/api/public
   app/api/cron/complete-appointments convex/treatmentList.test.ts lib/patients lib/pdf lib/calendar hooks/use-patients hooks/use-treatments
   hooks/use-prescriptions hooks/use-medications --coverage.enabled=false`.
4. Desde la raíz, `npm run typecheck:dental` y `npm run i18n:check:dental`.

Con el código final pasan las 982 pruebas de la zona, en 85 archivos. No falta ningún texto en español ni en inglés. La revisión de tipos da
173 errores que ya estaban, ninguno en esta zona. `main` trae 187.

## Archivos y textos

- **Pantallas:** `app/patients`, `app/treatments`, `app/prescriptions`, `app/book` y `components/ui/RefundDialog.tsx`.
- **Rutas:** las de pacientes, orígenes, tratamientos, recetas, medicamentos, reservas, página pública y la tarea diaria, en `app/api`.
- **Cuentas y reglas:** `lib/patients`, `lib/calendar`, `lib/pdf`, `lib/zod.ts`, `convex/treatmentList.ts` y, en `hooks/`, `use-patients`,
  `use-treatments`, `use-prescriptions` y `use-medications`.
- **Textos:** cerca de 190 claves nuevas en `messages/es.json` y `messages/en.json`, sobre todo en `treatments.errors`, `booking.errors`,
  `treatments.calendar`, `prescriptions.errors` y `patients.errors`. Son los avisos que antes salían vacíos o en inglés.

## Convex

Es opcional. Cambió `convex/treatmentList.ts` y funciona con la versión publicada y con la nueva. Hasta que se despliegue, en
Tratamientos no se encuentra un apellido con apóstrofo si se busca escrito sin él.

`convex/bookingAvailability.ts` tiene `checkSlotAvailable`, que esta rama ya no llama. La versión publicada de la app sí la llama, así que
no hay que quitarla hasta que esta rama esté publicada.

Campos nuevos que escriben las rutas y que Convex acepta sin migración: `prescriptions.item_ids`,
`treatments.paid_before_lower_price_cents` y `public_bookings.request_attempt`.

## Riesgos y vuelta atrás

- No cambia ninguna tabla ni reescribe datos guardados. Volver a la versión anterior no necesita nada más.
- Dos personas que cobran el mismo tratamiento en la misma décima de segundo todavía se pueden pisar. Cerrarlo pide una
  función nueva en Convex.

## Límites que quedan

- Dos personas que cobran el mismo tratamiento, o dan de alta al mismo paciente, en la misma décima de segundo todavía se pueden
  pisar. Con 0 milésimas de diferencia se perdió un cobro en 12 de 12 intentos, y con 200 en ninguno de 6. Cerrarlo pide una función
  nueva en Convex y tocar `lib/convex/server.ts`, que es de otra zona.
- El número de receta no se repite porque `convex/migration.ts:111` lee la tabla entera y eso obliga a guardar una después de la
  otra. Quien quite esa lectura tiene que mover el número de receta a un solo paso de Convex en el mismo cambio.
- Con cortes de conexión y dos personas pidiendo la misma hora en el mismo instante, 3 de unas 960 reservas quedaron encimadas.
- Alguien deja con deuda un tratamiento pagado y se pierde su respuesta. Otra persona cobra justo lo que falta. Si la primera vuelve a
  guardar, ese cobro se borra. Es raro y ya pasaba antes.
- Cancelar o mover una cita vencida en el mismo instante en que corre la tarea diaria puede dejarla completada.
- Mucha escritura a la vez da a veces un 500. No deja nada a medias y al reintentar sale bien.
- Con más de 10,000 tratamientos o solicitudes, la página pública podría ofrecer horas ocupadas.
- Google Calendar y los avisos de reservas no funcionan sobre Convex. Los avisos quedaron fuera por orden de Ismael.
- La lista de Recetas recuerda filtros y búsqueda, y no la página. `components/ui/DataTable.tsx` apaga el orden por columna cuando se
  le lleva la página desde fuera, y en Recetas ese orden sirve.
- Quedan como están: un texto sin dígitos en Teléfono se acepta, recargar en el último paso de la reserva regresa al primero a propósito
  (`app/book/use-booking-step.ts`), los textos fijos del PDF salen en español con la app en inglés, y una receta cancelada se puede bajar
  y dice CANCELADA.
- Si dos personas cambian el mismo dato corto, como el teléfono o la vigencia de una receta, se queda el de quien guarda al último y no
  avisa. Las notas y los medicamentos sí avisan. Si cambian datos distintos se quedan los dos.
- Un precio enorme mandado a mano a la ruta, fuera de la app, contesta 500 en lugar de 400.
- Un primer envío del alta de paciente que llegue después de la corrección la pisa.
- Si se pierde la respuesta del alta rápida y en esa misma ventana se escribe a otra persona, la primera ficha pasa a ser la segunda.
- Una primera visita escrita a mano se puede perder si la persona pidió cita en línea otro día y el tratamiento de ese mismo día se corrige a
  otra fecha desde su ventana. También si el primer envío ya le había puesto una fecha anterior, o si alguien guarda la ficha entre los dos
  envíos. Cerrarlo pide guardar en el tratamiento qué fecha había antes, que es un campo nuevo.
- Si un tratamiento corregido se guarda y la base falla justo al mover la primera visita, la ficha se queda con el día equivocado.
- Si dos personas confirman y rechazan la misma solicitud en el mismo instante, queda confirmada con su cita, y a quien la rechazó no se le
  avisa.
- Una cita que tarda en abrir y encuentra otra ventana delante no se abre, y no avisa.
- Una receta que deja de entrar en el filtro con su detalle abierto se queda como estaba al abrirla.
- En un tratamiento, si se cierra el asistente de un servicio mientras guarda y se abre otra vez, o se abre la lista, el que llega tarde entra
  en lugar del elegido. Se ve en pantalla y es raro. Con la rama que trae el asistente nuevo ya no pasa, visto en la app con las ocho juntas.
- Un correo viejo mal escrito, como `ana@`, no deja guardar el teléfono de esa ficha. Lo frena el navegador, ya pasaba y no se pierde nada.

## Commits que llevan revisión

Datos, cobros o permisos: `7d0de91`, `4de00c6`, `fa6cc9b`, `3d46413`, `a380ea8`, `2b7c544`, `d955d68`, `bfb8311`, `9c15dab`,
`5d1b8ee`, `7b60d20`, `024f3ba`, `f3b0fb6`, `ed1a47e`, `861ec8a`, `50c2ce4`, `0522318`, `4304761`, `2372624`, `4972f99`,
`267edca`, `999712d`, `3817a62`, `41ddbc7`, `933e57d`, `ebd89bb`, `18d014f`, `043ce0e`, `937de3f`, `ddfafff`, `56e76e1`,
`95d0242`, `3384b5e`, `0515eec`, `10d17ce`, `f8250f2`, `f928b72`, `69e70b1`, `1d33bc7`, `33cb2f8`, `2163c12`, `87289db`,
`53d63b7`, `00265d6`, `8e44a70`, `ea22d41`, `4a580e3`, `7ebd5cb`, `39b23f0`, `c2323ad`, `c5bf705`, `c0c4d35`, `c529659`,
`ff3dc01`, `3ee38c9`, `de374b6`, `3f7d975`, `319778a`, `913c1bb`, `de4aeee`, `b10786d`, `657f8a5`, `ba8a3bc`, `4aa3ea5`,
`bc321cc`, `4fe1c9d`, `22c15d2`, `6fb501f`, `07150ac`, `3186dd6`, `d1a5135`, `ea5f8f2` y `a92feb5`. El `493e9e0` solo esconde
botones.

La revisión tuvo dos vueltas. La primera cubrió hasta `56e76e1` y pidió ocho cambios. La segunda cubrió el resto hasta `a92feb5`, y
pidió once. Los diecinueve están hechos. La segunda usó las rutas y las ventanas reales en una copia, con
1,600 familias inventadas, 19,568 cambios de dinero al azar, 3,200 citas vencidas con cortes, 1,271 lecturas de recetas con cortes y
200,000 textos al azar en el PDF. No encontró fichas equivocadas, pagos ni deudas inventadas, ni recetas mezcladas.

Al cerrar, cada uno de estos tuvo una sola revisión: `6b406b44`, `b0529297`, `bb5c82a5`, `60525e07`, `e3957a3e`, `9a262a16`, `da7cf233`,
`42cda4ca`, `131631ce`, `d026a795`, `29785312`, `cf4afb3a`, `c31deb29`, `9e4f57a2`, `5fe9b2db` y `ce33396b`.

- **Las rutas.** Con 20,000 historias inventadas de tratamientos y 20,000 de pacientes, 17,201 reenvíos dejaron justo lo pedido y 2,799
  contestaron que ya estaba guardado. Pidió un cambio, conservar la primera visita escrita a mano, y es `d026a795`.
- **Los formularios.** La suma que se enseña es la que se guarda con 1, 2, 3, 7 y 100 iguales. En 400 cambios al azar en fichas
  viejas no se guardó nada que nadie escribiera, y 119 que antes no se podían guardar ahora sí. Pidió tres cambios, que son `29785312`,
  `cf4afb3a` y `c31deb29`.
- **Lo último.** Miró solo esos cuatro y `131631ce`, con el código de antes y el de ahora, en un navegador de verdad con ratón, teclado y dedo.
  Lo que se manda a guardar es siempre lo que se ve. Encontró tres casos raros, que están en "Límites que quedan", y ningún hueco de acceso.
- **Al juntar.** Miró solo `9e4f57a2` y `5fe9b2db`, en esta rama y junto con la de las ventanas compartidas, con pruebas y en el navegador.
  Siempre que la ventana dejó cobrar, cobró lo que se veía en el campo. Del paciente pidió un cambio, que no entre quien llega tarde cuando
  ya se abrió otra ventana, y es `ce33396b`. Miró solo ese pedazo en 239 recorridos al azar, sin ningún cambio indebido, y lo aprobó.

## Decisiones para Ismael

En estos puntos hay dos formas defendibles de hacerlo. No se cambió nada: así se comporta hoy la app, y se explica qué cambia con
cada opción. Los ejemplos son inventados.

### 1. Dónde se atienden las solicitudes que llegan por la página pública
Un paciente pide por internet el 5 de marzo a las 10:00. La solicitud se guarda y aparta la hora, pero ninguna pantalla la enseña. El
calendario pinta las 10:00 como libres. Si la asistente agenda ahí, la app le avisa que hay una solicitud en línea y ella decide si
guarda. La página le promete al paciente que la clínica la revisará. Además, la recepción tiene permiso para confirmarla y no para
rechazarla.
- **A:** dejarlo así. Mientras no haya pantalla, conviene no compartir el enlace de reservas.
- **B:** enseñar las solicitudes en el calendario con Confirmar y Rechazar, con el mismo permiso para las dos cosas.
- **Recomiendo B.** El aviso de reserva nueva ya lleva al calendario, y las dos acciones ya existen en el servidor.

### 2. Una cita a futuro, ¿nace pagada o nace debiendo?
La asistente agenda para marzo una resina de $2,500 y no marca nada. La app la guarda como pagada completa. Si la misma cita entra por
la página pública y se confirma, nace debiendo los $2,500.
- **A:** dejar la regla escrita: sin saldo marcado, está pagada. Hay que acordarse de marcar el saldo en cada cita.
- **B:** una cita pendiente nace debiendo todo, y se cobra al atenderla. Las dos entradas quedan iguales.
- **Recomiendo B.** Con A, una cita que nunca se cobró sale como cobrada.

### 3. Qué pasa con lo cobrado cuando se cancela
Una limpieza de $1,000 ya cobrada se cancela desde el menú de estado. La app no pregunta nada: el dinero deja de contar como ingreso y
nadie sabe si se le devolvió al paciente.
- **A:** dejarlo así.
- **B:** si hay algo cobrado, preguntar antes: se devolvió, o se queda a favor.
- **Recomiendo B.**

### 4. Reembolsar algo que nadie pagó
Un tratamiento completado de $1,000, con los $1,000 por cobrar, se puede marcar como reembolsado. El reporte lo cuenta como pérdida de
los materiales aunque no se devolvió dinero.
- **A:** permitirlo. **B:** pedir que haya algo cobrado, y para lo demás usar Cancelar.
- **Recomiendo B.**

### 5. Subir el precio de un tratamiento ya pagado
Un tratamiento de $1,000, pagado completo, se corrige a $1,200. Hoy lo pagado sube solo a $1,200, como si se hubieran cobrado $200 más.
Eso le pasa a quien puede cobrar. A quien no puede, la diferencia ya le queda como saldo.
- **A:** dejarlo así. **B:** lo pagado se queda en $1,000 y aparecen $200 por cobrar.
- **Recomiendo B.** El dinero cobrado no cambia porque cambie el precio.

### 6. Qué cuenta como deuda del paciente
Luis debe $300 de una limpieza que ya se hizo, y tiene una cita de $2,000 para marzo con saldo marcado. La lista dice que debe $2,300.
- **A:** dejarlo así. **B:** contar solo lo ya hecho, y enseñar aparte lo de las citas.
- **Recomiendo B,** porque el filtro "Con deuda pendiente" sirve para saber a quién cobrarle hoy.

### 7. Si la asistente cobra
Hoy no puede cobrar ni cambiar el estado, pero puede crear un tratamiento ya pagado.
- **A:** dejarlo así. **B:** lo que crea nace debiendo todo. **C:** darle el permiso de cobrar.
- **Recomiendo C si la asistente cobra en tu consultorio, y B si no.**

### 8. Dos pacientes con el mismo nombre
Llega otra María López. La app no deja registrarla porque ya existe una.
- **A:** dejarlo así, y obliga a escribir el nombre distinto. **B:** avisar que ya hay una, enseñar su teléfono y dejar guardar.
- **Recomiendo B.**

### 9. Completado con fecha futura
Se puede guardar hoy un tratamiento completado y cobrado con fecha del mes que viene, y entra en los ingresos de ese mes.
- **A:** dejarlo así. **B:** avisar antes de guardar.
- **Recomiendo B.** Casi siempre es un error al escribir la fecha.

### 10. Cuánto espacio dejar entre citas en la página pública
En Ajustes hay "minutos entre citas". Con 15 minutos y una cita de 9:45 a 10:30, la página ofrece las 10:30, pegada a la anterior. El
margen solo se usa para separar los horarios entre sí.
- **A:** dejarlo así. **B:** respetar el margen junto a las citas que ya existen, y ofrecer desde las 10:45.
- **Recomiendo B.** Es lo que la frase de Ajustes da a entender.

### 11. Cada cuánto se ofrece una hora
Un servicio de 45 minutos se ofrece a las 9:00, 9:45, 10:30 y así. Si hay una cita de 10:00 a 10:45, las 10:45 están libres y nunca se
ofrecen.
- **A:** dejarlo así, con una agenda ordenada y menos opciones. **B:** ofrecer cada 15 minutos lo que esté libre.
- **Recomiendo B.** Con días llenos, A puede decir que no hay lugar cuando sí lo hay.

### 12. Pedir al menos un contacto al reservar
Si la clínica no exige teléfono, alguien puede reservar sin dejar teléfono ni correo, y no hay cómo avisarle.
- **A:** dejarlo así, con una advertencia en la confirmación. **B:** pedir teléfono o correo, el que quiera.
- **Recomiendo B.**

### 13. El mensaje de confirmación que se escribe en Ajustes
Antes no salía en ningún lado. Ahora el paciente lo ve al terminar su solicitud. Si dice "te mandaremos un correo", esa promesa se
vería y hoy no se cumple.
- **Recomiendo dejarlo a la vista** y revisar lo que cada clínica tenga escrito.

### 14. Una receta con la vigencia pasada
Una receta válida hasta el 8 de diciembre sigue diciendo Activa el 24. Los estados Expirada y Dispensada salen en el filtro, y nadie los
pone.
- **A:** dejarlo así. **B:** enseñarla como Expirada desde el día 9, sin cambiar lo guardado, y quitar Dispensada del filtro.
- **Recomiendo B.**

### 15. Notas adicionales de las recetas viejas
El campo siempre se presentó como indicaciones para el paciente, pero no se imprimía. Ahora sí. Si una receta vieja tiene ahí una nota
interna, por ejemplo "debe 500 pesos", saldría al volver a descargarla.
- **Recomiendo dejar que se imprima,** y avisarle a la doctora.

### 16. Cancelar una receta pide el permiso de borrar
Alguien con el rol de editor puede crear y corregir recetas, y no puede cancelarlas.
- **Recomiendo dejarlo.** Cancelar no tiene vuelta atrás.

### 17. Corregir el paciente de una receta ya guardada
La receta se hizo a nombre de Ana y era de Luis. Hoy se puede cambiar en la misma receta, y si estaba ligada a un tratamiento de Ana, se
suelta.
- **A:** dejarlo así. **B:** obligar a cancelarla y hacer otra.
- **Recomiendo A.**

### 18. Enter en un campo guarda la receta
La doctora escribe el primero de tres medicamentos, pulsa Enter y se guarda con uno. Se puede editar y agregar los otros dos.
- **Recomiendo dejarlo.** Es lo que hacen los demás formularios de la app.

### 19. La firma de la receta va solo en la última hoja
Con catorce medicamentos son tres hojas. Con firma en cada una serían cuatro.
- **Recomiendo dejarlo,** salvo que la farmacia pida firma en todas.

### 20. Tocar una media hora ocupada en el calendario
Con una cita de 10:00 a 10:45, la franja de 10:30 dice Ocupado hasta las 10:45, y tocarla abre el alta.
- **Recomiendo dejarlo,** porque en la última franja suele quedar tiempo libre.

### 21. Si un pago parcial cuenta en los ingresos del mes
Una corona de $5,000 en la que el paciente deja $2,000 de anticipo en mayo. Hoy la app suma esos $2,000 en mayo, y las pruebas
automáticas 19 y 21 esperan que no los sume. Ya estaba abierta en `tasks/2026-12-23-convex-only-gaps.md`.
- **A:** contar lo cobrado cuando entra. **B:** contar solo lo que ya se terminó de pagar.
- **Recomiendo A,** porque es el dinero que entró ese mes. Hay que corregir entonces esas dos pruebas.
- Ese mismo archivo deja otra parte por decidir: si el promedio de pacientes por día se divide entre todos los días del mes.

### 22. Una consulta gratis
La valoración de $0 se puede marcar Completada desde el menú de la lista, y el formulario no deja guardarla así porque pide un precio.
- **A:** dejarlo así. **B:** permitirlo en los dos cuando el catálogo dice $0. **C:** prohibirlo en los dos.
- **Recomiendo B.**

### 23. Una reserva que coincide solo en parte con una ficha
"María Elena López" reserva con el mismo teléfono que la ficha "María López". Hoy se une a esa ficha. Casi siempre es la misma persona,
y a veces es su hija.
- **A:** dejarlo así. **B:** abrir una ficha nueva y avisar que se parece a otra. **C:** que quien confirma elija.
- **Recomiendo C cuando exista la pantalla de la decisión 1, y A mientras tanto.**

### 24. El precio de una reserva si el servicio subió antes de confirmarla
Un paciente pide una limpieza cuando costaba $600. Al confirmarla ya cuesta $700. Hoy se le guarda en $700.
- **A:** dejarlo así. **B:** respetar el precio del día en que la pidió.
- **Recomiendo B si la página pública le enseñó el precio, y A si no.**

### 25. Confirmar una reserva cuando la clínica no ha configurado sus costos
Hoy se confirma y se guarda con costo cero, así que toda la cita parece ganancia. Si la misma cita se agenda a mano, la app no deja hasta
configurar los costos.
- **A:** dejarlo así. **B:** no dejar confirmar. **C:** dejar confirmar y avisar que la ganancia va a salir de más.
- **Recomiendo C.** El paciente no tiene por qué quedarse sin respuesta.

### 26. Bajar lo que ya está pagado
Subir lo pagado pide el permiso de cobrar, y bajarlo no.
- **Recomiendo pedir el mismo permiso para las dos cosas.**

### 27. Primera visita con fecha futura
Se puede escribir una primera visita del mes que viene.
- **Recomiendo no aceptarla.** Se llena sola con el primer tratamiento hecho.

### 28. Lo recién creado que no entra en la búsqueda o el filtro puesto
Con el filtro Pendiente puesto se registra un tratamiento Completado. Sale el aviso de éxito y la lista no lo enseña, así que parece que
no se guardó.
- **A:** dejarlo así. **B:** quitar búsqueda, filtros y página al crear algo. **C:** decir en el aviso que no se ve por el filtro.
- **Recomiendo B.**

### 29. Cambiar el paciente de un tratamiento que ya tiene receta
La receta se queda en el expediente de la persona anterior, ligada a un tratamiento que ahora es de otra.
- **A:** dejarlo así. **B:** soltar la receta del tratamiento y avisar. **C:** pasar la receta también a la otra persona.
- **Recomiendo B.** Una receta tiene el nombre de quien la recibió, y cambiarla sola sería peligroso.

### 30. Un nombre repetido escrito sin acentos
Existe "José Pérez" y se registra "Jose Perez". No avisa y quedan dos fichas.
- **Recomiendo comparar sin acentos,** junto con la decisión 8. Es `findDuplicatePatient`, en `lib/patients/patient-lookup.ts`, con
  `normalizeSearchText`.

### 31. Quién ve los ingresos en Tratamientos
Las tarjetas de arriba enseñan ingresos, precio promedio y ganancia también a quien no tiene permiso de ver reportes.
- **Recomiendo dejarles solo Cuentas por Cobrar.**

### 32. Por dónde empieza la pestaña Citas
Empieza por la cita más lejana. Con la agenda llena a tres meses, la de mañana queda al final.
- **Recomiendo empezar por la más cercana.** Se cambia en `convex/treatmentList.ts:169-179` y pide desplegar Convex.

### 33. Una receta con fecha futura o de hace años
Hoy se acepta sin avisar.
- **Recomiendo no aceptar una fecha futura, y avisar si tiene más de un año.**

### 34. Cuánto tiempo guarda el teléfono el recibo de una reserva
Lo guarda mientras la pestaña está abierta. Después la página dice de qué clínica es y ya no enseña el servicio ni el día.
- **A:** dejarlo así. **B:** guardarlo en el aparato para verlo otro día.
- **Recomiendo A.** Con B, otra persona que use el mismo teléfono podría ver qué servicio se pidió y para cuándo.

### 35. Varios tratamientos iguales con un solo saldo
Tres resinas de $850.75 suman $2,552.25. El paciente deja $2,000 y debe $552.25. Con Cantidad 3, escribir 552.25 le pone ese saldo a cada
una y queda debiendo $1,656.75.
- **A:** decir la suma en pantalla antes de guardar. **B:** que se escriba el total y la app lo reparta entre las tres.
- **Ya está hecho A.** Recomiendo B después.

### 36. Una reserva con un nombre que tienen dos fichas
Dos fichas dicen José Pérez y Jose Perez y comparten el teléfono. Pueden ser padre e hijo, o la misma persona registrada dos veces. La app
no deja registrar dos nombres idénticos, así que casi siempre es por un acento o por datos viejos. Llega una reserva de José Pérez, y al
confirmarla la cita va a la ficha más vieja.
- **A:** dejarlo así. Si es la misma persona está bien. Si son dos, la cita y lo que se debe pueden quedar en la ficha de la otra.
- **B:** no elegir y abrir una ficha nueva. Nunca se mezclan dos personas, pero cada reserva suma otra ficha.
- **C:** que quien confirma elija.
- **Recomiendo C cuando exista la pantalla de la decisión 1, y A mientras tanto.** Si en la decisión 8 se permite registrar dos nombres
  iguales, conviene hacer C al mismo tiempo.

## Para después

De lo encontrado, esto queda sin corregir porque es raro o casi no se nota. Las líneas son las del código en el commit `a92feb5`.

### Dos intentos de la misma reserva que llegan a la vez pueden dejar guardado el teléfono viejo (baja, dato mal)

- **Dónde:** `app/api/public/book/route.ts:627-651`, `678` y `758-775`, `app/api/public/book/form-tries.ts:33-49` (`keepLastTry`) y
  `lib/calendar/booking-request.ts:10-17`. Para la misma hora los dos intentos escriben la misma fila, porque su id sale del
  formulario, el servicio, el día y la hora.
- **Se reproduce:** mandar dos POST a `/api/public/book` con el mismo `request_id`, `attempt` 1 y 2, la misma hora y teléfonos
  distintos, separados entre 0 y 40 milésimas de segundo. Las dos respuestas son 201. Cuando el corregido llega primero quedó el
  teléfono viejo en 21 de 24, y cuando llega primero el viejo, en 10 de 24. Para otra hora salió bien en 48 de 48. En la vida real
  pasa cuando la señal se corta, la persona corrige el teléfono y la señal vuelve justo entonces.
- **Cambio:** que el número de intento entre en el id de la fila (`bookingIdFor` y `cameFromForm`, con `request_attempt ?? 1`), para que
  ninguno escriba encima del otro y `keepLastTry` borre siempre al anterior. Las filas ya guardadas sin ese campo se crearon con el id
  sin intento, y hay que seguir reconociéndolas. Para que un intento no le quite la hora al otro, pasar `requestId` a
  `fetchBusyRanges`, que ya lo acepta, y a `wasSlotTakenFirst` (`lib/calendar/server-conflicts.ts:269`), que hay que dejar que lo
  pase. La fila de un reenvío se busca entonces por servicio, día y hora. Dos cuidados: la solicitud rechazada se borra y se crea de
  nuevo, porque el orden de creación decide quién pidió antes, y `app/api/public/book/book-route.test.ts:91-275` ya
  cubre estos casos.

### Con teclado, el cursor se pierde en tres casos (baja)

- **Dónde:** `app/treatments/components/window-helpers.ts` (`useWindowFocus` y `findRowMenus`) y
  `app/prescriptions/components/PrescriptionFilters.tsx:33-38`.
- **Se reproduce:** en Tratamientos con el filtro Pendiente, Editar una fila, ponerla en Completado y guardar con Enter: la fila sale de
  la lista y el cursor queda en ninguna parte. Lo mismo al cambiar el estado de una fila cuya vecina de abajo está reembolsada. En
  Recetas, al pulsar Limpiar con Enter, porque el botón desaparece.
- **Cambio:** que `useWindowFocus` guarde `[opener, ...findRowMenus(opener)]` al abrir, y al cerrar enfoque el primero que siga en la
  página y llame a `keepCursor`, igual que `useReturnFocus`. Que `findRowMenus` use el menú de Acciones cuando la fila vecina no tiene
  menú de estado. En Recetas, enfocar `prescriptions-status` después de limpiar.

### Borrar un tratamiento deja ligadas su receta y su solicitud de reserva (baja)

- **Dónde:** `app/api/treatments/[id]/route.ts:534`, en la rama de Convex.
- **Se reproduce:** crear una receta ligada a un tratamiento y borrar el tratamiento. La receta se abre bien, y su `treatment_id` apunta
  a algo que ya no existe. Con una cita que salió de una reserva, la solicitud se queda confirmada con el id de la cita borrada.
- **Cambio:** al borrar, poner `treatment_id` en nulo en esas filas de `prescriptions` y de `public_bookings`.
- **Cuidado:** una reserva confirmada sin cita vuelve a contar como hora ocupada (`lib/calendar/server-conflicts.ts`). Al soltar la
  solicitud hay que cambiar también su estado, o la hora de la cita borrada quedaría apartada sin que nadie la vea.

### Un tratamiento con el estado `no_show` enseña una clave interna (baja)

- **Dónde:** `app/treatments/components/StatusMenu.tsx:36` y `59`. La ruta acepta ese estado
  (`app/api/treatments/[id]/route.ts:37`) y no existe el texto `treatments.states.no_show`.
- **Se reproduce:** solo mandando ese estado por la API. Ninguna pantalla lo pone, así que importa si hay datos viejos con él.
- **Cambio:** enseñarlo como Cancelado, que es lo que hace el calendario, o agregar el texto "No asistió" en los dos idiomas.

### Sospechas sin comprobar

- En la lista de Tratamientos, el globo de Saldo pendiente abierto con teclado no dejaba salir con Tab, había que pulsar Escape. Se vio
  una sola vez.
- Con el teclado del teléfono abierto (400 de alto), la parte visible del formulario de tratamiento queda en 84 a 110 píxeles.
- Dos pacientes viejos con el mismo nombre y el mismo teléfono, en los selectores. Nadie lo probó.
- Un tratamiento con fracciones de centavo en el precio no se podría reembolsar, contestaría 400. En la base local no hay ninguno, y en
  la de producción no se pudo revisar.

### Ideas

- Al bajar por la semana del calendario, que el nombre de cada día se quede a la vista. Lo impedía el marco de la app, y la rama de las
  ventanas compartidas ya lo quitó. Falta `sticky top-16 z-10 bg-card` en `app/treatments/calendar/components/WeekView.tsx:85`.
- Ordenar la lista de pacientes, filtrar por reembolsados y volver solo al calendario después de agendar desde ahí.
- Usar el catálogo de medicamentos en la receta (`tasks/backlog.md:22` lo da por terminado y el formulario no lo usa) y enseñar las notas
  para farmacia.
- Filtros de recetas más compactos en el teléfono.
- Repartir el abono entre varios tratamientos iguales.
- Avisar cuando el precio no cubre el costo, y que el aviso de pago diga el monto.
- Que el detalle del paciente enseñe el género y la vía de llegada.

## Avisos que dispara una cita

Ismael dejó fuera los avisos ("Los envíos de aviso que dispara una cita quedan como están"). Se anotan porque uno puede llegarle a la
persona equivocada. No se cambió nada ni se mandó ningún mensaje.

- **El recordatorio no sigue a la cita** (alta). `app/api/treatments/[id]/route.ts:283-305`. Al editar solo se cancelan los pendientes
  cuando el estado cierra la cita. Se reproduce en una clínica con recordatorios prendidos: agendar a Úrsula y en Editar cambiar el
  paciente, y a Úrsula le llega el día, la hora y el servicio de otra persona. Pasar una cita del 14 al 21 de junio, y el aviso se queda
  en el 13. Adelantarla del 15 al 9, y no llega ninguno. Cancelar y volver a Pendiente, y se queda cancelado. Cambio: sacar
  `scheduleConvexTreatmentReminders` de `app/api/treatments/route.ts:170` a un archivo compartido que borre los pendientes de esa cita y
  los vuelva a crear con la fila guardada. Llamarla al editar cuando cambien fecha, hora, paciente o estado, y también en el segundo envío
  del alta, que `route.ts:345` se salta con `if (!sentBefore)`. Antes lo hacía la base vieja, en
  `supabase/migrations/61_email_notifications_system.sql:117-178`.
- **Se programa seis horas antes de lo pedido** (media). `app/api/treatments/route.ts:199-201` lee la hora de la cita con el reloj del
  servidor, que va en UTC. Se reproduce con recordatorio de 24 horas y una cita a las 8:00: queda para las 2:00 de la madrugada del día
  anterior. `app/api/cron/send-reminders/route.ts:263` tiene el mismo error al calcular cuántas horas faltan. Cambio: una sola función
  que convierta con `CLINIC_TIME_ZONE`, de `lib/calendar/clinic-time.ts`, y que usen el alta, la edición y el envío.
- **Las citas confirmadas desde la reserva en línea se quedan sin recordatorio** (media). `app/api/bookings/[id]/route.ts:494-501`. Se
  reproduce confirmando una solicitud con los recordatorios prendidos. Cambio: llamar a la función compartida después de guardar, cuando
  ya se sabe que la hora no la ganó otra persona. Antes hay que cerrar el pendiente 17 de `tasks/2026-12-23-convex-only-gaps.md`, porque
  un recordatorio ya enviado se repetiría cada 15 minutos.
- **En una clínica nueva la pantalla dice que están prendidos y no se programa ninguno** (media) hasta que alguien pulsa Guardar en
  Ajustes, Notificaciones. `app/api/treatments/route.ts:183-184`, `app/api/onboarding/route.ts:104-114`,
  `app/api/workspaces/[id]/clinics/route.ts:60-79` y `app/api/settings/notifications/route.ts:91-100`. Se reproduce terminando la
  configuración inicial de una cuenta nueva y agendando una cita. Cambio: sacar `DEFAULT_SETTINGS` a un archivo compartido y usarlo cuando
  la clínica no tiene nada guardado, al programar y al enviar (`app/api/cron/send-reminders/route.ts:254-255`).
- **Al confirmar o rechazar una reserva no se le avisa al paciente.** `confirmBookingInConvex` y `rejectBookingInConvex`, en
  `app/api/bookings/[id]/route.ts`. El camino viejo mandaba un SMS al confirmar.

## Errores en archivos de otra zona

Ninguno se corrigió, porque esos archivos son de otras sesiones. Las líneas se comprobaron en esta rama. Donde dice "probado", el cambio
se probó en una copia.

### Lo que sigue pendiente con las ocho ramas juntas

La lista se volvió a leer en la copia con las ocho ramas. **La mayoría ya quedó resuelta en la rama de su zona. De lo alto y lo medio, esto
sigue igual.** Las líneas de este apartado son las de esa copia. Lo bajo no se revisó todo.

- **Página en blanco cuando la sesión ya no se puede renovar** (alta). `middleware.ts:371`. Visto en esa copia: pedir `/patients` con una sesión
  que ya no sirve contesta 200, sin contenido y con la dirección de entrar en la cabecera. El cambio está abajo, en "Entrar, sesión y clínica
  activa".
- **Lo que se crea desde un selector queda elegido aunque su ventana ya se haya cerrado** (media, dato mal).
  `components/ui/select-with-create.tsx:144-154`. En Tratamientos ya no pasa, porque lo cuidan el formulario y el asistente nuevo de
  servicios. Falta en la categoría de un servicio, un activo o un costo fijo. El código está abajo, en "Ventanas y formularios compartidos".
- **La ventana no se cierra hasta volver a bajar toda la lista** (media). `hooks/use-swr-crud.ts:150`, que espera a `refresh()`.
- **El texto seleccionado casi no se lee en claro** (media). `app/globals.css:33`. En el monto a cobrar ya se corrigió desde su ventana.
- **Una fecha mal guardada tumba toda la pantalla** (media). `lib/format.ts:82`.
- **Los medicamentos recetados se cortan en los 10,000 más viejos** (media cuando se llegue). Falta el índice en `convex/schema.ts`.
- **Recordarme no hace nada** (baja). `app/auth/login/page.tsx:93`.
- **Con las cookies bloqueadas no abre la reserva en línea** (baja). `components/providers/convex-auth-provider.tsx:17`.
- **Detalles** (baja). Dos botones pegados en teléfono (`components/ui/dialog.tsx:100`), lo que se teclea después de borrar la búsqueda con la
  X se pierde (`components/ui/search-input.tsx:60`), el botón Agregar no existe mientras carga (`components/ui/crud-page-layout.tsx:154`), el
  icono de fecha no se ve en oscuro (`app/globals.css:75`) y los gastos automáticos traen una nota en inglés
  (`convex/recurringExpenses.ts:109`).
- **La página traducida debería dejar de caerse en Chrome,** porque la app ya le pide no traducirla (`app/layout.tsx:22`). No se comprobó con
  el traductor real. Los textos sueltos siguen en `components/ui/select.tsx:136`, `components/ui/form-modal.tsx:182` y `187` y
  `components/auth/AuthForm.tsx:75` y `78`, por si otro navegador traduce de todos modos.

Lo que sigue es la lista completa, como estaba en esta rama.

### Entrar, sesión y clínica activa

- **La app regresa sola a la primera clínica** (alta). `hooks/use-current-clinic.ts:23-35`. Se reproduce con una cuenta que tiene dos
  clínicas: dejar guardada la segunda y recargar varias veces Pacientes, Tratamientos o Recetas. En 3 de 10 recargas en laptop aparece la
  primera, y la clínica guardada también cambia, así que lo que se registre después cae en la otra. Pasa porque la lista llega antes de
  leer la cookie. Cambio: `const cookieId = clinicId ?? getCookie('clinicId')`, y no escribir la cookie si ya nombra una clínica válida.
  Cuidado con un equipo compartido: si quien entra no puede abrir la clínica guardada, hay que pasar a la primera que sí pueda, o se queda
  con todo negado.
- **Quien tiene dos clínicas no puede pasar a la otra** (alta). `components/HeaderChrome.tsx:114` es el único lugar con el selector y nadie
  lo usa. `components/layouts/ContextIndicator.tsx:41-106` lleva a Espacios de trabajo, y ahí
  (`app/settings/workspaces/WorkspacesClinicsSettingsClient.tsx:425-444`) tocar la otra clínica no hace nada. Cambio: que el nombre del
  encabezado abra la lista de clínicas y llame a `setCurrentClinic` del contexto. `components/BusinessSwitcher.tsx:64` no sirve tal cual,
  porque cambia la clínica guardada y no avisa al contexto. Corregir antes el punto anterior.
- **Página en blanco cuando la sesión ya no se puede renovar** (alta). `middleware.ts:383-405`. La librería de entrada
  (`@convex-dev/auth/dist/nextjs/server/index.js:110-115`) envuelve la redirección con `NextResponse.next` y le quita el 307, así que el
  navegador recibe un 200 vacío con la dirección de entrar en la cabecera. Al recargar sí sale la pantalla de entrar. Se reproduce a los
  30 días de haber entrado, o si se pierde la respuesta que renovaba la sesión. Cambio: en `middleware()`, si la respuesta trae `location`
  y su estado no es una redirección, contestar `NextResponse.redirect` con las mismas cookies.
- **Al entrar, la mitad del equipo cae en Acceso Denegado** (media). `hooks/use-auth.ts:90` manda siempre a `/`, y `app/page.tsx` enseña
  el tablero aunque la cuenta no pueda verlo. Se reproduce entrando como doctor, asistente, recepción o consulta. Cambio: mandar a esas
  cuentas a la primera pantalla de su menú.
- **Editar y borrar no dicen de qué clínica hablan** (media). `hooks/use-swr-crud.ts:210-215` y `240-243`. Se reproduce con dos pestañas en
  clínicas distintas: en la primera, editar o borrar contesta que no existe. En Pacientes, Tratamientos y Recetas ya se corrigió, falta en las
  demás pantallas que usan ese archivo, como Servicios e Insumos. Cambio: mandar `clinic_id` al editar y `clinicId` en la dirección al borrar.
- **Con la sesión vencida el servidor contesta 500** (baja). `lib/convex/server.ts:253-272` y `lib/clinic.ts:188` y `291-303`. Se
  reproduce guardando la cookie, esperando una hora y pidiendo `/api/patients`. Cambio: atrapar ese error, tratarlo como sin sesión y
  contestar 401.
- **Recordarme no hace nada** (baja). `app/auth/login/page.tsx:130`. La casilla no está conectada, y al cerrar el navegador hay que entrar
  otra vez. Cambio: pasar `{ cookieConfig: { maxAge: 60 * 60 * 24 * 30 } }` en `middleware.ts:409` y `417`, y conectar la casilla o
  quitarla.
- **Cada pantalla pide lo mismo varias veces** (baja). `hooks/use-current-clinic.ts:17-20` y `hooks/use-permissions.ts:35`. `/api/clinics`
  se pide de 3 a 10 veces al abrir. Cambio: `useSwrApi('/api/clinics')`, que comparte la respuesta. Probado: queda una.

### Pantallas que se caen o no abren

- **Con la página traducida por el navegador, entrar y guardar tumban la pantalla** (alta). `components/ui/form-modal.tsx:138-152`,
  `components/auth/AuthForm.tsx:66-73` y `components/ui/select.tsx:133`. Se reproduce en Chrome con Traducir puesto: entrar a la cuenta, o
  guardar un paciente, una cita o un gasto, contestar "Cerrar sin guardar" o editar una receta desde su detalle. Sale "Application error".
  El paciente sí se guardó y parece que no. La causa es un texto suelto junto a un icono que aparece y desaparece. Cambio en cada lugar: un
  `<span>` alrededor del texto. En `select.tsx:133` es una línea, `<SelectPrimitive.ItemText><span>{children}</span></SelectPrimitive.ItemText>`,
  y en `form-modal.tsx` uno en `submitLabel` y otro en `secondaryAction.label`. El campo Estado de Tratamientos y el filtro Estado de Recetas ya
  no dependen de eso. Protección general, ya probada, en `app/layout.tsx` antes de cargar la app: que `Node.prototype.removeChild` devuelva el
  nodo sin error si ya no es hijo de ese elemento, y que `insertBefore` lo ponga al final si la referencia ya no está. El mismo patrón sigue
  en estos lugares:
  - `app/auth/verify-email/page.tsx:152`, `app/inbox/InboxClient.tsx:599`, `611`, `623` y `645`,
    `app/invite/[token]/InvitePageClient.tsx:293` y `301`.
  - `app/settings/SettingsClient.tsx:222`, `259` y `302`, `app/settings/booking/BookingSettingsClient.tsx:534`,
    `app/settings/export-import/components/ExportSection.tsx:209` y `349`, `ImportSection.tsx:247` de esa carpeta,
    `app/settings/notifications/NotificationsClient.tsx:502`, `533`, `630`, `688`, `728` y `756`,
    `app/settings/preferences/PreferencesClient.tsx:338`, `app/settings/reset/page.tsx:110`,
    `app/settings/security/SecuritySettingsClient.tsx:448`, `502`, `553`, `597` y `657`,
    `app/settings/snapshots/SnapshotsClient.tsx:316`.
  - `components/ai-assistant/AudioPlayer.tsx:100`, `components/dashboard/BreakEvenProgress.tsx:506`,
    `components/profile/DeleteAccountDialog.tsx:131` y `components/ui/error-state.tsx:185`.
- **En un iPhone con iOS anterior a 16.4 no abre ninguna página** (media). `app/layout.tsx:9` carga el chat en todas, y con él
  `components/ai-assistant/MessageContent.tsx` y `mdast-util-gfm-autolink-literal` 2.0.1, cuya línea `lib/index.js:135` usa `(?<=`, que ese
  Safari no entiende. Se imitó con un motor sin esa función, falta un iPhone real. Cambio: fijarla en 2.0.0 con `overrides` y no cargar el
  chat en `/book` ni en `/auth`.
- **Cuando algo falla sale una pantalla blanca en inglés y sin botones** (media). Faltan `app/error.tsx`, `app/global-error.tsx` y
  `app/not-found.tsx`. Se reproduce abriendo `/book` sin clínica. Cambio: agregarlos con textos en `messages`, un botón de volver a cargar y
  otro de ir al inicio. `global-error` se pinta sin el resto de la app, así que no puede depender del proveedor de idioma.
- **La pantalla queda en blanco hasta que baja todo el código** (media). `components/layouts/AppLayout.tsx:91-93`. Se reproduce con el
  código tardando 3 segundos: 3.7 segundos vacíos. Cambio: devolver el mismo marco con unas filas de `Skeleton`.
- **Una fecha mal guardada tumba toda la pantalla** (media). `lib/format.ts:73-90`. Se reproduce con una sola fila cuya fecha no sea
  válida. Cambio: devolver un guion cuando no se pueda leer.
- **Con las cookies bloqueadas no abre la reserva en línea** (baja). `components/providers/convex-auth-provider.tsx:17`. Se reproduce
  bloqueando las cookies en Chrome. Cambio: `storage="inMemory"` cuando leer `localStorage` falle, y proteger igual
  `contexts/workspace-context.tsx`, que también lo lee.

### Encabezado, menú y botón de Lara

- **En teléfonos de menos de 414 el botón del menú queda fuera de la pantalla** (alta). `components/layouts/MobileHeader.tsx:27-48` y
  `components/layouts/AppLayout.tsx:98-118`. Se reproduce abriendo cualquier pantalla a 360: el botón empieza en 370 y no hay otra forma de
  navegar. Cambio, probado de 320 a 430: `min-w-0 flex-1 overflow-hidden` en el bloque del logo (29), `shrink-0` en el de los botones (33),
  y en `AppLayout.tsx` `min-w-0` en el enlace (104), `shrink-0` en el icono (106) y `max-w-full` en lugar de `max-w-[180px]` (112).
- **El botón de Lara tapa la flecha de página siguiente** (alta). `components/ui/DataTable.tsx:422`, `components/layouts/AppLayout.tsx:196` y
  `components/ai-assistant/FloatingAssistant.tsx:43`. Se reproduce de 640 a 1536 de ancho: bajar al final de una lista y tocar la flecha
  abre Lara. También tapa el estado de la última cita del calendario. Cambio, probado: quitar `sm:pr-4` (la prueba `DataTable.test.tsx:133`
  lo exige y hay que ajustarla) y quitar `sm:pb-0`.
- **Al bajar por la semana del calendario no se sabe de qué día es cada cita** (baja). `components/layouts/AppLayout.tsx:96` y `196`:
  `overflow-x-hidden` impide que un encabezado se quede fijo. Cambio, probado: `overflow-x-clip` en las dos, y luego
  `sticky top-16 z-10 bg-card` en `app/treatments/calendar/components/WeekView.tsx:85`.

### Ventanas y formularios compartidos

- **Al pulsar Enter en un número se guarda el valor anterior** (alta). `components/ui/form-field.tsx:128-138` le entrega el valor, y no el
  evento, a los campos registrados. Se reproduce en Servicios: cambiar los minutos de 30 a 90 y pulsar Enter sin salir del campo. Se
  guarda 30. Cambio: agregar `value !== undefined` a la condición de la línea 130. Afecta a `ServiceForm`, `SingleDiscountModal`,
  `BulkDiscountModal`, `DiscountModal` y `GlobalDiscountModal`.
- **Crear algo desde un selector también guarda el formulario de atrás** (alta). `components/ui/form-modal.tsx:72-73`. Se reproduce en
  Gastos, Servicios o Insumos: llenar el formulario, abrir un selector, Agregar y Crear. Se crea lo nuevo y se envía también lo de atrás.
  Cambio: `e.stopPropagation()` junto al `preventDefault`. En Tratamientos ya se corrigió.
- **Lo que se crea desde un selector queda elegido aunque su ventana ya se haya cerrado** (media, dato mal).
  `components/ui/select-with-create.tsx:149-158` y `304-311`. Se reproduce con la red lenta, por ejemplo con la categoría o un insumo de un
  servicio: Agregar, Crear, cerrar con la X y elegir otra opción. Al llegar la respuesta se cambia a la recién creada. Si había otra ventana
  rápida abierta, también la cierra. En Tratamientos ya se corrigió casi todo desde el formulario, y con este cambio queda completo (ver
  "Límites que quedan"). Cambio, probado en una copia con las 180 pruebas que usan ese selector y con cuatro casos nuevos. Antes de
  `handleCreateClick`:

  ```tsx
  // Each time the quick window opens it has another number, and 0 is closed
  const lastWindow = React.useRef(0)
  const openWindow = React.useRef(0)
  const chosen = React.useRef(value)
  chosen.current = value
  const showCreate = (isOpen: boolean) => {
    openWindow.current = isOpen ? (lastWindow.current += 1) : 0
    setCreateModalOpen(isOpen)
  }
  /** What arrives with its window closed, or with another one open, only fills an empty field */
  const receive = (option: SelectOption, from: number) => {
    const isItsWindow = from !== 0 && openWindow.current === from
    setLocalOptions(prev => (prev.some(p => p.value === option.value)
      ? prev
      : [{ value: option.value, label: option.label }, ...prev]))
    if (isItsWindow || !chosen.current) onValueChange(option.value)
    try { onCreatedOption?.(option) } catch {}
    if (isItsWindow) showCreate(false)
  }
  ```

  Después, usar `showCreate` en todos los `setCreateModalOpen` que siguen. En `handleCreateSubmit`, guardar `const from = openWindow.current`
  junto a `setCreating(true)` y cambiar las líneas 150 a 158 por `receive(newOption, from)`. En el asistente, guardar el mismo `from` antes
  del `return` y dejar `onDone={(opt: any) => receive(opt, from)}`.
- **Con poca altura el botón Guardar queda cortado y no se alcanza** (alta). `components/ui/form-modal.tsx:104`, `117` y `118`, y
  `components/ui/mobile-modal.tsx:78` y `178`. Se reproduce con el teléfono acostado (844x390), a 320x568 y con el teclado abierto. Cambio,
  probado en nueve tamaños: `flex flex-col` en la 104, `min-h-0` en la 117 y `min-h-0 max-h-none sm:max-h-none` en la 118.
- **El selector no encuentra nombres escritos sin acento** (media). `components/ui/select-with-create.tsx:112-118`. Se reproduce buscando
  "gomez": dice Sin resultados e invita a crear otra vez a quien ya existe. Con cuatro personas del mismo nombre, buscar sin acento enseña
  solo a la que lo trae en su correo, y la receta puede quedar a nombre de otra. Cambio: comparar `normalizeSearchText` de
  `convex/treatmentList` en lo escrito y en la opción. No pide desplegar Convex. Buscar por teléfono tampoco encuentra a quien no tiene un
  nombre repetido, porque solo se mira la etiqueta.
- **En el teléfono, el campo Buscar o el botón Agregar de un selector quedan fuera de la pantalla** (media).
  `components/ui/select-with-create.tsx:192` y `209`. Se reproduce en Recetas a 390x844, filtro Paciente: el campo queda de -49 a -1
  píxeles. Cambio: `max-h-[var(--radix-popover-content-available-height)]` con `flex flex-col` en la ventana, y `min-h-0 flex-1` en la
  lista en lugar de su altura fija.
- **Guardar con datos faltantes parece que no hace nada** (media). `components/ui/form-modal.tsx:72-82` y `components/ui/form-field.tsx:115`.
  Se reproduce en teléfono: bajar hasta el final sin llenar lo obligatorio y pulsar Guardar. Los errores salen arriba, fuera de la vista.
  Cambio: llevar a la vista el primer error y enfocar su campo, con `aria-invalid` y `aria-describedby`.
- **El botón Atrás del teléfono, o tocar fuera, borra lo escrito sin preguntar** (media). `components/ui/mobile-modal.tsx:78-100` y `96`. Se
  reproduce escribiendo en cualquier alta y usando Atrás. En Pacientes, Tratamientos y Recetas ya se resolvió con `useBackButton`, de
  `app/treatments/components/window-helpers.ts`, y una pregunta antes de cerrar. Falta en las demás.
- **Con teclado, el cursor se queda detrás de la ventana y se pierde al cerrarla** (media). `components/ui/mobile-modal.tsx:87-94` y
  `components/ui/dialog.tsx:62`. Se reproduce abriendo un alta con Enter y pulsando Tab: recorre la página tapada. Cambio, probado: al abrir,
  enfocar el contenido con `preventScroll`, y al cerrar devolver el cursor a lo que lo tenía.
- **Los botones dicen Save y Cancel con la app en español** (media). `components/ui/form-modal.tsx:60-61`. Se reproduce en cualquier ventana
  que no manda su propio texto. Cambio: usar `common.save` y `common.cancel` por defecto.
- **Un año escrito con dos cifras se guarda como año 26** (media). `components/ui/form-field.tsx:147-148`. Se reproduce escribiendo una
  fecha con el teclado como 12 23 26. Cambio, probado: `min` 1900-01-01 y `max` 2100-12-31 por defecto cuando el campo es de fecha.
- **La rueda del ratón cambia los números** (baja). `components/ui/input.tsx:11`. Se reproduce con el cursor dentro de un campo de número y
  moviendo la rueda. En los formularios de esta zona ya se corrigió.
- **Detalles del selector** (baja). `components/ui/select-with-create.tsx`: en `188` un nombre largo se encima con el campo de abajo, y
  con la página traducida sigue diciendo "Seleccionar" aunque la elección sí se hizo (`<span className="truncate">` arregla las dos cosas,
  probado), dibuja todas las opciones de golpe y con 386 pacientes en un teléfono lento se detiene 801
  milésimas (dibujar las primeras 50), y en `100`, `128`, `219`, `287` y `321` deja mensajes de depuración en la consola.
  `components/ui/select.tsx:77` abre un menú de 885 píxeles con un nombre largo (`max-w-[var(--radix-select-content-available-width)]`,
  probado).
- **Detalles de las ventanas** (baja). `components/ui/dialog.tsx:100` deja pegados los dos botones en el teléfono (`gap-2 sm:gap-0`).
  `components/ui/ConfirmDialog.tsx:76-85` se ensancha con un nombre largo, y en `56-57`, `121` y `131-144` sus textos están fijos en
  español, igual que `components/ui/crud-page-layout.tsx:214`. Se ve con la app en inglés al borrar cualquier cosa.
  `components/ui/form-field.tsx:174` tiene fijos "Ocultar contraseña" y "Mostrar contraseña".

### Listas, tablas y filtros compartidos

- **Si la lista no carga, la pantalla dice que no hay datos e invita a crear** (alta). `hooks/use-swr-crud.ts:142-151` no entrega el error y
  `components/ui/crud-page-layout.tsx:180-193` enseña la lista vacía. Se reproduce con la API contestando 500 o sin internet. Cambio:
  devolver `error` y enseñar `common.loadError` con un botón Reintentar. En esta zona ya se corrigió.
- **Todo el tiempo, Limpiar y Este año esconden lo que tiene fecha futura** (alta). `components/ui/date-range-picker.tsx:114-122` y
  `262-269` cortan en el día de hoy. Se reproduce eligiendo Este mes y luego Todo el tiempo. Afecta a Inicio, Gastos y Mercadotecnia.
  Cambio: que Todo el tiempo mande las dos fechas vacías y que Este año termine el 31 de diciembre.
- **Una búsqueda sin resultados dice que no hay datos** (media). `components/ui/crud-page-layout.tsx:180-193`. Se reproduce buscando "zzz".
  Cambio: con búsqueda o filtros puestos, usar `common.noResults` y un botón `filters.clearAll`.
- **Los avisos enseñan códigos o frases en inglés del servidor** (media). `hooks/use-swr-crud.ts:187-188`, `199`, `218-219`, `230` y `258`.
  Se reproduce repitiendo un nombre que ya existe, o guardando sin internet ("Failed to fetch"). Cambio: el mapeo de
  `hooks/use-crud-operations.ts:161-177`, y una frase traducida para sin conexión, sin permiso y falla del servidor.
- **La ventana no se cierra hasta volver a bajar toda la lista** (media). `hooks/use-swr-crud.ts:191-196` y `222-227`. Se reproduce con red
  lenta. Cambio, probado: `void mutate()` antes de `return true`. En `307`, cada búsqueda quita la lista mientras espera, y se arregla con
  `loading: isLoading && data === undefined`.
- **El calendario del filtro de fecha sale cortado** (media). `components/ui/date-range-picker.tsx:425-432`. Se reproduce a 1280x800 y con
  el teléfono acostado: no se ven el mes ni las flechas. Cambio, probado: `max-h-[var(--radix-popover-content-available-height)]` con
  `overflow-y-auto`. Ese calendario además sale en español con la app en inglés.
- **Los montos grandes salen cortados en laptop** (media). `components/ui/summary-cards.tsx:121-125`. Se reproduce a 1280 con ingresos de más
  de un millón: "$2,535,38...". Cambio, probado: `lg:text-xl 2xl:text-2xl`.
- **No se puede ordenar una tabla con el teclado** (baja). `components/ui/DataTable.tsx:334-346`. Cambio: un `button` dentro del `th` y
  `aria-sort`.
- **Con la página traducida, el contador de páginas se queda en el de antes** (baja). `components/ui/DataTable.tsx:426` y `439`. Se reproduce
  pasando de página con Traducir puesto. Cambio: escribir cada contador como un solo texto, con una plantilla.
- **Al pasar de página se queda abajo** (baja). `components/ui/DataTable.tsx:162-168`. Cambio: llevar a la vista el inicio de la tabla.
- **El círculo de carga no se ve** (baja). `components/ui/DataTable.tsx:227` y `app/services/components/ServicesTable.tsx:659` usan
  `border-3`, que no existe. Cambio: `border-2`.
- **Después de borrar la búsqueda con la X, lo siguiente que se teclea se pierde** (baja). `components/ui/search-input.tsx:58-60`. Cambio:
  `ref.current?.focus()` al limpiar.
- **Filtros** (baja). `components/ui/smart-filters.tsx`: en `64-83` y `106-108` un filtro apagado cuenta como puesto y sale "Filtros 1" sin haber
  filtrado (descartar también `v === false`). En `190-203` el filtro de fecha no dice qué fecha filtra (usar `config.label`). En `300-317`
  la lista de pacientes no tiene orden ni buscador. En `363-384` Mínimo y Máximo quedan pegados a su campo y sin unir (`block mb-1`, y
  `htmlFor` con `useId`).
- **Encabezado de las listas** (baja). `components/ui/crud-page-layout.tsx`: en `147` el buscador queda corrido a la derecha en teléfono
  (`items-stretch sm:items-end`, probado), y en `160` el botón Agregar no existe mientras carga (`onAdd && (loading || items.length > 0)`,
  probado).
- **Controles de menos de 44 píxeles en teléfono** (baja). `components/ui/smart-filters.tsx:219`, `292` y `527`,
  `components/ui/DataTable.tsx:189-200`, `432` y `444`, `components/ui/ActionDropdown.tsx:40-41`, `components/ui/mobile-modal.tsx:106`,
  `components/ui/dialog.tsx:70`, `components/ui/form-field.tsx:151`, `components/ui/select.tsx:122`, `components/ui/sheet.tsx:69` y
  `components/ui/search-input.tsx:88`. Cambio: `min-h-11 min-w-11` solo en pantallas chicas.
- **Nombres en inglés, o sin nombre, para el lector de pantalla** (baja). `components/layouts/MobileHeader.tsx:40`,
  `components/ui/theme-toggle.tsx:44`, `components/ui/mobile-modal.tsx:108`, `components/ui/dialog.tsx:72`,
  `components/ui/form-modal.tsx:111` y `215-216`, `components/ui/DataTable.tsx:178-200`, `431` y `443`, `components/ui/sheet.tsx:71`,
  `components/ui/search-input.tsx:88`, `components/ui/ActionDropdown.tsx:42` y `components/ui/crud-page-layout.tsx:151`. Dicen "Close",
  "Open menu", "Previous page", "Clear search", o nada. `common.close` ya existe, lo demás pide claves nuevas.
  `components/ui/mobile-form-advanced.tsx:107` no dice cuál opción está elegida.

### Colores

- **El texto seleccionado desaparece en claro** (media). `app/globals.css:32-34`. Se reproduce abriendo Registrar Pago en claro: el monto
  abre seleccionado y parece vacío, con un contraste de 1.27. Cambio: `text-foreground` en lugar de `text-primary-foreground`.
- **En oscuro los campos no se distinguen y las líneas salen casi blancas** (media). `app/styles/base.css:88` y `94-96`,
  `app/globals.css:2-7` y `tailwind.config.ts:20`. `--input` vale `0 0% 14%` y la caja de un campo tiene un contraste de 1.03 a 1.06 contra
  el fondo. Cambio, probado: `--input` en `0 0% 28%` y `borderColor: { DEFAULT: 'hsl(var(--border))' }`. Cambia las líneas de toda la app,
  conviene ver una captura antes de cerrar.
- **Las etiquetas de estado casi no se leen** (media). `components/ui/badge.tsx:17-20` y `components/ui/summary-cards.tsx:36`. Blanco sobre
  ámbar da 2.15 y sobre verde 2.54. Cambio: fondos `emerald-700` y `amber-700`, `text-yellow-700` en la tarjeta y `--destructive` en un rojo
  600 (`app/styles/base.css:24` y `81`). En oscuro, el texto blanco sobre `--primary` da 3.6.
- **En oscuro los botones de color se vuelven grises al pasar el ratón** (baja). `app/styles/base.css:174`. Se reproduce en el botón Mes del
  calendario. Cambio, probado: `:not([class*="bg-"])` en los dos selectores.
- **En oscuro no se ve el icono de los campos de fecha** (baja). `app/globals.css:74-76`. Cambio, probado: `filter: none`.

### Textos

- **Facturación enseña claves internas en toda la página** (media). `messages/es-overrides.json:487` y `messages/en-overrides.json:520`. Se
  reproduce en el menú de la cuenta, Facturación: sale `billing.title`. Cambio: quitar la línea `"billing": "Billing"` de los dos archivos.
- **Textos que pisan a los buenos** (baja). `messages/es-overrides.json:43` ("View"), `359`, `366` y `368` ("DefaultUser", "NoEmail" y
  "NoPhone", que se ven en `components/layouts/AppLayout.tsx:86` y `app/settings/account/page.tsx:67`, `138` y `141`), `426-452` sin acentos
  ni signos, `441` ("Duracion") y `697` ("Logout"). `messages/en-overrides.json:147-149` y `961` en español con la app en inglés, y `461`,
  `468` y `470`. Cambio: borrar esas claves, revisando antes que existan en `es.json` y en `en.json`.
- **Agregar activo sale en inglés y otras ventanas enseñan nombres internos** (baja). Faltan `assets.addAssetDialogTitle`,
  `editAssetDialogTitle`, `form*Label`, `formSaveButton`, `formCancelButton` y `formCategoryLabel`, `settings.clinics.createTitle` y
  `editTitle`, `common.saved` y `time.min_hours_help`. Se ven en `app/assets/page.tsx:314-375` y en
  `app/settings/workspaces/WorkspacesClinicsSettingsClient.tsx:463-464`. En Configuración, la sección Mantenimiento trae sus dos
  descripciones en inglés.
- **Autoagendamiento va sin acentos y con palabras técnicas** (baja). `messages/es.json:2308-2347`: "Slug publico", "Duracion del slot",
  "Minutos de buffer". Cambio: "Dirección de tu página", "Cada cuánto se ofrece una hora" y "Minutos libres entre citas".
- **Otros** (baja). `components/ui/error-state.tsx` usa `common.retry`, que no existe. `app/loading.tsx` tiene un texto fijo que habla de
  "tu espacio de trabajo" y sale también en la reserva en línea. Sin uso: `booking.confirmation.email`, `emailDesc`, `reminder` y
  `reminderDesc`.

### Requisitos antes de guardar y Servicios

- **Un permiso negado o una lectura lenta cuentan como configuración faltante** (alta). `lib/requirements/validators.ts:7`, `53` y `59-68`, y
  `lib/requirements/index.ts:56-58`. Se reproduce en Servicios y Activos con una cuenta que no puede ver costos, o con lecturas de más de
  cinco segundos: dice "Faltan pasos para continuar" con nombres internos (supplies, depreciation), saca de la pantalla y se pierde lo
  escrito. Cambio: que "no se pudo leer" no cuente como faltante, porque el servidor lo revisa al guardar, y leer los requisitos a la vez.
  El alta de tratamientos ya no pasa por ahí.
- **El asistente rápido de servicio enseña un precio y guarda 0** (alta, dinero). `components/services/ServiceQuickWizard.tsx:287`. Se
  reproduce desde Agregar tratamiento, Agregar servicio, 45 minutos, precio de $1,850 y terminar: queda con precio 0 y margen 30. Cambio:
  mandar también `margin_pct: margin` y `target_price: priceCents / 100`, que la ruta ya entiende (`app/api/services/route.ts:447-456`). En
  `49` y `113`, si no se tocan los 30 minutos iniciales, enseña $0.00, porque el costo por minuto vive en una referencia que no repinta:
  hay que pasarlo a estado. En `289-292`, repetir un nombre enseña el error crudo del servidor.
- **Dice que faltan costos fijos cuando ya existen, y su botón borra lo escrito** (media). `app/api/setup/status/route.ts:51-52` pide
  `is_active === true`, y `app/api/fixed-costs/route.ts` no guarda ese campo. `components/services/ServiceQuickWizard.tsx:196-198` abre
  Costos fijos en la misma pestaña. Se reproduce en una clínica nueva con sus costos puestos desde la app: Agregar tratamiento, escribir
  notas, Agregar servicio, Abrir Costos fijos y volver con Atrás. Cambio: contar con `is_active !== false`, abrir en otra pestaña, y que
  las altas de servicios y de costos fijos guarden `is_active: true`.
- **En Servicios se pierde lo que se teclea en Duración** (media). `app/services/page.tsx:105` (`mode: 'onBlur'`). Se reproduce escribiendo
  una letra en el nombre, borrándola, pasando a Duración, volviendo a escribir el nombre, tocando Duración y tecleando 5: el 5 no se
  escribe. Cambio: `CALM_MESSAGES`, de `app/treatments/components/window-helpers.ts`. El aviso en inglés sale de `lib/schemas.ts:110`.
- **Borrar un servicio con solicitudes pendientes no avisa** (baja). `app/api/services/[id]/route.ts:500-503`. Se reproduce reservando un
  servicio en la página pública y borrándolo: la solicitud ya no se puede confirmar y su hora sigue apartada. Cambio: contar también las
  solicitudes pendientes y contestar 409.
- **Un equipo sin meses de vida útil encarece todos los servicios** (baja, dinero). `app/api/services/route.ts:111` y `315`, y
  `lib/ai/ClinicSnapshotService.ts:751`. Se reproduce con un equipo de $60,000 con años y sin meses, y un servicio de 30 minutos a $1,000:
  la lista dice $324.30 de costo fijo en lugar de $90. Cambio: `calculateFixedCostPerMinute`, de `app/api/treatments/costs.ts`. En `140`
  hay además un tope de 5,000 filas para los insumos de servicios, y el costo por minuto no se redondea igual que en Tratamientos.

### Gastos, activos y campañas

- **Editar un gasto que se repite vuelve a crear los meses pasados** (alta, dinero). `app/api/expenses/[id]/route.ts:27-55` y `246-248`. Se
  reproduce con un gasto mensual de $10,000 del 15 de enero, ya repetido hasta junio: cambiar solo la nota y guardar. La siguiente fecha
  regresa al 15 de febrero y a la semana quedan $110,000 en lugar de $60,000. Cambio: recalcular solo si cambiaron la fecha, el intervalo,
  el día o la marca de repetir.
- **Un gasto del día 29, 30 o 31 se salta los meses cortos** (media, dinero). `app/api/expenses/route.ts:40-66` y
  `app/api/expenses/[id]/route.ts:27-55`. Se reproduce con un gasto mensual del 31 de enero: el siguiente queda en 31 de marzo. Cambio:
  `advanceNextDue`, de `convex/lib/recurringDates.ts`.
- **Quitar el insumo, el costo fijo o la campaña de un gasto no se guarda** (media, dinero). `app/expenses/components/ExpenseForm.tsx:170`,
  `298` y `312` mandan `undefined`, y `app/api/expenses/[id]/route.ts:217-223` rechaza `null`. Se reproduce editando un gasto con insumo,
  eligiendo Ninguno y guardando: dice que se actualizó y sigue ligado, con las mismas existencias. Cambio: mandar `null`, aceptarlo y
  devolver las existencias.
- **Un activo creado desde un gasto queda sin precio** (media, dinero). `app/api/expenses/route.ts:182-194` y `513-525`. Se reproduce
  registrando un gasto de $36,000 con Crear activo a 3 años: el total de Activos da NaN. Cambio: guardar `purchase_price_cents`,
  `depreciation_months` (años por 12) y `purchase_date`.
- **Marcar Crear activo al editar un gasto no hace nada** (media). `app/api/expenses/[id]/route.ts:225-234` y
  `app/expenses/components/ExpenseForm.tsx:337-367`. Cambio: esconder esa casilla al editar.
- **Se puede crear dos veces la misma campaña** (baja). `app/api/marketing/campaigns/route.ts:262-275`. Se reproduce desde el alta de
  paciente, creando una con el nombre y la plataforma de otra. Los pacientes y el gasto quedan repartidos. Cambio: buscar una igual y
  contestar 409 con ella.
- **Textos** (baja). `app/expenses/page.tsx:291` enseña `expenses.expenses.title` (usar `t('expenses')`). `lib/types/expenses.ts:122-134`
  trae los errores fijos en español. `app/assets/page.tsx:164` dice "$∞" en un equipo sin meses. `convex/recurringExpenses.ts:88` agrega
  una nota en inglés a los gastos automáticos, y corregirlo pide desplegar Convex.

### Reserva en línea y sus ajustes

- **Usar todos los servicios deja la página pública sin ninguno** (alta). `app/settings/booking/BookingSettingsClient.tsx:131` y `193`. Se
  reproduce encendiendo ese interruptor, guardando y abriendo `/book`. Una clínica que nunca eligió servicios lo ve encendido desde el
  principio. Cambio, probado: guardar los id de todos los activos, y al cargar tratar la lista vacía o completa como encendido. Las que ya
  guardaron la lista vacía se corrigen al volver a guardar.
- **Un paciente nuevo ve la página de reserva en inglés** (alta). `i18n/request.ts:20`. Se reproduce en un navegador sin la cookie de idioma.
  Cambio: usar el idioma del teléfono. Cambia el idioma inicial de toda la app y necesita el sí de Ismael.
- **Guardar en Autoagendamiento o en Preferencias no avisa nada** (alta). `hooks/use-toast.ts:139` guarda avisos que ninguna pantalla
  dibuja. Se reproduce guardando con la API contestando 500, y también cuando sale bien. Cambio, probado: que `toast()` llame a sonner con un
  id propio. A la vez, dejar `showErrorToast` apagado por defecto en `hooks/use-api.ts:44` y `hooks/use-swr-api.ts:173`, o saldrán avisos dobles.
- **Prender las reservas sin escribir la dirección deja a la clínica sin enlace** (media). `app/api/settings/booking/route.ts:250-272` y
  `app/settings/booking/BookingSettingsClient.tsx:285-306`. Se reproduce prendiendo Habilitar reservas y guardando: sigue diciendo "Guarda
  para generar el enlace" y Guardar queda apagado. Cambio: generarla del nombre de la clínica, como hacía la base vieja
  (`supabase/migrations/62_public_booking_support.sql:200-255`), y contestarla para que salga sin recargar.
- **Guardar cualquier ajuste borra los minutos propios de cada servicio** (baja). `app/api/settings/booking/route.ts:275-302`. Se reproduce
  con un servicio publicado a 60 minutos y 30 en el catálogo: cambiar solo el mensaje y guardar. Pasa a 30 y se ofrece el doble de horas.
  Cambio: conservar la fila de cada servicio y cambiar solo `display_order`.
- **La dirección pública pierde las letras con acento** (baja). `app/api/settings/booking/route.ts:98-106`. "Clínica Ñandú Sonrisas" queda
  `cl-nica-and-sonrisas`. Cambio, probado: `normalize('NFD')`, como en `app/api/categories/[id]/route.ts:21`.
- **Si Autoagendamiento no carga, gira para siempre** (baja). `app/settings/booking/BookingSettingsClient.tsx:135-138` y `247-253`. Cambio:
  enseñar `load_error` con un botón Reintentar.
- **La página pública carga lo que no usa** (baja). `app/layout.tsx:35` monta el chat también en `/book`, y `hooks/use-current-clinic.ts:18` y
  `contexts/workspace-context.tsx:570` piden datos de cuenta que contestan 401. `app/layout.tsx:15` no pone título a la pestaña.
- **Aceptar pacientes nuevos no hace nada** (baja). `allow_new_patients` se guarda en Ajustes y ninguna ruta la mira.
- **Una sala de espera puede quedarse sin poder reservar** (baja). `scripts/firewall/rules.sh:36-43` permite 10 solicitudes por hora por
  conexión, y todos los teléfonos con el mismo wifi cuentan como uno. Leído en el archivo, falta comprobarlo.

### Respaldos, exportar e importar

- **Restaurar un respaldo pierde datos y dice que salió bien** (alta). `lib/export/importer.ts:668`, `720` y `1352`. Se reproduce con un
  paciente con nota de alergia, un tratamiento de $1,000 con $400 pagados, otro de $500 pagado y una receta con folio: exportar e importar
  ese mismo archivo. Queda sin notas, primera visita ni vía de llegada, Cuentas por Cobrar dice $1,500 en lugar de $600 y las recetas pierden
  el folio. El archivo sí los trae. Cambio: copiar la fila completa y cambiar solo los identificadores, con una prueba de ida y vuelta.
  Falta revisar gastos, insumos, activos y cotizaciones. En `491` tampoco copia `depreciation_months`.
- **Después de importar, su dueño no puede abrir nada** (alta). `lib/export/importer.ts:248-275` no crea la fila de `workspace_users`, y todo
  contesta 403. Se reproduce importando y pulsando Ir al Workspace. Cambio: guardarla con quien importa como dueño y activo.
- **Exportar falla siempre que hay un equipo creado en la app** (media). `lib/export/checksum.ts:158`. Se reproduce agregando un equipo en
  Activos y pulsando Exportar Datos: 500 con un texto técnico en inglés. Cambio: comparar con `!= null` y traducir el mensaje.
- **La copia de seguridad dice que se creó aunque falle** (media). `lib/snapshots/storage.ts:482-503`. Se reproduce con la subida del archivo
  fallando: contesta 201 y al pedirla da 404. La copia automática de antes de restaurar usa lo mismo (`lib/snapshots/importer.ts:69-77`).
  Cambio: lanzar el error cuando Convex es el único almacén.
- **Reiniciar no funciona** (baja). `app/api/reset/route.ts` solo usa la base vieja. Cambio: esconder la opción
  (`app/settings/reset/page.tsx:39`) hasta que se pase a Convex.

### Tablero, Lara y Ajustes

- **El tablero suma como ingreso el dinero reembolsado** (media, dinero). `lib/calc/metrics.ts:113` (`collectedRevenueCents`). Se reproduce
  registrando un tratamiento pagado de $7,777 y reembolsándolo: la lista baja y el tablero no. Cambio: devolver 0 con `is_refunded`, y
  revisar que el tablero, las gráficas, los reportes, el retorno de campañas y Lara le manden ese campo.
- **El costo por minuto puede salir de un campo viejo** (baja, dinero). `app/api/time/cost-per-minute/route.ts:81` lee `work_days` antes que
  `working_days_per_month`. Con 5 y 20 da 1200 en lugar de 300. Solo afecta a filas viejas.
- **El tablero baja todos los tratamientos** (baja). `hooks/use-dashboard.ts:290`.
- **Registrar un tratamiento con Lara nunca guarda** (media). `components/ai-assistant/EntryMode/GenericEntryFlow.tsx:149-190` y
  `lib/ai/contexts/EntityContextBuilder.ts:167-173`. Se reproduce con el botón de Lara, Registrar, Tratamiento: pregunta por Patient Id y
  termina en "Patient not found". Cambio corto: `available: false` en `components/ai-assistant/EntryMode/EntitySelector.tsx`. Completo:
  buscar el nombre, pedir que elija y mandar precio y margen.
- **Registrar un paciente con Lara sale en inglés** (media). `GenericEntryFlow.tsx:65`, `183`, `253` y `328`. Reiniciar lleva a la última
  pregunta, y el paciente queda sin primera visita. Cambio: `patients.fields`, `getEntityDisplayName`, `describePatientError`,
  `currentFieldIndex` en 0 y mandar `first_visit_date`. En `365-392`, a 320 y 360 no se ve el botón de enviar (`min-w-0` al campo y
  `shrink-0` al botón).
- **Entrar a Preferencias quita el modo oscuro** (media). `app/api/settings/preferences/route.ts:96-99`,
  `app/settings/preferences/PreferencesClient.tsx:112` y `app/layout.tsx:57`. Se reproduce en oscuro sin preferencias guardadas, solo con
  abrir la pantalla. Cambio: no aplicar el tema al cargar (probado) y encender `enableSystem`. En `92-95` la zona horaria sale vacía a quien
  nunca la guardó, y al guardar otra cosa quedaría UTC (`defaultPreferences().timezone`).
- **No se puede crear un rol propio** (media). `app/api/team/custom-roles/route.ts:95-136` solo escribe en la base vieja y contesta 500.
  Cambio: agregar la rama de Convex.

### Convex y servidor

- **Con más de 2,000 tratamientos desaparecen los más nuevos** (alta cuando se llegue). `convex/migration.ts:228-234` y `264-267` leen los más
  viejos primero. Se reproduce con 2,005 tratamientos. En esta zona ya no se usa ese tope para revisar horas ocupadas. Cambio: leer del más
  nuevo al más viejo y avisar en pantalla cuando venga `truncated`. Pide desplegar Convex.
- **Cada alta recorre la tabla entera, y dos a la vez pueden chocar** (media). `convex/migration.ts:99-115` y `341`. Se reproduce con ocho
  altas al mismo tiempo: tres contestaron 500. Cambio: usar solo el índice, después de comprobar que no queden filas sin `legacyId`. En ese
  mismo cambio hay que mover el número de receta a un solo paso de Convex (ver "Límites"). Pide desplegar Convex.
- **Los medicamentos recetados se cortan en los 10,000 más viejos de todas las clínicas** (media cuando se llegue).
  `convex/migration.ts:288-300`. Cambio: un índice por `prescription_id` en `convex/schema.ts`, y usarlo en `listAllItems`, de
  `app/api/prescriptions/convex-store.ts`. Pide desplegar Convex.

### Pruebas y sospechas

- Hay que volver a tomar las imágenes de Cypress `public-booking-mobile-light` y `treatments-calendar-desktop-light`.
- `components/ui/input.tsx:14` usa letra de 14 píxeles, y el iPhone amplía la pantalla al tocar un campo así. Falta un iPhone real.
- Bandeja de entrada: una conversación queda ligada a un paciente borrado (`app/api/inbox/convert/route.ts:46-55`), en `116` guarda la primera
  visita con el día en UTC, y esa ruta todavía lee de la base vieja. Leído en el código, sin comprobar en pantalla.
- `contexts/workspace-context.tsx:340` deja un mensaje de depuración en la consola.
