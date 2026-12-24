# Depurar pacientes, citas, cobros, recetas y reservas

**Tareas que cierra**: TASK-20261123-patient-clear-fields, TASK-20261123-source-filter y las pruebas 17 y 28 de
`tasks/2026-12-23-convex-only-gaps.md`
**Versión**: la sube quien junta las ocho ramas

## Contexto

Ismael pidió depurar toda la app con ocho sesiones a la vez. Esta es la de pacientes: lo que la doctora y su asistente
usan todos los días para registrar pacientes, agendar, cobrar, recetar y recibir reservas por internet.

## Cómo se buscó

- La app se recorrió con un navegador de verdad y la clínica inventada, con 331 pacientes y más de 800 tratamientos, en
  los diez tamaños de pantalla que pide el encargo, en claro y oscuro, en español e inglés, y con la hora de México.
- Cada error se repitió antes de tocar nada. Lo que no se pudo repetir se descartó o quedó como sospecha.
- Los errores de lógica tienen una prueba que falla con el código anterior.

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

## Botones que no se pueden usar

La asistente, la recepción, el doctor y la cuenta de consulta veían Agregar, Editar, Registrar pago, Reembolsar o Eliminar
aunque no pudieran, y se enteraban con un mensaje en inglés después de llenar todo. Ahora cada quien ve solo lo que puede
hacer. Las reglas del servidor no cambiaron. Comprobado en la app con las cuentas de dueña, doctor, asistente, recepción y
consulta.

## Usos reales que se probaron

1. **Agendar y cobrar la mitad en un teléfono de 360.** Paciente que ya existía, con nombre muy largo. Precio $2,500, pagó
   $1,250, debe $1,250. La lista y lo guardado coinciden.
2. **Completar el pago otro día y luego reembolsar.** El cobro propuso los $1,250 que faltaban. Después del reembolso la lista
   dice Reembolsado, ya no ofrece cobrar, y la ficha del paciente cuenta $0 de ingresos.
3. **Vaciar el teléfono de un paciente y deshacerlo.** Control Z lo devuelve dentro del formulario. Al salir sin guardar
   pregunta. Guardado vacío queda vacío, y al volver a ponerlo todo lo demás sigue igual que antes.
4. **Encontrar un tratamiento entre 885.** Filtro, página 3, abrir la ficha y volver: mismo filtro, misma página y misma fila,
   en laptop y en teléfono.
5. **Reservar la misma hora desde dos pestañas.** Se guardó una. A la otra le dijo que el horario se acababa de ocupar y
   conservó sus datos.
6. **Pegar desde otra app.** Un precio con signo y coma, un teléfono con espacios y un nombre con espacios de sobra.

## Convex

`convex/treatmentList.ts` cambió y funciona con la versión publicada y con la nueva. La app ya busca y cuenta bien sin
desplegar Convex. Al desplegarlo, la lista sin búsqueda usa las mismas reglas dentro de la base.

## Riesgos y vuelta atrás

- No cambia ninguna tabla ni reescribe datos guardados. Volver a la versión anterior no necesita nada más.
- Dos personas que cobran el mismo tratamiento en la misma décima de segundo todavía se pueden pisar. Cerrarlo pide una
  función nueva en Convex.
