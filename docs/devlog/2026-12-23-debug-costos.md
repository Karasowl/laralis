# Depuración de la zona de costos

Fecha: 2026-12-23. Rama que se entrega: `claude/ismael-cloud-rules-xmd0sc`, que continúa `claude/ismael-cloud-rules-bo7fsy`. Tareas relacionadas: TASK-20261223-convex-only-gaps (filas 13, 16, 32 y 37 en lo que toca a costos).

**Estado al 24 de diciembre: terminado.** Falta desplegar una función de Convex y decidir lo que está en "Decisiones para Ismael". Lo que se encontró y no se corrigió está en "Para después".

## Contexto

Laralis le dice a un consultorio dental cuánto le cuesta de verdad cada tratamiento y qué precio ponerle. Esta zona es la que hace esa cuenta: activos, costos fijos, tiempo de trabajo, insumos, servicios y gastos.

La cadena es esta. Lo que se desgasta un activo cada mes se suma a los costos fijos. Ese total se reparte entre los minutos que de verdad se trabajan y sale cuánto cuesta un minuto. Ese minuto por la duración del servicio, más los insumos de su receta, es el costo. Al costo se le suma un recargo, se le quita el descuento, y queda el precio que paga el paciente.

## Qué se hizo

Se usó la aplicación como la usaría la doctora, en teléfono, tableta y laptop, con los seis roles, en español y en inglés, en claro y en oscuro. Cada error se reprodujo antes de tocar nada. Si era una cuenta o una ruta, primero se escribió la prueba que fallaba y después el arreglo. Después se volvió a usar la pantalla. Al final se repitieron en una versión de producción los cinco usos reales y lo que solo tenía prueba automática.

Quedaron corregidos 271 errores, agrupados abajo por pantalla. Los nombres, precios y clínicas de los ejemplos son inventados.

**Hay que desplegar Convex.** `apps/dental/convex/recurringExpenses.ts` cambió. La app nueva funciona con la versión publicada y la función nueva funciona con la app publicada, así que el orden no importa. Mientras no se despliegue siguen tres fallas de los gastos recurrentes: el día 31 se corre al pasar por un mes corto, los meses creados solos pierden su vínculo con el costo fijo, y copian el número de factura del primero.

## Servicios y precios

### Editar un servicio con descuento le quitaba el descuento
- **Qué se veía:** se abría un servicio con 10% de descuento, se cambiaba solo el nombre y al guardar el descuento desaparecía. El paciente pasaba a pagar el precio completo sin que nadie lo decidiera.
- **Causa:** el formulario mandaba siempre todos los campos, y los que no conocía (descuento, motivo, precio original) llegaban vacíos. La ruta guardaba esos vacíos encima de lo que había.
- **Qué cambió:** el formulario manda el nombre y solo lo que la persona cambió. La ruta conserva todo lo que no se menciona.
- **Cómo se comprobó:** con "Resina simple" ($899.50 con 10%, el paciente paga $809.55) se guardó sin tocar nada. Antes y después coinciden precio, descuento, motivo, recargo y las tres líneas de insumos. Quedó en pruebas de la ruta y del formulario.

### Guardar antes de que cargaran los insumos borraba la receta
- **Qué se veía:** en un teléfono lento, abrir un servicio y guardar rápido dejaba el servicio sin insumos, y con eso un costo más bajo que el real.
- **Causa:** la receta se pedía aparte al abrir la ventana. Si se guardaba antes de que llegara, se mandaba una lista vacía.
- **Qué cambió:** la receta viene con la lista y solo se manda si cambió.
- **Cómo se comprobó:** prueba del formulario y edición real en la aplicación con la receta de tres insumos.

### "Gestionar Insumos" no guardaba nada
- **Qué se veía:** se cambiaban las cantidades, se tocaba Guardar, la ventana se cerraba y al abrirla otra vez todo seguía igual. Además, 0.25 de una jeringa se convertía en 0 o en 1.
- **Causa:** la ventana no llamaba a la ruta, y tanto la pantalla como la ruta recortaban los decimales. La hoja de cálculo de referencia usa cantidades con decimales.
- **Qué cambió:** guarda por la misma ruta que el formulario y acepta fracciones.
- **Cómo se comprobó:** se guardaron 0.25 de resina y 1 par de guantes. El costo variable quedó en $10.03 (0.25 x $32.50 + $1.90) y el precio del servicio no se movió.

### Escribir precio y recargo daba saltos
- **Qué se veía:** al escribir un precio, el campo cambiaba solo a mitad de la escritura, y escribir 0.25 sobre un 1 daba 10.25.
- **Causa:** cada tecla recalculaba y volvía a escribir el mismo campo, ya redondeado. Los campos no seleccionaban lo que tenían al tocarlos.
- **Qué cambió:** se conserva lo escrito tal cual. El precio calcula el recargo y el recargo calcula el precio, en los dos sentidos.
- **Cómo se comprobó:** 90 minutos dan $381.60 de costo y $496.08 de precio con 30%. Escribir 62.5 de recargo da $620.10. Escribir $950.75 da 149.1%. Las tres cuentas coinciden con las hechas a mano.

### Crear una categoría desde el formulario guardaba el servicio a medias
- **Qué se veía:** al crear una categoría nueva dentro del formulario aparecía también un servicio sin terminar en la lista.
- **Causa:** la ventana de la categoría está dentro del formulario, y su Guardar también enviaba el de afuera.
- **Qué cambió:** el envío de la categoría se queda en su ventana.
- **Cómo se comprobó:** ahora solo se guarda la categoría y el formulario sigue abierto con lo escrito.

### La lista mostraba un costo fijo por minuto distinto según la pantalla
- **Qué se veía:** el mismo servicio costaba distinto en la lista, en el formulario y en el tratamiento.
- **Causa:** cada ruta hacía su propia cuenta. Unas olvidaban la depreciación, otras los costos fijos inactivos, otras leían los días de otro campo.
- **Qué cambió:** hay una sola cuenta para todas las rutas de servicios, con las funciones de `lib/calc`.
- **Cómo se comprobó:** con 22 días de 8 horas al 80%, tres costos fijos y dos activos, el minuto sale en $4.24 en todas partes, igual que a mano.

### Borrar un servicio con historial
- **Qué se veía:** se podía borrar un servicio que ya tenía tratamientos o citas pendientes, y esos registros quedaban apuntando a algo que ya no existe.
- **Causa:** la base actual no revisa referencias, y la ruta tampoco.
- **Qué cambió:** la ruta se niega y explica por qué. Un nombre repetido también se avisa.
- **Cómo se comprobó:** pruebas de la ruta. En la aplicación, borrar uno sin uso funciona y el doble toque no borra dos veces.

### Los roles que no ven los costos no podían registrar tratamientos
- **Qué se veía:** la doctora con rol de doctor o el asistente tocaban "Agregar tratamiento" y la aplicación les pedía configurar activos y costos fijos, aunque ya estaban. No podían seguir.
- **Causa:** la revisión previa pedía los costos con la sesión de esa persona, recibía "sin permiso" y lo tomaba como "falta configurar". Una conexión lenta tenía el mismo efecto durante 30 segundos.
- **Qué cambió:** una respuesta que no se puede leer ya no cuenta como dato faltante. La ruta que guarda el tratamiento sigue decidiendo.
- **Cómo se comprobó:** con la cuenta de doctor se registró un tratamiento, y el servidor guardó el costo por minuto correcto. Seis pruebas nuevas, tres fallaban antes.

### Una lista que no cargaba parecía vacía
- **Qué se veía:** sin conexión, la pantalla decía que no hay servicios, como si se hubieran borrado.
- **Causa:** el error de carga no se mostraba.
- **Qué cambió:** se avisa que no se pudo cargar, que los datos siguen guardados, y hay un botón para intentar de nuevo.
- **Cómo se comprobó:** cortando la conexión en la aplicación, y volviendo a cargar con el botón.

### El botón Guardar quedaba fuera de la pantalla
- **Qué se veía:** con el teléfono acostado, o en uno bajito, las ventanas de captura no dejaban llegar a Guardar ni a Cancelar.
- **Causa:** la ventana compartida reparte el espacio de una forma que no deja encoger el contenido. Ese archivo es de otra zona, así que aquí se corrigió desde las ventanas de costos con la opción que la propia ventana ofrece.
- **Cómo se comprobó:** medido a 320 x 640, 360 x 640, 360 x 740, 844 x 390 y 1280 x 720. Antes los botones caían en 397 a 441 con una ventana que termina en 373. Ahora caen en 310 a 354.

### Quitar un descuento podía inventar un precio
- **Qué se veía:** un servicio con precio de $0 (una valoración gratis) al que se le ponía un descuento de $200 y luego se le quitaba quedaba en $200.
- **Causa:** un precio original de cero se tomaba como "no hay precio original" y se reconstruía sumando el descuento.
- **Qué cambió:** cero cuenta como un precio guardado, igual que cualquier otro.
- **Cómo se comprobó:** prueba que fallaba y el mismo recorrido en la aplicación. El servicio se queda en $0.

### La guía de configuración podía dar por hecho un paso que no se pudo revisar
- **Qué se veía:** si fallaba la conexión, un paso pendiente aparecía como terminado.
- **Causa:** salió de un arreglo de esta misma rama. "No se pudo leer" y "está completo" eran la misma respuesta.
- **Qué cambió:** hay tres respuestas: completo, falta y no se sabe. La guía trata "no se sabe" como pendiente. El registro de tratamientos no detiene a nadie por algo que no se pudo revisar.
- **Cómo se comprobó:** ocho pruebas, con la conexión cortada y con un rol que no ve los costos.

### Una señal que se cae decía "no tienes acceso" a la dueña
- **Qué se veía:** en el teléfono, si la señal fallaba justo al abrir la pantalla, la dueña leía que no tiene permiso para ver sus propios servicios, insumos, activos o gastos.
- **Causa:** la pantalla no distinguía entre "el servidor dijo que no" y "no hubo respuesta".
- **Qué cambió:** sin respuesta no se niega nada. El servidor sigue revisando el permiso en cada petición. Las seis pantallas usan la misma regla.
- **Cómo se comprobó:** cortando solo esa petición, la pantalla abre completa. Con un rol sin permiso, el aviso sigue saliendo.

### La recepcionista pedía datos que no puede ver
- **Qué se veía:** nada en pantalla, pero cada vez que abría Servicios la aplicación pedía los insumos, recibía un rechazo y lo volvía a intentar.
- **Qué cambió:** los insumos se piden solo cuando la persona puede ponerlos en un servicio.
- **Cómo se comprobó:** con su cuenta, de tres rechazos por visita a ninguno. A la dueña le siguen apareciendo en el formulario.

### "Intenta de nuevo", pero sin un botón para hacerlo
- **Qué se veía:** si Activos, Insumos o Costos fijos no podían cargar, la pantalla pedía intentar de nuevo y no ofrecía cómo.
- **Qué cambió:** las tres enseñan el mismo aviso que Servicios y Gastos, con el botón "Intentar de nuevo", y ya no dibujan tarjetas ni filtros sin datos.
- **Cómo se comprobó:** cortando la petición en cada pantalla, el aviso sale. Al devolver la conexión y tocar el botón, la lista carga.

### La rueda del ratón cambiaba precios sin avisar
- **Qué se veía:** en la laptop, con el cursor en un número, girar la rueda para bajar por el formulario cambiaba ese número. Dos vueltas dejaron 60 minutos en 58, un precio de $892.81 en $890.81 y una cantidad de insumo en -1.
- **Causa:** el navegador hace eso con los campos de número, y nadie lo nota porque la página también se mueve.
- **Qué cambió:** al girar la rueda, el campo suelta el cursor y el número se queda como estaba. Vale para servicio, receta, asistente rápido, descuentos, activos, insumos, costos fijos, tiempo y gastos.
- **Cómo se comprobó:** las mismas vueltas de rueda ya no cambian nada y la ventana sigue bajando. Dos pruebas.

### Dos pestañas con clínicas distintas mezclaban datos
- **Qué se veía:** quien tiene dos clínicas y las abre en dos pestañas podía guardar, o intentar borrar, en la clínica de la otra pestaña. En Costos fijos la lista salía vacía. En Servicios, la receta ofrecía los insumos de la otra clínica.
- **Causa:** el navegador comparte entre pestañas la clínica elegida, y varias peticiones no decían a cuál pertenecían. El servidor usaba la última que alguien eligió.
- **Qué cambió:** las pantallas de la zona trabajan con la clínica del encabezado y cada petición la nombra. El servidor sigue revisando que la persona tenga acceso.
- **Cómo se comprobó:** pruebas que fallaban, una por pantalla. Decir una clínica que no es la del registro contesta "no encontrado".

### Se podía guardar un servicio sin duración
- **Qué se veía:** nada en la pantalla, que sí la pide. Por la ruta entraba un servicio sin minutos, con costo de tiempo y precio en $0.
- **Causa:** la regla que lo exigía no se aplicaba a ese campo.
- **Qué cambió:** la ruta contesta con el mismo mensaje del formulario.
- **Cómo se comprobó:** prueba que fallaba con el campo vacío, nulo y ausente.

### El teclado se quedaba en la página de atrás
- **Qué se veía:** al abrir "Editar Servicio" o "Gestionar Insumos" con el teclado, el tabulador seguía recorriendo la lista que estaba detrás de la ventana. Al cerrarla había que empezar desde arriba.
- **Causa:** la ventana compartida evita a propósito mover el teclado al abrir y al cerrar. Ese archivo es de otra zona, así que se corrigió desde las ventanas de costos.
- **Qué cambió:** el teclado entra a la ventana al abrirla y regresa al botón de donde salió al cerrarla. Vale para todas las ventanas de la zona.
- **Cómo se comprobó:** en la aplicación a 360 de ancho, el primer tabulador cae en "Nombre" y al cerrar con Escape queda en el botón "Acciones" del mismo servicio. Pruebas que fallaban antes.

### Con mala señal, repetir el guardado decía que el nombre ya existe
- **Qué se veía:** el servicio se guardaba, la respuesta se perdía en el camino y la lista seguía igual. Al guardar otra vez, la aplicación contestaba que ese nombre ya existe, sin que se viera en ningún lado.
- **Causa:** después de una falla la lista no se volvía a leer.
- **Qué cambió:** si guardar o borrar falla, la lista se lee otra vez y enseña lo que de verdad quedó guardado.
- **Cómo se comprobó:** prueba que fallaba para crear, editar y borrar.

### "Vida útil promedio" decía otra cosa
- **Qué se veía:** en Activos, la tarjeta con los años promedio se llamaba "Periodo de Depreciación", que se lee como un plazo igual para todos.
- **Qué cambió:** se llama por lo que es, la vida útil promedio.
- **Cómo se comprobó:** con activos de 60 y 36 meses dice 4 años, que es el promedio.

### El aviso de Gastos hablaba de una comparación con otro nombre
- **Qué se veía:** el aviso explicaba "Planeado vs Real" y la tarjeta de al lado se llama "Variación vs. plan". Nadie podía saber que era lo mismo.
- **Qué cambió:** el aviso usa el nombre de la tarjeta y dice en palabras simples qué gastos entran.
- **Cómo se comprobó:** leyendo la pantalla a 360 de ancho, en claro y en oscuro.

### En tableta los botones tapaban el título de Servicios
- **Qué se veía:** a 768 y a 1024 de ancho el título se leía "Servic" y la descripción bajaba una palabra por renglón. A 640 el último botón se salía de la pantalla.
- **Causa:** los tres botones pedían una sola fila y no cedían espacio.
- **Qué cambió:** en tableta los botones se acomodan en dos filas y en laptop siguen en una.
- **Cómo se comprobó:** medido a 640, 768, 1024 y 1280. El título termina en 408 y los botones empiezan en 569 a 1024 de ancho.

### Una categoría con nombre nuevo seguía saliendo con el viejo
- **Qué se veía:** se renombraba una categoría desde Servicios y la lista de atrás seguía con el nombre anterior hasta recargar. Al eliminarla pasaba lo mismo.
- **Causa:** los servicios ya estaban guardados con el nombre nuevo, y la lista no se volvía a leer.
- **Qué cambió:** al renombrar o eliminar una categoría la lista se lee otra vez.
- **Cómo se comprobó:** en la aplicación, al eliminar una categoría de prueba su servicio pasó a "Otros" en la lista sin recargar.

### En modo oscuro no se veía el borde de los campos
- **Qué se veía:** en las ventanas, el precio, las cantidades y la descripción no se distinguían del fondo. Parecían texto suelto.
- **Causa:** el color del borde en modo oscuro es casi igual al de la ventana. Ese color vive en un archivo de otra zona.
- **Qué cambió:** dentro de las ventanas de costos los campos usan el mismo borde que las demás líneas.
- **Cómo se comprobó:** medido campo por campo en "Editar Servicio" y en el asistente rápido.

### Un guardado lento cerraba el formulario siguiente
- **Qué se veía:** con mala señal se guardaba un servicio, se cerraba la ventana sin esperar y se abría otro. Al llegar la respuesta del primero se cerraba el segundo y se perdía lo escrito.
- **Causa:** al terminar de guardar se cerraba la ventana que estuviera abierta, fuera cual fuera.
- **Qué cambió:** cada guardado cierra solo su propia ventana (`da8e937`).
- **Cómo se comprobó:** en la aplicación, con una respuesta retrasada seis segundos. Antes el segundo formulario desaparecía. Ahora sigue abierto con "Corona a medio escribir".

### La sesión vencida se avisaba en inglés
- **Qué se veía:** al guardar con la sesión vencida, el aviso decía "Unauthorized". Pasaba en servicios, insumos y categorías.
- **Causa:** el texto venía escrito en inglés desde la función que revisa la clínica.
- **Qué cambió:** las rutas contestan en el idioma de la persona que su sesión terminó (`eaa92c2`).
- **Cómo se comprobó:** tres pruebas que fallaban antes, una por cada grupo de rutas.

### Un precio máximo de 19.99 dejaba fuera lo que cuesta $19.99
- **Qué se veía:** en Insumos, el filtro de precio con máximo 19.99 escondía el insumo de $19.99.
- **Causa:** el filtro convertía pesos a centavos y 19.99 por 100 da 1998.9999, que es menos que 1999.
- **Qué cambió:** el filtro compara en pesos, igual que en Servicios (`df1888a`).
- **Cómo se comprobó:** en la aplicación, con un insumo de prueba de $19.99, que ahora aparece. Quedó una prueba.


### Una falla del servidor se avisaba en inglés
- **Qué se veía:** si la base de datos fallaba al guardar un servicio o una categoría, el aviso decía "Internal server error".
- **Causa:** el texto estaba escrito en inglés en ocho rutas.
- **Qué cambió:** el aviso dice "No se pudo completar. Espera un momento y vuelve a intentarlo", en el idioma de la persona. El motivo técnico se queda en el registro del servidor (`e5a09c2`).
- **Cómo se comprobó:** dos pruebas que fallaban antes, con la base de datos caída.

### El aviso de falta de permiso salía en inglés y con claves internas
- **Qué se veía:** quien no podía cambiar algo leía "You do not have permission: services.edit". Pasaba en servicios, insumos y categorías.
- **Causa:** el texto viene escrito en inglés desde la función que revisa los permisos, que es de otra zona.
- **Qué cambió:** las rutas contestan "No tienes permiso para acceder a esta función", en el idioma de la persona (`27b8cf1`).
- **Cómo se comprobó:** tres pruebas que fallaban antes, una por cada grupo de rutas.

### Un paciente no podía reservar un servicio creado en la aplicación
- **Qué se veía:** la doctora creaba un servicio y lo ofrecía en su página de reservas. El paciente lo elegía, escribía sus datos, y al enviar leía "This service is not available for booking". La clínica nunca se enteraba de que alguien quiso una cita.
- **Causa:** la base anterior marcaba sola como activo a cada servicio nuevo. Convex no pone valores por defecto y la ruta no lo hacía. La página de reservas rechaza lo que no trae la marca.
- **Qué cambió:** cada servicio nuevo se guarda como activo (`d79a134`). Los que ya se guardaron sin la marca los acepta la página de reservas desde la rama de pacientes (`4aa3ea5a`), así que se arreglan solos al juntar las dos.
- **Cómo se comprobó:** lo encontró la revisión de los commits que tocan datos. Con la ruta real, sin la marca la reserva contesta 400 y con la marca contesta 201. Quedó una prueba.


### Servicios no contaba los equipos viejos comprados desde un gasto
- **Qué se veía:** con un equipo de $240,000 a 5 años registrado hace tiempo desde un gasto, la pantalla de Tiempo decía $4.72 por minuto y la de Servicios seguía en $4.24. El costo de cada servicio salía más bajo de lo real.
- **Causa:** esos equipos se guardaron con otros nombres de campo. Activos y Tiempo ya los leían, y la cuenta de servicios tenía su propia lectura.
- **Qué cambió:** la cuenta de servicios usa la misma lectura de activos que las otras pantallas (`0ead188`). Ningún precio guardado se mueve.
- **Cómo se comprobó:** prueba que fallaba antes, con la cuenta hecha a mano: $39,850.50 entre 8,448 minutos son $4.72.

### El precio que sugería un servicio con pérdidas lo dejaba peor
- **Qué se veía:** una limpieza que cuesta $199.60, con precio de $650.00 y un descuento fijo de $500.00, se cobra en $150.00. El desglose avisaba de la pérdida y decía "Precio sugerido para 60% de recargo: $319.36". La doctora escribía $319.36, el descuento se volvía a quitar, y el paciente pagaba $0.00.
- **Causa:** la sugerencia era lo que debe pagar el paciente, sin contar el descuento, y en el formulario se escribe el precio antes del descuento.
- **Qué cambió:** con descuento, la sugerencia ya es el precio que se escribe en el formulario y lo dice: "Precio antes del descuento para que te quede 60% de recargo: $819.36" (`af2c692`). Con un descuento de 100% no sugiere nada, porque ningún precio alcanza.
- **Cómo se comprobó:** prueba que fallaba, con descuento en pesos, en porcentaje y de 100%.

### Un recargo casi nulo decía "-0%"
- **Qué se veía:** un servicio que cuesta $254.40 y se vende en $254.00 decía "-0% recargo".
- **Causa:** se redondeaba sin quitar el signo.
- **Qué cambió:** dice "0%" (`6234ecb`). La utilidad, -$0.40, se sigue viendo en rojo.
- **Cómo se comprobó:** prueba que fallaba.

### Mientras cargaba el costo por minuto, el servicio parecía costar cero
- **Qué se veía:** con señal lenta, al crear un servicio de 30 minutos el "Costo base" decía $0.00 y el recargo salía de ese cero. Unos segundos después saltaba a $127.20. Quien guardaba antes se quedaba con un recargo falso.
- **Causa:** la falta de costo por minuto se tomaba como un costo de cero.
- **Qué cambió:** mientras no se sabe, el costo se enseña como un guion con su explicación, y el recargo no se inventa (`e7b1d3d`).
- **Cómo se comprobó:** pruebas nuevas de la cuenta y de la ventana, que fallaban antes.

### Un servicio o un insumo que sí se guardó no se podía volver a guardar
- **Qué se veía:** en el asistente rápido, al agregar un insumo se perdía la señal justo al contestar. Salía "No hay conexión". Al tocar otra vez salía "Ya existe un insumo con ese nombre", y el buscador no lo encontraba. No había salida. En la ventana de servicio pasaba lo mismo con el nombre del servicio.
- **Causa:** cada intento se mandaba como un registro nuevo, y el servidor no reconocía que era el mismo.
- **Qué cambió:** los intentos repetidos llevan el mismo identificador, y el servidor contesta con lo que ya había guardado. Si la receta había quedado a medias, se completa sin sumarla dos veces. En el asistente, un insumo que ya existe se toma de la lista (`b7b222d`).
- **Cómo se comprobó:** siete pruebas que fallaban antes y pasan ahora. Cubren el servicio, el asistente y el insumo rápido.

### "Recargo configurado 999.99%" en servicios donde nadie lo escribió
- **Qué se veía:** una valoración de 10 minutos con costo de $42.40 y precio de $500.00 decía "Recargo real 1079.2%" y debajo "Recargo configurado 999.99%".
- **Causa:** la aplicación guarda como máximo 999.99, y ese tope se enseñaba como si la persona lo hubiera elegido.
- **Qué cambió:** el tope ya no se enseña, ni el precio sugerido que salía de él (`c19ff9f`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### Al renombrar o eliminar una categoría con su filtro puesto, la lista quedaba vacía
- **Qué se veía:** en Servicios o en Insumos se filtraba por una categoría propia, se le cambiaba el nombre, y la lista decía "No se encontraron resultados". Parecía que todo se había borrado.
- **Causa:** el filtro guardaba el nombre viejo, que ya nadie tenía.
- **Qué cambió:** una categoría que ya no está en la lista deja de filtrar (`1b06062`).
- **Cómo se comprobó:** pruebas nuevas de la regla, con los demás filtros intactos.

### Textos de color que casi no se leían
- **Qué se veía:** avisos rojos, azules, verdes y naranjas de Gastos, Servicios, Tiempo y Activos con poco contraste. Los peores: el total "Costo base" en modo oscuro con 2.77 y el ejemplo de depreciación con 2.88. El mínimo para leer bien es 4.5.
- **Causa:** usaban los colores generales de la aplicación, que están pensados para íconos y fondos.
- **Qué cambió:** los textos usan un tono más oscuro en claro y más claro en oscuro (`baa5448`, `c19ff9f`).
- **Cómo se comprobó:** contraste medido sobre la pantalla antes y calculado después: de 5.68 a 7.41.

### Si las categorías no se podían leer, parecía que no había ninguna
- **Qué se veía:** con un fallo de la conexión, Gestionar categorías se abría vacía y sin aviso, como si el consultorio las hubiera perdido. El selector de la ventana de servicio también salía sin opciones.
- **Causa:** el fallo de esa lectura no llegaba a la pantalla.
- **Qué cambió:** dice "No se pudieron cargar las categorías" con un botón para intentar de nuevo, en Servicios, Insumos y Gastos (`fb871392`, `37b66d9d`).
- **Cómo se comprobó:** pruebas de la ventana y de la pantalla con la lectura fallando y volviendo, que fallaban antes.

### Al renombrar una categoría en el teléfono no se veían los botones para guardar
- **Qué se veía:** en Gestionar categorías, a 360 y a 390 de ancho, el lápiz abría el campo del nombre, y Actualizar y Cancelar quedaban escondidos debajo del pie de la ventana. No había forma de saber que estaban ahí.
- **Causa:** en el teléfono los botones van en el renglón de abajo, y la ventana solo se desliza hasta el campo que recibe el teclado.
- **Qué cambió:** el campo se lleva consigo el renglón de los botones, así que la ventana se desliza hasta enseñar los dos (`2dfc17e1`).
- **Cómo se comprobó:** en la aplicación, tocando el lápiz a 360×640, 360×740 y 390×844, y a 360×420, que es lo que queda libre con el teclado abierto. En las cuatro medidas se ven enteros Actualizar y Cancelar.

### Con la aplicación en inglés se podía crear una categoría que ya estaba en la lista
- **Qué se veía:** la lista enseñaba "Surgery", que viene con Laralis, y la persona podía crear otra "Surgery". Quedaban dos iguales.
- **Causa:** el servidor compara con el nombre guardado, que está en español, y la lista enseña la traducción.
- **Qué cambió:** la ventana compara también con lo que la persona está leyendo, sin fijarse en acentos ni mayúsculas, y dice cuál ya existe (`69ed558d`).
- **Cómo se comprobó:** pruebas de crear y de renombrar, que fallaban antes.

### El aviso de que falta el costo por minuto seguía ahí después de agregar los costos
- **Qué se veía:** en un consultorio sin servicios todavía, la ventana de servicio nuevo avisa que el costo fijo por minuto está en cero. La persona agregaba sus costos en otra pestaña, volvía, y el aviso seguía hasta recargar la página.
- **Causa:** sin servicios en la lista, ese costo se leía una sola vez al abrir la pantalla.
- **Qué cambió:** se vuelve a leer al regresar a la pestaña. El precio o el recargo que la persona escribió se quedan como estaban (`f824f083`).
- **Cómo se comprobó:** prueba nueva con los costos agregados mientras la pestaña esperaba, que fallaba antes.

### Dos guardados del mismo servicio a la vez duplicaban su receta
- **Qué se veía:** se creaba "Corona" con 2 guantes y 1 anestesia, la señal se cortaba y la persona tocaba Guardar otra vez en seguida. Quedaba un servicio con cuatro renglones de receta y el costo de insumos al doble, $53.60 en lugar de $26.80.
- **Causa:** los dos guardados leían la receta todavía vacía y cada uno agregaba sus renglones con un identificador al azar.
- **Qué cambió:** el identificador de cada renglón sale del servicio y del insumo, así que los dos escriben los mismos (`b36c1f00`).
- **Cómo se comprobó:** lo encontró el revisor de datos. Prueba nueva que fallaba, con los dos guardados juntos.

### Sin la lista de categorías, Servicios enseñaba claves internas
- **Qué se veía:** si las categorías no se podían leer, la tabla decía "cirugia" u "otros" en lugar de "Cirugía" y "Otros".
- **Causa:** el nombre se buscaba solo en la lista que no llegó.
- **Qué cambió:** las que vienen con Laralis se nombran con sus propios textos (`ef3d4d64`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### El aviso de quitar un solo descuento hablaba en plural
- **Qué se veía:** con un solo servicio con descuento, la ventana decía "Se quitará el descuento de 1 servicio" y debajo "Volverán a su precio normal".
- **Causa:** la segunda frase no recibía la cantidad.
- **Qué cambió:** las dos frases usan la misma cantidad, en español y en inglés (`f7b76f07`).
- **Cómo se comprobó:** prueba con los textos reales en los dos idiomas, con uno y con dos descuentos. Fallaba con uno. En la aplicación, con uno se lee "Se quitará el descuento de 1 servicio" y "Volverá a su precio normal", y con dos, "Volverán". Al quitar los dos, uno pasó de $450.00 a $500.00, el otro de $700.00 a $800.00, y el que no tenía descuento se quedó igual.

### La dirección antigua de Tarifas atrapaba a la persona y hablaba en palabras técnicas
- **Qué se veía:** quien tenía guardada la dirección de Tarifas leía "Módulo de Tarifas Deprecado", y a los 5 segundos llegaba a Servicios. Al tocar atrás volvía a Tarifas, y otra vez a Servicios, sin poder salir de ahí.
- **Causa:** la página se quedaba en el historial del navegador.
- **Qué cambió:** ya no se queda, y dice "Las tarifas ahora están en Servicios. El precio y el descuento se ponen en cada servicio" (`79456fdc`).
- **Cómo se comprobó:** pruebas con los textos reales en los dos idiomas, que fallaban antes. En la aplicación, a 360, 844 y 1280 de ancho y en los dos idiomas, se entró a Tarifas desde Insumos. Lleva a Servicios a los 5 segundos o con el botón, y atrás regresa a Insumos y ahí se queda.

### La lista enseñaba un precio tachado, un recargo y un costo por minuto que no eran los reales
- **Qué se veía:** Extracción vale $1,200.00 y con $150 de descuento se cobra en $1,050.00, pero la lista tachaba $490.62. Resina vale $899.50 y con 10% se cobra en $809.55, pero tachaba $606.06. Un servicio con recargo cero o sin recargo aparecía con 30%. Un doctor veía "120 minutos x $0.00/min" junto a un costo fijo de $625.20. En el teléfono, el desglose abierto se cerraba solo un segundo después de volver a la app.
- **Causa:** La lista inventaba el precio anterior con el costo y el recargo, y si el recargo era cero usaba 30. El costo por minuto salía de la configuración de la clínica, que no todos los roles pueden leer. La tarjeta del teléfono se creaba de nuevo cada vez que la lista se actualizaba.
- **Qué cambió:** La lista lee el precio guardado antes del descuento, calcula el recargo real con el precio y el costo de hoy, y saca el costo por minuto del costo fijo del propio servicio. Las cuentas están en service-row.ts con pruebas. ServicesTable.tsx pasó de 759 a 265 líneas porque la tarjeta y los desgloses ahora son archivos propios. (`5bd412d`)
- **Cómo se comprobó:** Contra cuentas hechas a mano, a 1280 y 360 de ancho. Extracción: $1,200.00 tachado, $1,050.00, costo $288.60, recargo 263.8% y utilidad $761.40. Resina: $899.50 tachado, $809.55, costo $336.70 y utilidad $472.85. El doctor ve "120 minutos x $5.21/min", que da $625.20.

### El menú de cada servicio ofrecía acciones que el rol no puede hacer
- **Qué se veía:** Un doctor, que solo puede ver servicios, tenía en cada renglón Gestionar Insumos, Aplicar Descuento, Editar y Eliminar.
- **Causa:** La lista no tomaba en cuenta los permisos del rol.
- **Qué cambió:** El menú solo lleva lo que el rol puede hacer. Si no puede hacer nada, el menú y su columna desaparecen. (`95ab462`)
- **Cómo se comprobó:** Como doctor en la clínica QA Dental Centro, solo mirando, a 1280 y 360: cero menús. Como dueña siguen las cuatro acciones y cada una abre su propio servicio. Hay pruebas para cada permiso.

### En una tableta el menú de cada servicio quedaba fuera de la vista
- **Qué se veía:** A 1024 de ancho la tabla medía 1019 dentro de un espacio de 718 y el menú quedaba escondido a la derecha. A 1280 el título de la columna Acciones salía cortado.
- **Causa:** Siete columnas siempre visibles en el espacio que deja el menú lateral.
- **Qué cambió:** Categoría, costo y descuento solo son columnas cuando caben. El costo y el descuento siguen dentro del desglose del precio. La columna del menú queda fija a la derecha, igual que en gastos e insumos. (`303f089`)
- **Cómo se comprobó:** A 1280, 1024 y 768, claro y oscuro, español e inglés: la tabla mide lo mismo que su espacio y el menú de 44 x 44 se ve. Con un precio de $1,234,567.89 nada se encima.

### Buscar sin acentos no encontraba nada y el filtro repetía categorías
- **Qué se veía:** "extraccion" y "radiografia" no encontraban nada en el teléfono, y el mensaje decía que no había servicios y pedía agregar el primero. El filtro ofrecía "otros" y "Otros", y el primero solo mostraba 2 de 7 servicios. Con precio máximo 19.99 desaparecía un servicio de $19.99. Los nombres con acento se iban al final al ordenar.
- **Causa:** La búsqueda comparaba letra por letra, los filtros usaban el texto guardado en vez del nombre de la categoría, y 19.99 por 100 da 1998.9999 en la computadora.
- **Qué cambió:** Una sola búsqueda sin acentos ni mayúsculas para teléfono y laptop, cada categoría una sola vez, precios comparados en pesos, orden sin acentos y un mensaje propio cuando la búsqueda no encuentra nada. (`cc1aa45`)
- **Cómo se comprobó:** "Otros" muestra 7 de 7. De 809.55 a 1050 salen Extracción y Resina. De 45 a 50 minutos salen Extracción y Limpieza. Al girar el teléfono la búsqueda se limpia y no esconde servicios. También con 64 servicios y un procesador 4 veces más lento.

### En el teléfono los nombres salían cortados y los botones eran muy chicos
- **Qué se veía:** Un nombre largo se cortaba en una línea. El botón del menú medía 32 x 32 y el de cada desglose 28 de alto.
- **Causa:** La tarjeta recortaba el texto a una línea y usaba los tamaños de laptop.
- **Qué cambió:** Los nombres se ven completos, los montos muy grandes pasan a otro renglón y los botones miden al menos 44. (`bd0b6fc`)
- **Cómo se comprobó:** A 360 y 320, claro y oscuro: ningún control de la tarjeta mide menos de 44, nada se sale de la pantalla y $1,234,567.89 no se encima con el costo.

### En modo oscuro casi no se leía que un servicio pierde dinero
- **Qué se veía:** El texto rojo de las pérdidas tenía un contraste de 2.74 y 2.83. Para leer bien se recomienda al menos 4.5.
- **Causa:** El rojo estaba pensado para fondo claro.
- **Qué cambió:** Un rojo más claro solo en modo oscuro. (`0377b46`)
- **Cómo se comprobó:** Medido otra vez en la tarjeta, la tabla y el desglose: todos los textos de pérdida quedan entre 4.97 y 10.52.

### En modo claro el aviso de pérdida también costaba leerse
- **Qué se veía:** "Este servicio tiene pérdidas" y "Utilidad: -$98.40" tenían un contraste de 3.3, con letra de 12.
- **Causa:** Ese aviso usaba un rojo más claro que el verde y el ámbar de la misma franja.
- **Qué cambió:** Un rojo más oscuro, del mismo tono que sus vecinos. (`6ae9e49`)
- **Cómo se comprobó:** Medido a 360: el aviso y la utilidad quedaron en 5.68 y el precio en 4.83. El modo oscuro quedó igual.

### Las ventanas de descuento enseñaban un precio y guardaban otro, y sus errores no se entendían
- **Qué se veía:** Resina con 10% enseñaba $810.00 y se guardaba $809.55. Para todos con 15% enseñaba $2,330.00 cuando la suma real es $2,337.08. Un monto vacío decía "Expected number, received nan", 150% y menos 5 daban mensajes en inglés, menos 5 subía el precio en la vista previa y no se podía escribir 12.5% ni $155. En pantallas bajas los botones quedaban cortados.
- **Causa:** Solo la vista previa redondeaba a $10. El campo aceptaba nada más ciertos saltos, sus errores no pasaban por los textos de la app y cada ventana tenía su propia copia del formulario.
- **Qué cambió:** Las dos ventanas comparten un formulario (DiscountDialog.tsx) y usan la misma cuenta que se usa al guardar. Cada error sale junto a su campo en el idioma de la persona. Al abrir, la ventana empieza con lo guardado. Los botones siempre se ven. (`b1e3647`)
- **Cómo se comprobó:** 650.00 menos 155.50 da 494.50 y se guardaron 49450 centavos, con una sola petición en doble clic. 12.5% para 64 servicios enseñó $1,085,041.90, igual que la suma guardada. Si una petición falla, la ventana sigue abierta con todo lo escrito y dice qué servicio faltó. Botones visibles a 360x740, 320x568 y 844x390.

### Un descuento para todos borraba los descuentos especiales sin avisar
- **Qué se veía:** Elegir Sin descuento y tocar Aplicar quitaba todos los descuentos sin decirlo. Un descuento que dejaba servicios en $0.00 o por debajo de su costo se guardaba sin ningún aviso.
- **Causa:** La ventana solo enseñaba la suma total.
- **Qué cambió:** La ventana dice cuántos descuentos reemplaza o quita, cuántos servicios quedan gratis y cuántos por debajo de su costo. El botón dice Quitar Descuento cuando eso va a hacer. Si nadie tiene descuento, pide elegir el tipo. (`ea3a83d`)
- **Cómo se comprobó:** A 1280 y 360 con 3, 7 y 64 servicios. Con 15% a los 3 de prueba: de $2,749.50 a $2,337.08, son $412.42 menos, igual que a mano, y avisa que 2 ya tienen descuento.

### Toda categoría nueva se guardaba con el nombre "[object Object]"
- **Qué se veía:** Al escribir Implantología y guardar, la lista de categorías enseñaba "[object Object]".
- **Causa:** El campo entrega el evento completo y el código lo convertía a texto en vez de leer lo escrito.
- **Qué cambió:** Se guarda lo que la persona escribió, sin espacios de sobra. (`5439d85`)
- **Cómo se comprobó:** Creada con acentos desde servicios y desde insumos, a 1280 y 360. Repetir un nombre dice "Ya existe la categoría Otros". Los datos ya guardados no se tocaron.

### Eliminar una categoría no preguntaba y Enter no guardaba el nombre nuevo
- **Qué se veía:** Un toque en eliminar la borraba de inmediato. Enter al cambiar el nombre no lo guardaba y mandaba el formulario de categoría nueva. Un nombre vacío no decía nada. Los avisos decían "Categoría actualizado" y "(system)".
- **Causa:** No había paso de confirmación y el campo del nombre estaba dentro del formulario que crea categorías.
- **Qué cambió:** Antes de eliminar pregunta y dice que lo que esté ahí pasará a Otros. Enter guarda el nombre. Si algo falla, lo dice junto a la categoría y conserva lo escrito. Los commits c0db805 (tipos) y b8d1214 (pruebas) completan este arreglo. (`a52d143`)
- **Cómo se comprobó:** A 1280, 360, 844x390 y 320, claro y oscuro, español e inglés. Sin conexión conserva el texto y avisa. Desde el formulario de insumos también funciona y el insumo a medio escribir sigue ahí.

### En modo oscuro no se veía el borde de los campos
- **Qué se veía:** El buscador del teléfono y los campos del descuento parecían texto suelto sobre el fondo.
- **Causa:** El color de borde de los campos en modo oscuro es casi igual al fondo.
- **Qué cambió:** Mis campos usan el color de borde normal, que sí se ve. (`9f4e489`)
- **Cómo se comprobó:** Lista, descuentos, categorías y selector de insumos en oscuro a 1280 y 360.

### Seleccionar todos con una búsqueda borraba los insumos ya marcados
- **Qué se veía:** Marcar un insumo, buscar otros y tocar Seleccionar Todos perdía el primero. Buscar "lidocaina" no encontraba Anestesia lidocaína. Decía "1 seleccionados", "Agregar 1 insumos" y el botón de cerrar decía Close.
- **Causa:** Seleccionar todos reemplazaba la selección por los que se veían en ese momento, y la búsqueda comparaba letra por letra.
- **Qué cambió:** Seleccionar todos suma los que se ven y respeta los demás. La búsqueda ignora acentos y mayúsculas. Los textos distinguen uno de varios. (`1bc46f6`)
- **Cómo se comprobó:** Con 62 insumos: marcar uno, buscar "nanohibrida a5", seleccionar todos y quedan 12 marcados con el primero incluido. La receta quedó con 14 renglones. A 1280 y 360, desde editar y desde la receta.

### Con el teléfono girado el selector de insumos casi no enseñaba la lista
- **Qué se veía:** A 844x390 la lista medía 18 de alto. Los nombres parecidos salían cortados y no se distinguían entre sí.
- **Causa:** El título, el buscador y los botones ocupaban todo el alto, y cada nombre se recortaba a una línea.
- **Qué cambió:** En pantallas bajas se recorre toda la ventana, con los botones siempre a la vista. Los nombres se ven completos. Al abrir en un teléfono el teclado ya no tapa la lista. (`ecea533`)
- **Cómo se comprobó:** A 844x390, 360 y 1280, claro y oscuro. También solo con teclado: marcar, agregar y cerrar con Escape.

### Con internet lento no se veía que la lista estaba cargando
- **Qué se veía:** El círculo que gira era invisible: su borde medía 0.
- **Causa:** Usaba un grosor de borde que no existe en los estilos de la app.
- **Qué cambió:** Borde de 3 y el texto Cargando para lectores de pantalla. (`662c4c4`)
- **Cómo se comprobó:** Con la respuesta detenida a 360, el círculo se ve y después aparecen los servicios.

### El desglose de costo y utilidad se salía de la pantalla en teléfonos bajos
- **Qué se veía:** A 844x390 el desglose llegaba hasta 551 en una pantalla de 390, y otro empezaba 44 arriba del borde. A 320x568 también quedaba cortado.
- **Causa:** El cuadro no tenía un alto máximo.
- **Qué cambió:** El cuadro ocupa el lugar que hay y se recorre por dentro. (`5714308`)
- **Cómo se comprobó:** A 844x390, 320x568 y 360x740: siempre completo dentro de la pantalla.

### Con el teclado no se podía entrar a las ventanas de descuento y categorías
- **Qué se veía:** Al abrirlas, la tecla Tab seguía en la página de atrás: Desglose de Costo, Agregar Servicio y los filtros, que ni se ven.
- **Causa:** La ventana compartida deja el foco donde estaba, y el menú que la abre lo vuelve a pedir al cerrarse.
- **Qué cambió:** Las tres ventanas toman el foco al abrir y lo devuelven al botón que las abrió (FocusedContent.tsx). (`a6fc4c8`)
- **Cómo se comprobó:** Abrir, Tab al primer campo, guardar con Enter y cerrar con Escape a 1280. En el teléfono no abre el teclado, no mueve la página ni deja marcas. En oscuro no dibuja borde.

### La rueda del ratón cambiaba el monto del descuento sin que nadie lo notara
- **Qué se veía:** Con 12.5 escrito, girar la rueda con el puntero encima lo dejaba en 11.5. Con 100 quedaba en 97.
- **Causa:** El navegador cambia el número del campo activo cuando gira la rueda.
- **Qué cambió:** Al girar la rueda el campo deja de estar activo y la ventana se recorre. Usa la ayuda que ya tenían los otros formularios. (`5e4ad93`)
- **Cómo se comprobó:** 12.5 y 100 se quedan igual en las dos ventanas y la ventana sí se recorre.

### El nombre del filtro de duración salía cortado
- **Qué se veía:** Decía "Duración (minut..." en teléfono y laptop, y también en inglés.
- **Causa:** El texto no cabía en el botón del filtro.
- **Qué cambió:** Ahora dice "Duración (min)" y "Duration (min)". (`0947a27`)
- **Cómo se comprobó:** Los cuatro filtros se leen completos a 360 en español y a 1280 en inglés.

### Un texto sin espacios ya no esconde el precio de todos los servicios
- **Qué se veía:** En Servicios, de 768 de ancho en adelante, bastaba un servicio con un nombre, una descripción o una categoría muy larga sin espacios para que la tabla se ensanchara en todos los renglones. La duración, el costo, el precio y el descuento quedaban debajo de la columna fija de Acciones, sin aviso.
- **Causa:** Esos tres textos no se podían partir, así que la palabra más larga decidía el ancho de la tabla.
- **Qué cambió:** En ServicesTable.tsx el nombre, la descripción y la categoría parten la palabra dentro de su columna. La categoría conserva un ancho mínimo de 9rem. La columna del precio usa el mismo margen lateral que sus vecinas (12 px en lugar de 20), porque sin eso, en español a 1280 y con barra de desplazamiento, faltaban de 10 a 13 px. La etiqueta de la categoría usa esquinas de 16 px, porque en varios renglones parecía un óvalo que cortaba el texto. En un solo renglón se ve igual que antes. (`2f4a5e1d`)
- **Cómo se comprobó:** Medido en la página, con las clases puestas sobre la tabla y una respuesta inventada dentro del navegador con una palabra de 90 letras en nombre, descripción y categoría. Antes la tabla medía 2011 de 974 a 1280 en español y 1978 de 974 en inglés. Con el cambio mide lo mismo que su caja a 768, 820, 1024, 1100, 1180, 1279, 1280, 1366, 1440, 1536 y 1920, en los dos idiomas, con y sin una barra de 15 px, y ningún renglón queda tapado. También generé la hoja de estilos de estos archivos y las clases existen. Las pruebas de la lista pasan.

### La categoría larga ya no se sale de la tarjeta en el teléfono
- **Qué se veía:** En Servicios, en el teléfono, la etiqueta de una categoría larga sin espacios seguía más allá del borde de la tarjeta y no se leía el final.
- **Causa:** La etiqueta no tenía ancho máximo ni permitía partir la palabra. Además el icono se encogía para hacerle lugar.
- **Qué cambió:** En ServiceMobileCard.tsx la etiqueta llega como máximo al ancho de la tarjeta, parte la palabra en varios renglones y el icono conserva su tamaño. (`2f4a5e1d`)
- **Cómo se comprobó:** Medido en la página con las clases puestas. Antes la etiqueta iba de 41 a 498 en los cuatro anchos. Con el cambio termina en 279, 319, 349 y 389 a 320, 360, 390 y 430, siempre dentro de la tarjeta, que termina en 295, 335, 365 y 405.

### El nombre largo de un servicio se lee completo en Aplicar Descuento
- **Qué se veía:** Al abrir Aplicar Descuento desde el menú de un servicio con un nombre largo sin espacios, el nombre debajo del título seguía de largo y se cortaba en el borde de la ventana.
- **Causa:** Nada en la ventana permitía partir una palabra larga.
- **Qué cambió:** En DiscountDialog.tsx una sola clase en la ventana permite partirla en el título, la descripción y los textos. Es la parte de este error que me toca. La receta es de quien lleva las ventanas. (`2f4a5e1d`)
- **Cómo se comprobó:** Medido en la página a 320, 360, 430, 844x390 y 1280. Antes el nombre iba de 24 a 698 en una ventana de 360, y de 409 a 1083 en una que termina en 896. Con la clase queda dentro en los cinco tamaños. Con un nombre normal ningún elemento de la ventana se mueve ni un pixel. Las 17 pruebas de los descuentos pasan.

### Quitar el descuento guarda solo los servicios que tienen descuento
- **Qué se veía:** Con 25 servicios y 4 con descuento, la ventana decía que se quitaría el descuento de 4, pero se mandaban 25 guardados y el aviso decía Descuento actualizado en 25 servicios. Si fallaba, el aviso nombraba servicios que nunca tuvieron descuento.
- **Causa:** El recorrido y los avisos usaban todos los servicios, y la ventana contaba solo los que tienen descuento.
- **Qué cambió:** En hooks/use-services.ts, al quitar el descuento se trabaja solo con los que lo tienen, con la misma regla hasDiscount que usa la ventana para su número. Al aplicar un porcentaje o un monto se sigue guardando en todos. (`eb8b296a`)
- **Cómo se comprobó:** Tres pruebas nuevas en hooks/use-services.test.ts. Con el código anterior fallaron dos, porque se mandaban 5 guardados en lugar de 2 y el aviso de falla nombraba a otros servicios. Con el cambio pasan las 4 del archivo.

### El teclado se queda en su lugar al cambiar el nombre de una categoría, cancelar o eliminar
- **Qué se veía:** En Gestionar Categorías, al escribir un nombre repetido y tocar Enter, el campo soltaba el cursor y lo que se escribía después no llegaba. Al guardar, cancelar o eliminar también se perdía el lugar. Si la ventana estaba abierta desde Agregar Insumo, el teclado quedaba en la ventana de atrás.
- **Causa:** Mientras guardaba, el campo y los botones se desactivaban, y un control desactivado suelta el teclado. Al terminar, el botón que lo tenía desaparecía.
- **Qué cambió:** En CategoryItem.tsx el campo queda de solo lectura mientras guarda y los botones se ven apagados y no responden, pero conservan el teclado. Al terminar o cancelar, el teclado vuelve al botón Editar o Eliminar de esa categoría. Después de eliminar pasa a la categoría de al lado, y si no hay otra propia junto a ella se queda en la ventana. (`c3de6157`)
- **Cómo se comprobó:** Seis pruebas nuevas en CategoryModal.test.tsx, tres de ellas con otra ventana abierta detrás. Con el código anterior fallan las seis, y en las de eliminar el teclado aparece en la ventana de atrás, igual que lo vio la persona. Con el cambio pasan las 17 del archivo.

### Al limpiar la búsqueda en el teléfono, el teclado se queda en el buscador
- **Qué se veía:** En Servicios, en el teléfono, al tocar Limpiar el foco se iba al cuerpo de la página y había que volver a tocar el buscador.
- **Causa:** El botón Limpiar desaparece junto con el texto, y era el que tenía el foco.
- **Qué cambió:** En ServicesTable.tsx, después de limpiar, el foco pasa al buscador. (`8c45c510`)
- **Cómo se comprobó:** Prueba nueva en ServicesTable.test.tsx. Antes el foco quedaba en el cuerpo de la página y la prueba falló. Con el cambio queda en el buscador y vuelven a verse todos los servicios.

### Se lee "1 servicio" y "1 minuto"
- **Qué se veía:** Con un solo servicio en la lista se leía "1 servicios", y un servicio de un minuto decía "1 minutos". En inglés, "1 services" y "1 minutes".
- **Causa:** El número se juntaba con una palabra fija en plural.
- **Qué cambió:** Dos textos nuevos con singular y plural en español y en inglés, services.countLabel y services.minutesCount. Se usan en la tabla, en la tarjeta del teléfono y en el desglose del costo. (`192e1ede`)
- **Cómo se comprobó:** Archivo nuevo ServicesTable.texts.test.tsx con los textos reales de los dos idiomas. Las seis pruebas fallaron antes del cambio y pasan después, en teléfono y en escritorio, con uno y con varios.

### El lector de pantalla anuncia el precio como precio
- **Qué se veía:** El botón del precio de cada servicio se anunciaba como "Desglose de Ganancia: $809.55", y esa cantidad es el precio, no la ganancia.
- **Causa:** El nombre del botón se armaba con el título del desglose, que habla de la ganancia, y con el monto del precio.
- **Qué cambió:** BreakdownPopover.tsx acepta un nombre para el monto y ServicePricePopover.tsx le da "Precio", con el texto services.price_label que ya existía. El título del desglose no cambia, y el costo sigue diciendo "Desglose de Costo". (`3a0d6138`)
- **Cómo se comprobó:** Prueba nueva en ServicesTable.test.tsx para teléfono y escritorio. Falló en las dos antes del cambio y pasa después.

### En inglés, las categorías que vienen con Laralis se leen en inglés
- **Qué se veía:** Con la aplicación en inglés, la lista, el filtro y Manage Categories enseñaban "Otros", "Preventivo" y "Cirugía".
- **Causa:** Se enseñaba el nombre guardado, que está en español. Las traducciones existían y nadie las usaba.
- **Qué cambió:** categoryLabeler acepta cómo traducir las categorías que vienen con Laralis, que son las que no tienen clínica y están marcadas como del sistema. La lista, su filtro y la ventana de categorías lo usan por un solo camino, el archivo nuevo use-category-labeler.ts. Un servicio que guarda el id, la clave o el nombre de su categoría la sigue encontrando. Lo que escribió la clínica nunca se traduce. Agregué los dos textos que faltaban, Diagnostic y Emergency. (`45f57b00`)
- **Cómo se comprobó:** Prueba de la regla en service-row.test.ts y pruebas con los textos reales de los dos idiomas para las 11 categorías compartidas y una propia, en teléfono y escritorio, incluido el filtro. Fallaron antes del cambio y pasan después. En español los nombres son los mismos que ya estaban guardados, comparados uno por uno en la app.

### La receta de un servicio distingue entre cargando, no se pudo leer y no hay insumos
- **Qué se veía:** Con red lenta o con una falla, el selector decía No se encontraron insumos y Agregar Múltiples decía No hay insumos disponibles, aunque la clínica tenía cuatro. No había forma de repetir.
- **Causa:** useClinicSupplies solo devolvía la lista. Una lista vacía quería decir tres cosas distintas y nadie podía saber cuál.
- **Qué cambió:** use-recipe-supplies.ts devuelve también loading, loadFailed y retry. Arriba de la receta sale No se pudieron cargar los insumos con Intentar de nuevo (la pieza LoadFailedLine), y el selector y Agregar Múltiples dicen Cargando..., la falla o que no hay. Agregar Servicio abre la ventana mientras no se sabe si hay insumos, y solo pide agregarlos cuando de verdad no hay. Los textos ya existían en los dos idiomas. (`1e728a30`)
- **Cómo se comprobó:** Pruebas escritas primero y vistas fallar en use-recipe-supplies.test.ts, RecipeLines.test.tsx, SupplyMultiSelector.test.tsx y page.test.tsx. También en Chrome con la página de hoy, a 1280 claro en español y 360 oscuro en inglés, con 503 y con respuestas de 2.5 y 6 segundos. La ventana abre sin aviso emergente, los tres lugares dicen lo mismo y al reintentar llegan los cuatro insumos.

### Gestionar Categorías de Servicios dice cuando las categorías no se pudieron leer
- **Qué se veía:** Con una falla, la ventana abría con el puro campo para crear, como si se hubieran borrado todas, sin aviso ni forma de repetir.
- **Causa:** app/services/page.tsx no usaba el error ni el refresh que useCategories ya devuelve.
- **Qué cambió:** La página pasa loadFailed y onRetry a CategoryModal. El aviso solo sale cuando no hay ninguna categoría que enseñar, así que una falla posterior deja la lista como estaba. (`37b66d9d`)
- **Cómo se comprobó:** Prueba de la página con la ventana real, vista fallar antes: sale el aviso, Intentar de nuevo trae la lista y una falla posterior no la borra. En Chrome con la página de hoy, a 360 y 1280 con 500 en /api/categories, sale No se pudieron cargar las categorías y al repetir aparece la lista.

### Servicios avisa encima de la lista cuando el costo fijo por minuto está en cero
- **Qué se veía:** Sin costos fijos o sin horario, la lista enseñaba Limpieza dental con un costo de $7.60 y 8453% de recargo, sin decir que ahí falta el tiempo del consultorio.
- **Causa:** La página ya sabía que el minuto costaba cero, pero solo se lo decía a la ventana de servicio nuevo.
- **Qué cambió:** Arriba de los filtros sale el mismo texto ámbar de esa ventana, solo cuando el costo es cero de verdad y hay servicios. Quien no puede completar los costos lee otro texto: El costo fijo por minuto de la clínica está en cero, así que a estos costos les falta una parte. Pide a quien administra la clínica que lo revise. Es una clave nueva, services.time_settings_warning_view_only, en los dos idiomas. Quien solo mira también ve el aviso. (`aa262e38`)
- **Cómo se comprobó:** Pruebas de la página vistas fallar antes: sale para el dueño y para quien solo mira, y no sale si el minuto tiene costo, si no hay servicios o si la lista falló. En Chrome con la página de hoy y los costos puestos en cero en la respuesta: dueño y administrador a 1280, quien solo mira a 360 claro en español y a 1280 oscuro en inglés. Los permisos del administrador y de quien solo mira se contestaron en el navegador, porque esas cuentas no están en mi clínica. Con los costos reales no sale.

### Una categoría larga se queda dentro de su campo en la ventana de servicio
- **Qué se veía:** Al editar un servicio con una categoría larga, el texto se salía por arriba y por abajo del campo. Con una sola palabra larga, toda la ventana se deslizaba de lado, 611 de 360 en teléfono y 930 de 670 en laptop.
- **Causa:** El campo tenía un alto fijo y nada permitía partir una palabra.
- **Qué cambió:** En ServiceForm.tsx el campo crece hacia abajo y parte las palabras largas. (`15c63822`)
- **Cómo se comprobó:** Medido primero en la aplicación que corre, poniendo las clases a mano, y después con el formulario de hoy en Chrome a 320, 360, 390, 430, 844x390, 768, 1024, 1280 y 1920: el texto queda dentro y nada se desliza de lado. Con una categoría corta el campo mide lo mismo que antes, 44 de alto en teléfono y 48 desde tableta.

### Un nombre de una sola palabra larga se lee completo en Gestionar Insumos y en la receta
- **Qué se veía:** El título se cortaba en el borde, de 24 a 693 en una pantalla de 360, y los renglones de insumos se salían de su campo.
- **Causa:** Las clases solo dejaban saltar de renglón en los espacios.
- **Qué cambió:** RecipeModal.tsx parte las palabras largas en toda la ventana y RecipeLines.tsx en cada insumo, también en la ventana de editar. (`ff009864`)
- **Cómo se comprobó:** Las mismas medidas y los mismos nueve tamaños del error anterior, con palabras largas y con nombres largos con espacios. Título, descripción y renglones quedan dentro. Con nombres normales cada renglón conserva sus 44 de alto.

### El botón redondo de Lara ya no tapa el menú del último servicio
- **Qué se veía:** Al llegar al final de Servicios, el botón redondo cubría un tercio del botón Acciones del último servicio, y quien tocaba ahí abría el asistente.
- **Causa:** Desde 640 de ancho la página dejaba solo 24 de espacio abajo y el botón redondo ocupa los últimos 80.
- **Qué cambió:** Se agregó sm:pb-24 en app/services/page.tsx:130. (`8b23ae47`)
- **Cómo se comprobó:** En la aplicación que corre cubría 36% a 844x390 y 32% a 1024x768 y 1280x800. Con la clase puesta a mano y otra vez con la página de hoy en Chrome cubre 0% a 640, 844x390, 768, 1024, 1280, 1440 y 1920, y la página no se desliza de lado.

### El teclado conserva su lugar en la receta
- **Qué se veía:** Al cerrar Agregar Múltiples o al quitar un insumo, el foco quedaba en el cuerpo de la página y el siguiente tabulador volvía al principio de la ventana, en Nombre.
- **Causa:** SupplyMultiSelector impedía a propósito devolver el foco, para que la ventana de atrás no brincara. Al quitar un renglón desaparecía el botón que tenía el foco.
- **Qué cambió:** Al cerrar, el foco vuelve al botón que abrió la ventana sin mover la pantalla, así que se conserva lo que cuidaba el comentario. Al quitar un insumo va al selector del renglón que sigue, y después del último va a Agregar Uno. Al tocar Intentar de nuevo va al primer selector. (`e5b3f66a`)
- **Cómo se comprobó:** Pruebas vistas fallar antes en RecipeLines.test.tsx y SupplyMultiSelector.test.tsx. En Chrome con la página de hoy, Gestionar Insumos a 1280 y Editar a 360, cerrando con Escape, agregando uno y quitando todos los renglones: el foco cae donde se describe y la ventana no se mueve.

### Cada cantidad y cada botón de quitar de la receta dicen de qué insumo son
- **Qué se veía:** Un lector de pantalla decía solo Cantidad y Quitar insumo en todos los renglones.
- **Causa:** Los nombres eran fijos.
- **Qué cambió:** Ahora dicen Cantidad de Guantes de nitrilo y Quitar Guantes de nitrilo de la receta. Un renglón sin insumo elegido conserva los nombres de antes. Se usaron textos que ya existían en los dos idiomas. (`cab10aff`)
- **Cómo se comprobó:** Prueba vista fallar antes, que también cambia el insumo de un renglón y quita otro. En Chrome con la página de hoy se leyeron los nombres de cada control a 360 y 1280. No se probó con un lector de pantalla real.

### Intentar de nuevo dentro de Agregar Múltiples ya no manda el teclado a la ventana de atrás
- **Qué se veía:** Salió al revisar en Chrome el aviso nuevo del primer error. Con teclado, después de tocar Intentar de nuevo dentro de Agregar Múltiples, el siguiente tabulador caía en Nombre, en la ventana tapada.
- **Causa:** El botón desaparece junto con el aviso, y la ventana de atrás recogía el foco.
- **Qué cambió:** Antes de repetir la lectura, el foco pasa a la propia ventana de Agregar Múltiples. (`cbc20e48`)
- **Cómo se comprobó:** Prueba vista fallar antes. En Chrome a 1280 en español y 360 en inglés el foco se queda en esa ventana y el siguiente tabulador cae en su buscador.

### Agregar Servicio conserva el teclado en una clínica sin insumos
- **Qué se veía:** Con teclado, al tocar Agregar Servicio salía el aviso de agregar primero los insumos y el foco se iba al principio de la página. Otro Enter ya no hacía nada.
- **Causa:** El botón se apagaba mientras se buscaban los insumos, la misma causa del error del asistente rápido.
- **Qué cambió:** El botón usa aria-disabled mientras busca y no hace nada si se toca otra vez en ese momento. (`0cd1e448`)
- **Cómo se comprobó:** Prueba vista fallar antes en page.test.tsx. En Chrome con la página de hoy a 1280 y la lista de insumos vacía, el foco sigue en el botón y otro Enter repite el aviso.

### Las pruebas de la ventana de servicio pasan también con las piezas que vienen
- **Qué se veía:** Nada en pantalla. Dos pruebas de ServiceEditorModal.test.tsx fallaban con la unión de las ramas.
- **Causa:** La ventana compartida nueva baja hasta el primer campo con problema, y el navegador de las pruebas no tiene esa función.
- **Qué cambió:** Una línea en la prueba que la simula. Aparte, el commit 83db1aa2 puso el tipo que faltaba en page.test.tsx. (`3849340d`)
- **Cómo se comprobó:** Las 42 pruebas de mis archivos pasan con las piezas de hoy y con la copia de la unión.

### Con el teclado se perdía de vista el lugar en la receta
- **Qué se veía:** después de agregar varios insumos, "Agregar Múltiples" tenía el teclado pero quedaba fuera de la vista. A 1366 x 768 estaba entre 703 y 751, y la parte visible terminaba en 644. En el asistente, el renglón que recibía el teclado no se marcaba.
- **Causa:** los insumos nuevos empujaban el botón hacia abajo. El renglón tenía apagado el contorno.
- **Qué cambió:** el botón se lleva a la vista si quedó fuera, y el renglón enseña su contorno (`767e1de5`).
- **Cómo se comprobó:** pruebas nuevas. En la aplicación, solo con teclado y agregando dos insumos, el botón queda entre 401 y 449 a 1366 x 768 (límite 644), y entre 626 y 674 a 1280 x 800 (límite 674). El renglón se marca en azul arriba y abajo, en claro y en oscuro.

## Asistente rápido de servicio

### Un servicio que tardaba en guardarse cambiaba el que la persona ya había elegido
- **Qué se veía:** con internet lento se tocaba Crear, se cerraba el asistente y se elegía "Limpieza dental". Segundos después el campo cambiaba solo al servicio recién creado, sin aviso. Si la persona guardaba, quedaba cobrado otro servicio.
- **Causa:** el asistente avisaba al tratamiento cuando llegaba la respuesta, sin mirar si la ventana seguía abierta. Atrás también seguía encendido mientras se guardaba, y lo que se corregía entonces se perdía.
- **Qué cambió:** si la ventana ya se cerró, el tratamiento se queda como estaba y un aviso dice que el servicio se creó en la lista. Mientras se guarda no se puede volver atrás (`3cb3261a`, `e3a2ee32`).
- **Cómo se comprobó:** pruebas del asistente con la respuesta detenida, que fallaban antes.

### Un doble toque en Siguiente creaba el servicio sin enseñar el precio
- **Qué se veía:** en el teléfono, el botón Crear del último paso aparece justo donde estaba Siguiente. El segundo toque guardaba el servicio con el precio propuesto y nadie lo había visto. En la laptop, el segundo clic caía afuera y se cerraba todo.
- **Causa:** el paso cambia en el mismo instante del primer toque.
- **Qué cambió:** medio segundo después de aparecer, cada paso todavía no responde a toques. Con el teclado sí, porque ahí no hay botón que caiga en el lugar de otro (`b569cf61`). El clic que cae fuera de la ventana lo resuelve la rama de base-visual, que ya no cierra una ventana donde se escribió algo.
- **Cómo se comprobó:** pruebas con dos toques seguidos y con teclado. La del doble toque fallaba.

### El recordatorio de la receta tapaba el motivo de una falla
- **Qué se veía:** la persona escribía un insumo nuevo, tocaba Siguiente, leía "presiona Agregar o borra lo que escribiste", y al tocar Agregar sin conexión seguía leyendo lo mismo. Parecía que el botón no servía.
- **Causa:** el recordatorio se enseñaba antes que el error.
- **Qué cambió:** primero se lee el motivo (`6430f512`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### El teclado perdía su lugar en la receta del asistente
- **Qué se veía:** al agregar o quitar un insumo con el teclado, el foco volvía al inicio de la página.
- **Causa:** el botón que lo tenía desaparecía o se apagaba mientras guardaba.
- **Qué cambió:** pasa al renglón de al lado o al campo que sigue, y los botones que esperan se ven apagados sin soltar el teclado (`af326023`).
- **Cómo se comprobó:** pruebas de agregar, quitar y fallar.

### El asistente guardaba el servicio con precio 0.00
- **Qué se veía:** La pantalla enseñaba un precio, por ejemplo 100.00, y el servicio quedaba guardado con precio 0.00 y sin el recargo que la persona escribió.
- **Causa:** Al guardar solo se mandaban el nombre, los minutos y los insumos. La API no vuelve a calcular el precio, así que lo dejaba en cero.
- **Qué cambió:** Ahora se mandan el precio que se ve, ya redondeado y en centavos, y el recargo. El cálculo pasó a un archivo propio que usa las funciones de lib/calc y de components/pricing, sin copias de fórmulas. (`de8e53a`)
- **Cómo se comprobó:** En la app a 1280 y a 360: 30 minutos, 2 anestesias y 1 cubrebocas dan 127.20 más 47.90, o sea 175.10. Por 1.6 son 280.16 y redondeado a 50 quedan 300.00. La pantalla, lo enviado y lo guardado dicen 300.00 con recargo 60. También hay pruebas en quick-service.test.ts y ServiceQuickWizard.test.tsx.

### El asistente abría con un aviso falso y el costo fijo en cero
- **Qué se veía:** Al abrirlo decía que faltaban los costos fijos o que el horario estaba incompleto, con costo fijo 0.00, aunque la clínica tenía todo configurado. Con internet lento la pantalla cambiaba sola mientras la persona ya estaba escribiendo.
- **Causa:** El costo por minuto se guardaba en un lugar que no vuelve a dibujar la pantalla, y lo que todavía estaba cargando se tomaba como faltante.
- **Qué cambió:** El asistente espera el costo y mientras dice que está leyendo los costos de la clínica. Solo pide el horario o los costos fijos cuando de verdad faltan. Si la lectura falla lo dice y deja intentar de nuevo. (`717ea9c`)
- **Cómo se comprobó:** En la app 30 minutos dan 127.20 de costo fijo, igual que 30 por 4.24 a mano. Con respuestas simuladas sin horario y sin costos fijos sale el aviso que toca en cada caso, el horario se manda y el asistente sigue. Pruebas en use-clinic-costs.test.ts y ServiceQuickWizard.test.tsx.

### El asistente cobraba el minuto más caro que la lista de servicios
- **Qué se veía:** En la clínica de prueba con el horario guardado en el formato viejo, la lista de servicios usa 5.21 por minuto y el asistente usaba 22.59. Un servicio de 45 minutos salía con 1,016.55 de costo fijo en lugar de 234.45.
- **Causa:** El asistente preguntaba a /api/time/cost-per-minute, que lee los horarios viejos sin convertirlos.
- **Qué cambió:** El asistente usa el mismo costo por minuto que la lista de servicios. Si todavía no hay ningún servicio con costo, lo calcula con el horario y los costos de la clínica. (`45044c4`)
- **Cómo se comprobó:** En esa clínica, solo mirando, 45 minutos dan 234.45, igual que 45 por 5.21. Las pruebas de use-clinic-costs.test.ts cubren los dos caminos.

### El precio incluía un costo que no se guardaba
- **Qué se veía:** El campo Otros costos variables subía el costo y el precio en pantalla, pero no quedaba guardado. Al otro día el costo del servicio era menor que el que se usó para ponerle precio.
- **Causa:** Ese importe solo vivía en la pantalla. La API no tiene dónde guardarlo.
- **Qué cambió:** Se quitó el campo. Un gasto así se agrega como insumo desde el mismo asistente, y ese sí se guarda. (`68aed7e`)
- **Cómo se comprobó:** El costo variable que se ve en el último paso, 47.90 en el ejemplo, es el mismo que queda guardado en el servicio.

### La receta no aceptaba fracciones y perdía insumos
- **Qué se veía:** No se podía usar 0.25 de una anestesia. Un insumo elegido con cantidad vacía o en 0 desaparecía sin avisar. En el teléfono los nombres se cortaban en A... Y Cubrebo... Y la caja de aviso no se leía en modo oscuro.
- **Causa:** El campo solo aceptaba enteros, las cantidades en cero se quitaban antes de guardar y la lista pedía 200 insumos como máximo. Además escondía los que compartían nombre.
- **Qué cambió:** Se aceptan decimales, la cantidad vacía o en cero marca el error y lleva a la fila, se cargan todos los insumos con su nombre completo en dos líneas y la búsqueda no distingue acentos. (`d679bfd`)
- **Cómo se comprobó:** En la app: 45 minutos y 0.25 de anestesia dan 190.80 más 5.75, precio 300.00, y la receta queda guardada con 0.25. Con 600 insumos simulados y un procesador 4 veces más lento, cada tecla tarda entre 73 y 213 milésimas de segundo.

### Los números cambiaban solos al escribir
- **Qué se veía:** Al borrar 30 y escribir 45 quedaba 145. Escribir 33.5 dejaba 033.5. Un valor fuera de rango se corregía sin decir nada.
- **Causa:** El campo forzaba el mínimo y el máximo en cada tecla.
- **Qué cambió:** Se conserva lo que la persona escribe y se revisa al pasar de paso, con el error debajo de cada campo y el cursor en el primero que está mal. Aplica a nombre, minutos, recargo y horario. (`37f549a`)
- **Cómo se comprobó:** En la app a 360: borrar deja el campo vacío, 45 queda en 45 y 33.5 en 33.5. Los minutos 45.5, -3 y 99999 muestran su error y este se quita al corregir. Enter pasa al siguiente paso y no guarda el tratamiento que está detrás.

### Borrar un insumo de la clínica desde el asistente
- **Qué se veía:** Salía la ventanita del navegador con un texto fijo en español. Si el insumo estaba en uso solo decía que no se pudo eliminar, sin la razón.
- **Causa:** Usaba la pregunta del navegador y tiraba el motivo que contesta la API. Los diálogos de confirmación de la app no servían aquí porque abren detrás del asistente.
- **Qué cambió:** La confirmación aparece dentro de la fila, en el idioma de la persona, y si no se puede borrar dice qué servicios lo usan. El botón solo aparece a quien tiene permiso de borrar insumos. (`38597ba`)
- **Cómo se comprobó:** A 320 en modo oscuro e inglés, a 360 y a 1280: un insumo usado por 3 servicios no se borra y se nombran los 3, uno libre sí se borra, y al cancelar el cursor vuelve al botón.

### Crear un insumo nuevo sin salir del asistente
- **Qué se veía:** La presentación venía escrita como Paquete 100u, un dato inventado que se guardaba si nadie lo cambiaba. El botón Agregar quedaba apagado sin decir qué faltaba, nada confirmaba que el insumo había entrado a la receta, y uno escrito sin agregar se perdía al seguir.
- **Causa:** El formulario no revisaba los campos ni daba respuesta al terminar.
- **Qué cambió:** La presentación dice solo Paquete, cada campo explica lo que falta y un texto confirma que el insumo entró a la receta. Si ya existía, lo dice y usa su costo guardado. Si queda uno escrito sin agregar, el asistente lo recuerda antes de pasar de paso. (`2a673c2`)
- **Cómo se comprobó:** A 320, 360 y 1280: pegar $1,234.50 entra como 1234.50, con 100 porciones cada una cuesta 12.35 y se suma al costo. Un doble toque crea un solo insumo y un nombre repetido con otras mayúsculas no crea otro.

### Redondeo del precio y errores al crear el servicio
- **Qué se veía:** El redondeo estaba fijo en 50 y no había dónde cambiarlo. Con un nombre repetido o sin permiso salía la respuesta cruda del sistema, en inglés y con llaves y comillas.
- **Causa:** El valor del redondeo no tenía control en la pantalla y los errores se mostraban tal como los contesta la API.
- **Qué cambió:** Hay un selector para redondear a 1, 10, 50 o 100, con 50 de inicio. Un nombre repetido regresa al primer paso con el cursor en el nombre y sin perder lo demás. Sin internet, sin permiso o con otro fallo hay un texto claro en los dos idiomas. Un precio de 0.00 no deja crear, un precio abajo del costo avisa en rojo y el botón queda apagado hasta que el asistente se cierra. (`0614aac`)
- **Cómo se comprobó:** Redondeando a 10, 280.16 queda en 280.00 y se guardan 28000 centavos. Nombre repetido, sin conexión y respuesta lenta con doble toque probados en la app a 360 y a 1280, siempre con un solo servicio creado.

### Quien no puede crear servicios se entera al principio
- **Qué se veía:** Un doctor o un asistente podían llenar todo el asistente y solo al final aparecía un error.
- **Causa:** El asistente no miraba los permisos de la persona.
- **Qué cambió:** Si la cuenta no puede crear servicios, el asistente lo dice al abrir y sugiere pedirlo a quien administra la clínica. Si el permiso no se pudo leer, sigue y la API decide. (`768b81d`)
- **Cómo se comprobó:** En la app a 360, con las escrituras bloqueadas: doctor, asistente, recepción y solo lectura ven el aviso de inmediato. Un administrador puede seguir, y si la API lo rechaza ve un texto claro.

### La rueda del ratón cambiaba los números
- **Qué se veía:** Con el cursor en la duración, tres vueltas de la rueda cambiaban 30 por 27. En una cantidad, 2 pasaba a -1. Nadie lo notaba.
- **Causa:** El navegador cambia con la rueda el número que tiene el cursor.
- **Qué cambió:** Al girar la rueda sobre un número del asistente, el campo suelta el cursor y el número no cambia. (`2dc6ca6`)
- **Cómo se comprobó:** En la app a 1280 con el mismo guion, antes 30 pasaba a 27 y ahora sigue en 30, y la cantidad 2 sigue en 2. Hay una prueba.

### Los pasos abrían a la mitad en pantallas cortas
- **Qué se veía:** En una ventana corta, como la que queda con el teclado del teléfono abierto, el paso de los insumos abría ya bajado y el buscador quedaba escondido arriba.
- **Causa:** El diálogo conserva la posición del paso anterior.
- **Qué cambió:** Cada paso se muestra desde su primer campo, también al regresar. (`e15ec72`)
- **Cómo se comprobó:** En la app a 360x400 abría bajado 82 puntos y a 844x390 bajado 33. Ahora los tres pasos abren en 0. El Chrome actual contesta scrollIntoView con una promesa y devolverla desde un efecto de React rompe la pantalla, la prueba ya lo imita.

### Con el teclado no se podía entrar al asistente
- **Qué se veía:** Al abrir el asistente con el teclado, la tecla Tab seguía recorriendo el formulario del tratamiento que estaba detrás.
- **Causa:** El diálogo compartido no mueve el foco al abrirse.
- **Qué cambió:** El asistente toma el foco al abrir. No enfoca ningún campo, así que no levanta el teclado del teléfono. (`0bdae2f`)
- **Cómo se comprobó:** En la app a 1280, solo con Tab y Enter se recorren los campos y botones sin salirse del asistente y se crea el servicio. A 360 con toque no se enfoca ningún campo solo y se puede escribir normal.

### Botones del aviso encimados en el teléfono
- **Qué se veía:** En el aviso de que faltan los costos fijos, a 360 de ancho los dos botones quedaban uno arriba del otro.
- **Causa:** El relleno de los botones no dejaba que cupieran juntos.
- **Qué cambió:** Un poco menos de relleno a los lados. Siguen midiendo 44 de alto. (`8d66f6b`)
- **Cómo se comprobó:** Captura a 360 con los dos botones en la misma línea.

### Paso que nadie podía abrir
- **Qué se veía:** La persona no veía nada. Eran 120 líneas de un paso para capturar equipos al que ningún botón llevaba.
- **Causa:** El paso quedó en el código sin forma de llegar a él.
- **Qué cambió:** Se quitó. (`37c364c`)
- **Cómo se comprobó:** Búsqueda en el código, ninguna acción llevaba a ese paso. El asistente completo funciona igual en la app.

### Texto que quedó sin uso
- **Qué se veía:** La persona no veía nada. Era el ejemplo Sillón dental del paso que se quitó.
- **Causa:** Ese paso era el único que usaba el texto.
- **Qué cambió:** Se quitó services.assetPlaceholder en español y en inglés. (`ce218ad`)
- **Cómo se comprobó:** Búsqueda en todo el código sin usos. El commit solo quita esas dos líneas.

### Si eliminar un insumo falla en el asistente rápido, el teclado sigue en Eliminar
- **Qué se veía:** Al fallar, el foco saltaba del botón a la ventana completa y había que recorrerla otra vez para intentarlo de nuevo.
- **Causa:** El botón se apagaba con disabled mientras eliminaba, y el navegador le quita el teclado a un botón apagado.
- **Qué cambió:** DeleteSupply.tsx usa aria-disabled con la misma apariencia, y no hace nada si se toca otra vez mientras elimina. (`bb530798`)
- **Cómo se comprobó:** Prueba vista fallar antes. En Chrome con la pieza de hoy a 1280: mientras elimina el foco sigue en Eliminando..., otro Enter no manda una segunda petición, y al fallar el foco queda en Eliminar y Enter lo intenta de nuevo. Las respuestas se contestaron en el navegador, no se borró nada.

### El aviso de un servicio creado después de cerrar el asistente no decía cómo elegirlo
- **Qué se veía:** con internet lento se tocaba Crear y se cerraba el asistente. El aviso decía que el servicio se había creado, pero en el tratamiento no salía para elegirlo.
- **Causa:** el selector no vuelve a leer la lista mientras esa pantalla sigue abierta.
- **Qué cambió:** el aviso agrega "Para elegirlo, vuelve a entrar a Tratamientos" (`767e1de5`). Que salga solo está en "Para después".
- **Cómo se comprobó:** prueba nueva. En la aplicación, en los dos idiomas y con la respuesta detenida 4 segundos, el aviso se lee completo, y al ir a Pacientes y volver a Tratamientos el servicio ya se puede elegir.

## Insumos y categorías

### Borrar una categoría repetida movía insumos de otra
- **Qué se veía:** una clínica que tenía su propia categoría "Insumo", de cuando la aplicación aceptaba nombres repetidos, la borraba. Además de los suyos, pasaban a "Otros" todos los insumos de "Insumo Médico", que puede ser casi todo el inventario. Al cambiarle el nombre se iban todos con ella.
- **Causa:** cada insumo guarda el nombre o la clave interna de su categoría. Las dos tenían la misma clave, y se movía todo lo que la llevara.
- **Qué cambió:** solo se mueve lo que lleva un nombre que ninguna otra categoría de la lista tiene. Vale igual para servicios y gastos (`766a47d`).
- **Cómo se comprobó:** lo encontró la revisión de los commits que tocan datos. Dos pruebas que fallaban antes. En la aplicación, crear una categoría, usarla, renombrarla y borrarla mueve solo sus insumos.

### Si la señal se cortaba al renombrar o borrar una categoría, quedaban insumos perdidos
- **Qué se veía:** con seis insumos en "Guantes" se le cambiaba el nombre, la señal fallaba a la mitad y cuatro se quedaban con el nombre viejo. Repetirlo no los arreglaba. Al borrar, la categoría ya no aparecía en la lista y no había dónde repetirlo.
- **Causa:** primero se cambiaba la categoría y después cada insumo.
- **Qué cambió:** primero se mueven los insumos y al final cambia la categoría. Si algo falla a la mitad, basta con repetir (`766a47d`).
- **Cómo se comprobó:** dos pruebas que fallaban antes, con la conexión cortada después del primer cambio.

### La categoría que se creaba desde un insumo no quedaba elegida
- **Qué se veía:** en Agregar insumo se tocaba Gestionar categorías y se creaba "Endodoncia". Salía el aviso de que se creó, y el insumo se guardaba en "Insumo médico".
- **Causa:** la ventana de categorías guardaba y no le avisaba al formulario.
- **Qué cambió:** la categoría recién creada queda elegida, como ya pasaba en Activos, Costos fijos y Servicios (`1b37d44`).
- **Cómo se comprobó:** prueba nueva que fallaba, y otra de que no cambia nada si la categoría no se guardó.

### En una laptop, la columna de acciones cortaba el aviso "Stock bajo"
- **Qué se veía:** a 1280 de ancho, con categorías de nombre largo, el final del aviso quedaba debajo de la columna fija.
- **Causa:** las ocho columnas medían 25 puntos más que su espacio.
- **Qué cambió:** las columnas llevan menos aire a los lados (`77dcaf3`).
- **Cómo se comprobó:** en la aplicación. El aviso queda a 12 puntos de la columna fija a 1280 de ancho, y a 18 a 1366.

### Un insumo guardado sin porciones quedaba en $0.00 por porción al corregir su precio
- **Qué se veía:** un insumo que llegó incompleto de un respaldo enseñaba 1 en Porciones. Se escribía su precio, la ventana decía $200.00 por porción, y al guardar quedaba en $0.00. Cada servicio que lo usa salía más barato de lo real.
- **Causa:** la ventana manda solo lo que cambió, y comparaba con el 1 que ella misma había puesto.
- **Qué cambió:** el campo sale vacío y pide el dato (`dbbe5cb1`).
- **Cómo se comprobó:** lo encontró el revisor de datos. Prueba nueva que fallaba.

### Se podía renombrar o borrar una categoría de otra clínica
- **Qué se veía:** Una persona de una clínica podía cambiar el nombre o borrar una categoría de otra clínica con solo conocer su identificador.
- **Causa:** Las rutas de cambiar y borrar categoría buscaban por identificador y no comprobaban de qué clínica era. El permiso se pedía según el tipo que decía la dirección y no según el tipo real de la categoría.
- **Qué cambió:** Una categoría de otra clínica ahora responde que no existe. El permiso se pide según el tipo real. Al crear se usa la clínica de la petición y ya no se listan filas de otra clínica marcadas como del sistema. (`c1c5741`)
- **Cómo se comprobó:** Prueba que fallaba antes en app/api/categories/category-routes.test.ts. En la app con dos clínicas, el cambio y el borrado cruzados responden 404 y la categoría ajena queda igual. Con el rol doctor y clínicas donde no trabaja, todo responde 403.

### Categorías mezcladas entre tipos, repetidas y con el nombre viejo en pantalla
- **Qué se veía:** La lista de costos fijos traía unas 100 categorías de todo tipo y lo que se creaba ahí quedaba como categoría de servicio. Se podían crear nombres repetidos o en blanco. Al renombrar seguía el nombre viejo, y renombrar una categoría de Laralis dejaba dos visibles.
- **Causa:** Un tipo sin categorías propias se leía como todos los tipos, 'expenses' apuntaba a 'fixed_cost' en una de las listas, y al renombrar se cambiaba el nombre interno pero no el que se muestra.
- **Qué cambió:** Cada tipo lista, crea y renombra solo lo suyo. Los repetidos se rechazan sin importar acentos ni mayúsculas, igual que los nombres en blanco o de más de 100 letras. El nombre que se muestra siempre cambia y los insumos, servicios o gastos que usaban la categoría la siguen, la hayan guardado con la clave o con el nombre. Renombrar una categoría de Laralis crea la copia propia de esa clínica y oculta la original solo para ella. Usa un campo nuevo y opcional, replaces_id, que no necesita ningún despliegue en Convex. Los mensajes salen en español y en inglés. (`7ca137d`)
- **Cómo se comprobó:** 18 pruebas de la ruta. En la app a 1280 y 360: crear, nombre repetido (Ya existe la categoría Materiales), renombrar y borrar desde el formulario de insumos. Al borrar pregunta antes, avisa que lo que esté en ella pasará a Otros y el insumo queda en Otros.

### Al borrar un insumo en uso el aviso contaba mal los servicios
- **Qué se veía:** Con 7 servicios que usaban el insumo decía 5 servicio(s), y siempre en español.
- **Causa:** La búsqueda se cortaba en 5 antes de contar, y el texto estaba fijo en el código.
- **Qué cambió:** Cuenta todos los servicios, muestra hasta 5 nombres y añade cuántos faltan, en el idioma de la persona. Una receta que quedó de un servicio ya borrado no impide borrar el insumo. (`1aad26f`)
- **Cómo se comprobó:** Prueba con 7 servicios y con una receta huérfana. En la app a 360 los guantes dicen: No se puede eliminar porque lo usan 3 servicios, Extracción, Limpieza dental y Resina simple, y cómo resolverlo. El aviso dura 20 segundos para poder leerlo.

### Existencias y mínimo inválidos se guardaban como 0 o 10 sin avisar
- **Qué se veía:** Escribir 2.5 o un texto en las existencias guardaba 0, y en el mínimo guardaba 10. Se aceptaban nombres de puros espacios y precios absurdos. Con más de 1,000 insumos faltaban en la lista.
- **Causa:** La ruta cambiaba en silencio todo lo que no entendía, no limpiaba los textos y pedía como máximo 1,000 filas. Además escribía los datos completos en el registro del servidor.
- **Qué cambió:** Lo inválido se rechaza con el motivo traducido. Si un cambio no menciona las existencias o el mínimo, se conservan. Los nombres se guardan sin espacios sobrantes y no se repiten aunque cambien acentos, mayúsculas o espacios dobles. La lista llega completa y ya no se registran los datos. (`11f02e6`)
- **Cómo se comprobó:** Pruebas con decimales, texto, negativos, vacío, cero y 1,200 insumos. En la app 9,999,999.99 se guarda como 999999999 centavos, 189.999 como 190.00, y -5 o un texto se rechazan.

### Buscar lidocaina no encontraba lidocaína
- **Qué se veía:** Sin acentos no aparecía nada.
- **Causa:** La búsqueda comparaba letra por letra.
- **Qué cambió:** La búsqueda ignora acentos y mayúsculas, y encuentra las palabras en cualquier lugar del nombre, tanto en la ruta como en la pantalla. (`ab90677`)
- **Cómo se comprobó:** Prueba en supply-routes.test.ts. En la app a 1280 y 360, también sin conexión y con 200 insumos.

### Nunca salía el aviso de existencias bajas
- **Qué se veía:** Al bajar las existencias al mínimo no se mandaba ninguna notificación (hueco 37 de tasks/2026-12-23-convex-only-gaps.md, la parte de insumos).
- **Causa:** El camino nuevo de Convex no llamaba a la función que ya existe para eso.
- **Qué cambió:** Se llama a sendLowStockAlertPush al crear un insumo que ya tiene existencias y cuando cambian las existencias o el mínimo. Si el aviso falla, el guardado no se afecta. No envía correo, SMS ni WhatsApp. (`71294f6`)
- **Cómo se comprobó:** 4 pruebas: sale cuando debe, no sale si se cambia otra cosa, no sale para un insumo nuevo con cero y nunca rompe el guardado.

### Categorías: aviso en inglés y silencio cuando no se guardaba
- **Qué se veía:** Decía Category created successfully en la app en español. Si el nombre ya existía no pasaba nada y no se explicaba.
- **Causa:** El texto estaba fijo en inglés y los motivos se mandaban a un sistema de avisos que la app no dibuja.
- **Qué cambió:** Los avisos salen traducidos y dicen el motivo que da el servidor. (`17d460d`)
- **Cómo se comprobó:** Pruebas en hooks/use-categories.test.ts. En la app a 1280 y 360 se ve Ya existe la categoría Materiales.

### El nombre del insumo salía en inglés en los avisos
- **Qué se veía:** Decía Supply creado exitosamente.
- **Causa:** El hook que comparten Insumos, Servicios y Gastos llevaba el nombre fijo en inglés.
- **Qué cambió:** Usa el nombre traducido. Lo que devuelve el hook no cambió. (`51fdb3c`)
- **Cómo se comprobó:** En la app en español e inglés al crear, cambiar y borrar.

### Los números saltaban al escribir, los errores salían en inglés y la categoría aparecía vacía
- **Qué se veía:** Al borrar las porciones aparecía un 1 y escribir 24 daba 124. No se podía escribir 0 en el mínimo. Los errores salían en inglés. Un insumo con una categoría vieja o borrada mostraba el campo vacío, y guardar otro dato podía cambiarla.
- **Causa:** Cada tecla se convertía en número con un valor de repuesto, los mensajes estaban fijos en inglés y la lista de categorías solo conocía los nombres y no las claves guardadas.
- **Qué cambió:** Se conserva lo que la persona escribe y se convierte al guardar. Los errores están en su idioma y desaparecen al corregir. El mínimo acepta 0. La categoría guardada siempre se ve y no cambia si no se toca. Las existencias y el mínimo solo se envían si la persona los cambió, para no pisar una compra registrada mientras el formulario estaba abierto. Las ayudas aclaran que las existencias se cuentan en porciones. (`d2d35bc`)
- **Cómo se comprobó:** Pruebas de la categoría y del formulario. En la app a 1280 y 360: pegar $1,234.50, borrar y escribir 24, valores 1.5, -4, 2.5, -1 y uno enorme, y mínimo 0. Costo por porción de 1,234.50 entre 24 = 51.44, igual que a mano.

### En el teléfono no se podía editar ni borrar, y una falla de red parecía lista vacía
- **Qué se veía:** Debajo de 768 no había menú de acciones. Con internet lento o sin conexión decía No hay insumos registrados. El doctor veía botones que terminaban en acceso denegado.
- **Causa:** La lista del teléfono no incluía las acciones, la pantalla no miraba los permisos, y la lectura fallida se trataba como lista vacía. También se escribía en el almacenamiento del navegador mientras se dibujaba la pantalla.
- **Qué cambió:** Las tarjetas del teléfono tienen menú de 44 px y muestran las existencias. Cada rol ve solo lo que puede hacer. Mientras carga lo dice, y si falla lo explica. La tabla cabe a 1024 y 1280 con el menú siempre a la vista, y conserva la página después de editar o borrar. Hay filtros por categoría, precio y existencias. (`c7a4883`)
- **Cómo se comprobó:** En 320, 360, 390, 768, 1024, 1280 y 844x390, claro y oscuro, español e inglés, con nombres de 120 letras, 9,999,999.99 y 200 insumos. Con los roles propietario, administrador, doctor, asistente y recepcionista.

### El propietario leía Acceso Denegado cuando fallaba la lectura de permisos
- **Qué se veía:** Con una falla de red al pedir los permisos, el dueño no veía sus insumos.
- **Causa:** Un error de red se tomaba como falta de permiso.
- **Qué cambió:** Si no se pudieron leer los permisos no se niega nada. El servidor revisa cada petición de todas formas. (`459ec34`)
- **Cómo se comprobó:** En la app con esa petición cortada: el propietario ve la lista, el botón Agregar y los 4 menús.

### Con otra clínica abierta en otra pestaña no se podía editar ni borrar un insumo
- **Qué se veía:** Decía Este insumo ya no existe y no guardaba ni borraba nada.
- **Causa:** Las rutas de cambiar y borrar tomaban la clínica guardada en el navegador, que la otra pestaña ya había cambiado.
- **Qué cambió:** El insumo dice de qué clínica es al cambiarlo y al borrarlo, igual que ya hacía al crearlo. (`72c8d4d`)
- **Cómo se comprobó:** Prueba que fallaba antes. En la app con la clínica cambiada desde otra pestaña, editar y borrar funcionan y afectan solo a la clínica de la pantalla.

### Una categoría creada desde una pestaña vieja iba a la otra clínica
- **Qué se veía:** Con dos pestañas en clínicas distintas, la categoría nueva se guardaba en la clínica de la otra pestaña.
- **Causa:** El hook de categorías no decía de qué clínica era la petición.
- **Qué cambió:** Leer, crear, renombrar y borrar categorías dicen siempre la clínica de la pantalla. (`50a8666`)
- **Cómo se comprobó:** Dos pruebas que fallaban antes. En la app con la clínica cambiada: la categoría queda en la clínica correcta, y renombrarla y borrarla responde bien. Servicios y Gastos siguen mostrando sus categorías.

### Un guardado lento cerraba el siguiente formulario y se perdía lo escrito
- **Qué se veía:** Con internet lento, si se cerraba el formulario mientras guardaba y se abría otro, al terminar el primero se cerraba el segundo.
- **Causa:** Al terminar de guardar se cerraba el formulario que estuviera abierto, aunque fuera otro.
- **Qué cambió:** Solo se cierra el formulario que se guardó. (`50cd1cc`)
- **Cómo se comprobó:** Prueba que fallaba antes. En la app a 1280 y 360 con un guardado de 5 segundos: lo escrito en el segundo formulario sigue ahí.

### El insumo se guardó, pero al reintentar decía que ya existe
- **Qué se veía:** Si la señal se cortaba justo después de guardar, al volver a guardar respondía Ya existe un insumo con ese nombre.
- **Causa:** El servidor no tenía forma de saber que era el mismo guardado repetido.
- **Qué cambió:** La pantalla elige el identificador del insumo nuevo y el servidor reconoce el que ya guardó. El identificador de un insumo de otra clínica no se usa ni se sobrescribe. (`cd60356`)
- **Cómo se comprobó:** 3 pruebas: guardado repetido, identificador de otra clínica y texto que no es identificador.

### Después de una falla la lista no mostraba lo que sí se guardó o se borró
- **Qué se veía:** El insumo guardado no aparecía en la lista hasta recargar la página, y uno ya borrado seguía ahí.
- **Causa:** La lista solo se volvía a leer cuando la respuesta llegaba bien.
- **Qué cambió:** La lista se vuelve a leer también después de una falla, y guardar otra vez lo mismo termina bien. Reutiliza las piezas que ya usan Activos y Costos fijos. (`e19cc74`)
- **Cómo se comprobó:** En la app a 1280 y 360 cortando la respuesta: el insumo aparece en la lista, el segundo intento dice Insumo creado exitosamente y queda uno solo. Lo mismo al borrar.

### Si fallaba la primera lectura solo se podía elegir la categoría Insumo Médico
- **Qué se veía:** Aunque la señal volviera, el formulario ofrecía una sola categoría hasta recargar. Si se perdía la señal al crear una categoría, la nueva no aparecía aunque se hubiera guardado.
- **Causa:** La lista se leía una sola vez, no reintentaba y se vaciaba con cualquier falla.
- **Qué cambió:** La lista se conserva si se corta la señal, se vuelve a leer sola cuando regresa y también después de un cambio fallido. No muestra las categorías de la clínica anterior. (`68582d3`)
- **Cómo se comprobó:** 3 pruebas que fallaban antes. En la app: antes 1 opción a los 12 segundos y ahora las 9. A 1280 y 360 la categoría creada con la respuesta perdida aparece en la lista. Servicios y Gastos siguen ofreciendo las suyas.

### Doble clic en Eliminar mandaba dos borrados
- **Qué se veía:** El aviso de insumo eliminado salía dos veces.
- **Causa:** El segundo clic llegaba al botón mientras el cuadro se cerraba.
- **Qué cambió:** El segundo clic se ignora. (`caa30cd`)
- **Cómo se comprobó:** Prueba que fallaba antes. En la app a 1280 y 360 se envía un solo borrado y sale un solo aviso.

### Con teclado había que recorrer la página de atrás para llegar al formulario
- **Qué se veía:** Hacían falta 10 pulsaciones de Tab para llegar al primer campo, y al cerrar se perdía el lugar.
- **Causa:** El cuadro compartido no mueve el foco al abrir ni lo devuelve al cerrar.
- **Qué cambió:** El formulario usa la misma pieza que ya usan Servicios, Activos y Gastos para tomar el foco y devolverlo. (`8837031`)
- **Cómo se comprobó:** En la app a 1280 y 360: 1 pulsación para llegar al primer campo, y al cerrar el foco vuelve a Agregar Insumo o al menú de la fila. Revisado también en modo oscuro y con el cuadro de categorías encima.

### Un código largo en Insumos tapaba las existencias y el costo por porción
- **Qué se veía:** Con un insumo llamado Resina_Filtek_Z350XT_A2_jeringa_4g, o con una categoría o presentación larga sin espacios, la tabla se hacía más ancha que su espacio y las columnas Costo por porción y Stock actual quedaban debajo del menú de acciones, en todos los renglones y sin ningún aviso.
- **Causa:** La palabra completa decidía el ancho de su columna, porque la regla para partirla no contaba al medir la celda. La categoría no tenía ninguna regla.
- **Qué cambió:** El código se parte dentro de Nombre, Categoría o Presentación, que conservan un ancho mínimo para que las palabras normales salgan enteras. El título Costo por Porción ocupa dos líneas y las columnas llevan menos espacio entre ellas en tableta. (`6dfdcc6b`)
- **Cómo se comprobó:** En el navegador con el código de hoy y datos inventados, en español y en inglés, a 768, 820, 1024, 1280, 1440 y 1920. La tabla mide lo mismo que su espacio desde 820 (652 de 652 a 1024 y 908 de 908 a 1280). A 768 mide 700 de 684 y ningún título queda debajo del menú. Las tarjetas a 320, 360, 430 y 767 no se salen de la pantalla.

### Una categoría larga se salía de su campo en la ventana de Insumo
- **Qué se veía:** Al editar un insumo con una categoría larga, el campo crecía más que la pantalla del teléfono, su flecha quedaba fuera y la ventana se deslizaba de lado.
- **Causa:** El campo tomaba el ancho de su texto y tenía un alto fijo.
- **Qué cambió:** El campo respeta el ancho de la ventana y crece hacia abajo para que se lea todo el nombre. Esta regla vive ahora en una sola pieza, que también usa Gastos. (`55b4d04b`)
- **Cómo se comprobó:** En el navegador de 320 a 1280, con una categoría de varias palabras y otra de una sola palabra larga. El texto queda dentro, el campo mide 58 o 78 de alto, la flecha conserva su tamaño y nada se desliza de lado. Con nombres cortos sigue en 44.

### Gestionar Categorías y los menús de Insumos eran muy pequeños para el dedo en tableta
- **Qué se veía:** En una tableta o con el teléfono acostado, el botón Gestionar Categorías medía 16 de alto. En la misma lista, el menú de tres puntos de cada renglón medía 32 por 32 en tableta.
- **Causa:** El tamaño de 44 se quitaba desde 640 de ancho en el botón y desde 768 en los menús, que también son medidas de pantallas que se tocan.
- **Qué cambió:** Los dos conservan 44 en todos los anchos. Los renglones de la tabla no crecieron. (`ad4a63a0`)
- **Cómo se comprobó:** Medido en el navegador a 360, 640, 768, 844x390, 1024 y 1280. El botón mide 121 por 44 y cada menú 44 por 44.

### Insumos no avisaba cuando sus categorías no se pudieron leer
- **Qué se veía:** Con internet lento o una falla del servidor, el campo Categoría solo ofrecía Insumo Médico, y Gestionar Categorías abría como si se hubieran borrado todas.
- **Causa:** La pantalla recibía el error y la forma de repetir la petición, pero no los usaba.
- **Qué cambió:** Junto al campo y dentro de Gestionar Categorías aparece el aviso de que no se pudieron cargar las categorías, con el botón Intentar de nuevo. (`6f21a7e1`)
- **Cómo se comprobó:** Cinco pruebas que fallaban antes. En el navegador, en español a 360 en oscuro con una falla del servidor y en inglés a 1280 con la petición cortada, sale el aviso en los dos lugares y al intentar de nuevo aparecen las 9 opciones.

### Al volver a leer las categorías de Insumos, el teclado regresaba al inicio de la ventana
- **Qué se veía:** Quien usa el teclado oprimía Intentar de nuevo y el siguiente salto lo mandaba al campo Nombre, al principio de la ventana.
- **Causa:** El botón desaparece junto con el aviso, y con él se perdía el lugar.
- **Qué cambió:** Al intentar de nuevo, el teclado queda en el campo Categoría. (`8e3465d5`)
- **Cómo se comprobó:** Prueba que fallaba antes. En el navegador, el siguiente salto ahora va a Gestionar Categorías.

### Todos los menús de Insumos se llamaban igual para un lector de pantalla
- **Qué se veía:** Quien usa un lector de pantalla escuchaba Acciones en cada renglón, sin saber qué insumo iba a editar o a borrar.
- **Causa:** El botón de tres puntos tenía un nombre fijo.
- **Qué cambió:** Ahora dice de cuál es, por ejemplo Acciones: Guantes de nitrilo, en la tabla y en las tarjetas del teléfono. (`0c3b8c28`)
- **Cómo se comprobó:** Dos pruebas nuevas que fallaban antes.

## Activos, costos fijos y tiempo

### Lo que se escribía para un consultorio podía guardarse en otro
- **Qué se veía:** nada. Una persona con dos consultorios pierde el acceso a uno mientras tiene la pantalla abierta, guarda un costo fijo, y ese costo aparece en el otro.
- **Causa:** las rutas de costos guardaban sin comparar la clínica de la pantalla con la que resolvió el servidor.
- **Qué cambió:** activos, costos fijos, tiempo, insumos, servicios, categorías y gastos comparan la clínica de la pantalla con la que resolvió el servidor. Si no es la misma, contestan que no tiene permiso y no guardan nada (`2587bcb`).
- **Cómo se comprobó:** 18 pruebas, una por cada cosa que se crea. Nueve fallaban antes.

### Una semana que nadie eligió cambiaba las metas por día
- **Qué se veía:** una clínica que escribió 20 días al mes pasó a contar 27, de lunes a sábado. Con una meta de $120,000 al mes, lo que hay que ingresar por día bajaba de $6,000 a $4,444.44.
- **Causa:** una migración antigua puso lunes a sábado en todas las filas. Desde que Tiempo devuelve la semana guardada, esa semana empezó a contar como si alguien la hubiera elegido.
- **Qué cambió:** una fila antigua que conserva exactamente esa semana de fábrica cuenta los días que la persona escribió. En cuanto guarda su semana, manda la suya (`73f5d6e`).
- **Cómo se comprobó:** prueba que fallaba, con el mismo contenido que dejó la migración, y guardando después solo la meta.

### Un activo sin meses de vida bajaba el promedio de todos
- **Qué se veía:** con un compresor de 36 meses, un sillón de 60 y un equipo antiguo sin meses, la vida útil promedio decía 32 meses. Son 48.
- **Causa:** lo que no se sabe contaba como cero meses.
- **Qué cambió:** el promedio usa solo los que tienen vida conocida (`bed3c42`). Salió al comprobar la lista de la zona de cálculo.
- **Cómo se comprobó:** prueba que fallaba.

### Tiempo enseñaba claves internas cuando no podía cargar
- **Qué se veía:** si fallaba la lectura del tiempo de trabajo, la pantalla decía "common.errors.network.title" y "common.errors.network.description" en lugar de una explicación.
- **Causa:** usaba un aviso compartido cuyos textos no existen en ningún idioma.
- **Qué cambió:** usa el mismo aviso que las otras cinco pantallas de costos: "No pudimos mostrar tu tiempo de trabajo", con el botón para intentar de nuevo (`c2c62ed`).
- **Cómo se comprobó:** en la aplicación, haciendo fallar la lectura: explica en español que no se pudo mostrar el tiempo de trabajo, y con el botón vuelve a salir todo.

### El total de Costos fijos sumaba una depreciación vieja
- **Qué se veía:** se compraba un equipo desde el teléfono con Costos fijos abierto en la laptop. Al volver a la laptop, la lista se actualizaba y la depreciación no. El total decía $35,850.50 y a mano daba $40,850.50.
- **Causa:** la lista y la depreciación se leían cada una por su lado.
- **Qué cambió:** se leen juntas (`0e6e78e`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### En una clínica antigua se perdía la semana de lunes a sábado
- **Qué se veía:** la persona marcaba de lunes a sábado, guardaba, y al volver aparecía otra semana.
- **Causa:** esa semana es la misma que puso la migración, así que la aplicación pensaba que nadie la había elegido.
- **Qué cambió:** al guardar la semana se guardan también los días por mes, y con eso se sabe que la eligió una persona (`fc09b01`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### El resumen de Costos fijos partía en dos la misma categoría
- **Qué se veía:** "Alquiler $1,000.00, 2.7%" y "Renta $18,500.00, 50.2%" en dos líneas.
- **Causa:** los costos antiguos guardan una clave y los nuevos el nombre. La misma categoría se leía de dos formas.
- **Qué cambió:** las dos se reconocen como una y se lee la palabra que ofrece el selector (`4ccea39`).
- **Cómo se comprobó:** pruebas en español y en inglés.

### Corregir el precio de un equipo antiguo hacía que se cobrara completo cada mes
- **Qué se veía:** un sillón de $12,000 a 5 años, registrado desde un gasto con la versión publicada, se corregía a $15,000. Activos decía bien $250 al mes, pero cada tratamiento nuevo de una hora guardaba para siempre $273.60 de costo fijo en lugar de $158.40.
- **Causa:** ese equipo guarda sus datos con otros nombres. La ventana manda solo lo que cambió, así que quedaba el precio nuevo sin los meses, y quien no encuentra los meses toma uno solo.
- **Qué cambió:** al corregir un equipo antiguo se completan en la misma escritura los datos que le faltan. No se toca ninguno que nadie haya corregido (`e5a6603d`).
- **Cómo se comprobó:** lo encontró el revisor de datos. Prueba nueva que fallaba.

### El desglose decía que la depreciación era el 100% de los costos
- **Qué se veía:** con internet lento, la tarjeta Desglose por categoría decía "Depreciación de Activos 100.0%" hasta que llegaba la lista. Lo real era 5.9%.
- **Causa:** se dibujaba con los costos todavía sin leer.
- **Qué cambió:** espera a los costos y a los activos, como las otras tarjetas (`78c4792f`).
- **Cómo se comprobó:** prueba nueva que fallaba. A mano, $2,100.00 entre $35,850.50 son 5.9%.

### Costos fijos bajaba la lista de golpe cuando llegaba la depreciación
- **Qué se veía:** con internet lento, la tarjeta del desglose aparecía después que la lista y la empujaba 411 puntos a 360 de ancho, y 519 a 768 y a 1023. Un toque caía en otro renglón. A 1280, sin nada que desglosar, quedaba un hueco junto a la lista.
- **Causa:** la tarjeta no se dibujaba hasta conocer la depreciación de los activos. Al verlo en la aplicación quedaba otro salto de 24 puntos: la tarjeta de arriba, "Depreciación de Activos", ganaba el renglón "1 activo" al llegar el dato.
- **Qué cambió:** el desglose se dibuja en cuanto llegan los costos, con un guion en lo que falta por saber. Cuando no hay nada que desglosar, la lista ocupa todo el ancho (`1030d04e`). La tarjeta de arriba guarda su renglón desde el principio (`157a5ffd`).
- **Cómo se comprobó:** prueba nueva que fallaba para los 24 puntos. En la aplicación, con los activos detenidos 3 segundos, la lista no se mueve al llegar el dato a 360, 768, 1023 ni 1280 de ancho. Sin costos, la lista mide 976 de los 976 puntos que hay a 1280. Las seis líneas del desglose suman 100.0% y $48,800.00.

### El botón Guardar de Ajustar Configuración no hacía nada y las horas productivas salían mal
- **Qué se veía:** Tocar Guardar no mandaba nada ni avisaba, así que no se podía cambiar el tiempo de trabajo. Los botones estaban en inglés, se leía time.min_hours_help, el texto de Actualizar Patrón se salía de su botón y al borrar los días para escribir 24 quedaba 024. Salían 141 horas y 8,460 minutos al mes, y 1,690 horas y 101,400 minutos al año. No aceptaba 7.5 horas.
- **Causa:** Los días de la semana llegaban vacíos y la validación los rechazaba en un campo cuyo error no se enseña. Las horas se redondeaban y después se multiplicaban por 60. Cada tecla se convertía en número. La pantalla tenía su propia copia de las fórmulas.
- **Qué cambió:** Guarda lo que hay en la ventana, conserva lo que la persona escribe, acepta medias horas y explica cada error junto a su campo. Las cuentas usan lib/calc/tiempo.ts. La pantalla ya no desaparece mientras guarda o actualiza. Actualizar y Actualizar Patrón dicen si funcionaron, si faltan datos o si falló la conexión. (`cce975e`)
- **Cómo se comprobó:** En la app a 1280: 140.8 horas, 1,689.6 al año, 8,448 minutos, 101,376 al año, 4.24 por minuto y 254.40 por hora, igual que a mano. Con 20 días y 7.5 horas un doble clic mandó un solo guardado y el minuto pasó a 4.98. A 360 los errores salen en español y no se envía nada. También en inglés y en modo oscuro. Los tres avisos de los botones se vieron con y sin conexión. Seis pruebas del cálculo y del guardado.

### Guardar solo una parte del tiempo de trabajo borraba los días elegidos y la meta mensual
- **Qué se veía:** La persona elegía los días de la semana que trabaja o escribía su meta mensual, y desaparecían en cuanto otra pantalla guardaba solo las horas o los días.
- **Causa:** La ruta no devolvía los días elegidos y al guardar escribía vacío todo lo que no venía en la petición.
- **Qué cambió:** La ruta devuelve los días elegidos y conserva lo que la petición no menciona. Rechaza con un texto claro lo que dejaría mal el costo por minuto, como 0% de productividad o 40 días. El porcentaje guardado como 0.57 vuelve como 57 y no como 56.99999999999999. (`a3268a1`)
- **Cómo se comprobó:** Pruebas de la ruta que fallaban antes del cambio. En la app, guardar una meta de 85,250 desde el dashboard conservó 22 días, 8 horas y 80%.

### Se podía guardar una semana sin ningún día de trabajo
- **Qué se veía:** Al quitar todos los días, la semana quedaba guardada sin días de trabajo y las metas por día no tenían entre qué dividirse.
- **Causa:** La ruta aceptaba cualquier combinación, también una semana detectada con muy pocos tratamientos.
- **Qué cambió:** Si no queda ningún día marcado se guarda como sin configurar y se usa la cantidad de días del mes. Si solo falla la semana detectada, se usa la que marcó la persona. (`5a575f1`)
- **Cómo se comprobó:** Prueba de la ruta que fallaba antes, con la semana vacía y con una semana detectada sin días suficientes.

### El desglose de costos en Tiempo mostraba códigos en inglés
- **Qué se veía:** Decía salaries, utilities y rent en lugar del nombre que la dentista le puso a cada costo.
- **Causa:** La pantalla leía un dato que la ruta no manda (name) y caía en la categoría sin traducir. El dato se llama concept.
- **Qué cambió:** Se muestra el nombre del costo, por ejemplo Sueldo de asistente, y debajo su categoría traducida, Salarios. (`6ceaad9`)
- **Cómo se comprobó:** En la app, con los tres costos de la clínica de prueba, en español y en inglés.

### El administrador veía ceros falsos en Tiempo y un botón que fallaba
- **Qué se veía:** Con el rol administrador, que puede cambiar el tiempo pero no ver costos ni activos, la pantalla decía $0.00 por minuto y ofrecía Actualizar Patrón, que terminaba en un error.
- **Causa:** La pantalla no miraba los permisos y tomaba como cero lo que no podía leer.
- **Qué cambió:** Ahora muestra guiones y el texto Tu rol no puede ver los costos fijos ni los activos, por eso no se muestra el costo por minuto. El botón solo sale para quien puede usarlo. (`43a06a5`)
- **Cómo se comprobó:** En la app con administrador, que además guardó bien. Doctor, asistente, recepcionista y visor leen Acceso Denegado.

### Un activo comprado desde un gasto salía en $NaN y no sumaba
- **Qué se veía:** El equipo registrado al capturar un gasto aparecía con $NaN y NaN meses, y su depreciación no entraba en los costos fijos. Los activos nuevos no contaban en la configuración inicial y con más de 50 la lista salía cortada.
- **Causa:** El gasto lo guardaba con otros nombres: acquisition_cost_cents, useful_life_years y acquisition_date. Los activos nuevos se guardaban sin is_active, que antes ponía la base de datos. La ruta devolvía 50 por omisión.
- **Qué cambió:** La ruta lee los dos juegos de nombres sin reescribir lo guardado. Los nuevos se guardan completos y activos, con el valor de venta en null como hacía la base anterior. La lista llega entera. También se rechazan montos negativos y nombres de puros espacios. Son campos que escribe la ruta, así que no hace falta desplegar Convex. (`99266cd`)
- **Cómo se comprobó:** En la app, con un equipo de 24,000.00 a 5 años comprado desde un gasto: 138,000.00 de inversión, 3 activos, 52 meses en promedio, 2,500.00 al mes y 30,000.00 al año, igual que a mano. 24 pruebas de las rutas.

### Con más de 50 costos fijos la lista y el total salían cortados
- **Qué se veía:** Con 58 costos solo se veían y se sumaban 50, así que el costo por minuto salía más bajo de lo real. Los costos nuevos no contaban en la configuración inicial. Un pago semanal enviado por el asistente se guardaba como si fuera mensual.
- **Causa:** La ruta devolvía 50 por omisión, no guardaba is_active e ignoraba la frecuencia que manda el asistente.
- **Qué cambió:** La ruta devuelve todos salvo que se pidan páginas, guarda los nuevos como activos y convierte cada frecuencia a su monto mensual. También rechaza montos negativos y nombres de puros espacios. (`3c1978b`)
- **Cómo se comprobó:** En la app con 58 costos y 57 activos: 39,256.00 más 7,600.00 de depreciación dan 46,856.00, que entre los 8,064 minutos puestos en ese momento dan 5.81 por minuto, igual que a mano. El estado de la configuración inicial pasó de falso a verdadero. Se borraron los datos de prueba. 20 pruebas de las rutas.

### Activos: ventana en inglés, números que saltaban y sin forma de editar o eliminar desde el teléfono
- **Qué se veía:** La ventana decía Add Asset, Name y Save, mostraba assets.formCategoryLabel y daba los errores en inglés. Al borrar 36 aparecía un 1 y escribir 24 daba 124. Por debajo de 768 no había menú para editar ni eliminar. Al editar, la categoría salía vacía.
- **Causa:** Faltaban textos en español, cada tecla se convertía en número con un valor de repuesto, las columnas del teléfono no incluían las acciones y la ventana no cargaba la categoría guardada.
- **Qué cambió:** Todos los textos están en los dos idiomas, se conserva lo que la persona escribe y se convierte al guardar, las tarjetas del teléfono tienen un menú de 44 puntos y la categoría se carga al editar. El error de un campo desaparece al corregirlo. La parte de lib/zod.ts de la ventana quedó en el commit 11f02e6. (`8757de9`)
- **Cómo se comprobó:** En la app a 1280 y 360: un nombre de puros espacios, -5 y 18 meses se rechazan con su motivo, pegar $1,234.50 deja 1234.50, un doble clic en Guardar manda un solo guardado, y editar y eliminar desde el teléfono funcionan. Revisado también a 320, 390, 768, 1024 y 844x390, en inglés y en modo oscuro.

### Costos fijos: textos en inglés, el monto que se volvía 0 y errores que no se iban
- **Qué se veía:** Las ventanas decían Save y Cancel, los errores salían en inglés, al borrar el monto aparecía un 0 y se leía 4 Activo. A quien usa la app en inglés le salía en español la confirmación de eliminar.
- **Causa:** Las ventanas no recibían sus textos, cada tecla se convertía en número y el conteo usaba una palabra fija.
- **Qué cambió:** Textos en los dos idiomas, el monto se conserva como se escribe y el conteo distingue uno de varios. La cuenta de semanal, quincenal, trimestral y anual a mensual vive en un solo archivo con pruebas. La pantalla bajó de 540 a 236 líneas. (`19ab801`)
- **Cómo se comprobó:** En la app, $12,345.60 pegado como pago anual guarda 1,028.80 al mes, igual que a mano. Un doble clic manda un solo guardado. Editar sin tocar nada conserva monto y categoría. Revisado a 1280 y 360, en español y en inglés.

### Crear una categoría desde el formulario guardaba también el activo o el costo sin terminar
- **Qué se veía:** Al tocar Nueva categoría y crearla, se guardaba al mismo tiempo el activo o el costo a medio llenar, sin categoría, y se cerraba todo.
- **Causa:** El envío de la ventana pequeña también llegaba al formulario de atrás, porque la ventana compartida no lo detiene.
- **Qué cambió:** El formulario de activos y el de costos fijos detienen ese envío. Solo se crea la categoría, queda elegida y el formulario sigue abierto. El código quedó en el commit eaa92c2 y las pruebas en 120c053. La misma falla sigue viva en Tratamientos y va en la lista de otras zonas. (`120c053`)
- **Cómo se comprobó:** Dos pruebas que fallaban antes. En la app, en los dos formularios y en los dos idiomas, sale una sola petición y al guardar se manda con la categoría nueva.

### Guardar otra vez después de perder la señal dejaba dos activos o dos costos (ruta)
- **Qué se veía:** Si la señal se cortaba justo después de guardar, la persona leía un error, guardaba otra vez y quedaban dos registros iguales. El costo por minuto subía.
- **Causa:** La ruta creaba un registro nuevo en cada petición y no tenía cómo saber que era el mismo.
- **Qué cambió:** La ruta reconoce por su identificador lo que ya guardó y contesta con eso. Nunca usa ni pisa un registro de otra clínica. (`c9f22e4`)
- **Cómo se comprobó:** Dos pruebas por ruta que fallaban antes, una con la petición repetida y otra con el identificador de otra clínica.

### Guardar otra vez después de perder la señal dejaba dos registros (pantalla) y un guardado lento cerraba el siguiente formulario
- **Qué se veía:** Además de lo anterior, si un guardado tardaba y la persona cerraba y abría otro formulario, la respuesta tardía cerraba el nuevo y se perdía lo escrito.
- **Causa:** La pantalla mandaba cada intento como algo nuevo, no volvía a leer la lista después de una falla y cerraba cualquier ventana abierta al terminar.
- **Qué cambió:** Repite el identificador mientras lo escrito sea igual, vuelve a leer la lista después de una falla y solo cierra el formulario que se guardó. (`532169f`)
- **Cómo se comprobó:** En la app, cortando la respuesta: antes quedaban 2 registros y ahora 1, en activos y en costos. Con una respuesta de 3.5 segundos el segundo formulario sigue abierto con lo escrito, en activos y en tiempo. Cinco pruebas.

### Con otra clínica abierta en otra pestaña no se podía eliminar
- **Qué se veía:** Al eliminar decía Este activo ya no existe o es de otra clínica, aunque estaba en la pantalla. Lo mismo en costos fijos.
- **Causa:** La petición no decía de qué clínica era y la ruta usaba la última elegida en el navegador, que la otra pestaña ya había cambiado.
- **Qué cambió:** La petición dice la clínica del registro. La ruta sigue revisando que la persona tenga acceso y que el registro sea de esa clínica. (`2699472`)
- **Cómo se comprobó:** En la app con la clínica cambiada desde otra pestaña: antes 404, ahora 200 en las dos pantallas y solo cambia la clínica que se ve. Prueba del hook.

### Un doble clic en Eliminar mandaba dos borrados
- **Qué se veía:** Después de Activo eliminado exitosamente salía Este activo ya no existe o es de otra clínica. Recarga la página.
- **Causa:** El segundo clic llegaba al botón mientras el cuadro se cerraba.
- **Qué cambió:** El segundo clic se ignora, en activos y en costos fijos. (`fd27214`)
- **Cómo se comprobó:** Prueba que fallaba antes. En la app a 360 y 1280, en las dos pantallas, sale una sola petición y un solo aviso.

### En teléfonos chicos el botón Cancelar quedaba cortado en la ventana de tiempo
- **Qué se veía:** A 320 y 360 de ancho el último botón se salía de la pantalla.
- **Causa:** La ventana compartida corta lo último cuando el formulario es más alto que la pantalla.
- **Qué cambió:** La ventana de tiempo deja los botones siempre visibles y desplaza el contenido. (`058325a`)
- **Cómo se comprobó:** Medido en la app a 320x568, 360x740, 768x1024, 844x390 y 1280x720. Los dos botones quedan dentro.

### Activos decía $0.00 cuando no se podían cargar
- **Qué se veía:** Con la conexión caída las tarjetas mostraban $0.00, como si no hubiera activos.
- **Causa:** La pantalla tomaba una lectura fallida como una lista vacía.
- **Qué cambió:** Mientras no se conocen los activos sale un guion en lugar de cero. (`81b9db0`)
- **Cómo se comprobó:** En la app con la petición cortada salen guiones, y al volver la conexión aparecen los 114,000.00.

### Costos fijos sumaba cero cuando la depreciación no cargaba
- **Qué se veía:** El total salía más bajo, sin la depreciación de los activos, y nada lo decía.
- **Causa:** Lo que no se pudo leer entraba en la suma como cero.
- **Qué cambió:** El total y la depreciación muestran un guion y el texto No se pudo cargar. Recarga la página. (`6e58070`)
- **Cómo se comprobó:** En la app con esa petición cortada, y con la conexión de vuelta el total es 35,850.50.

### Al cambiar de clínica salía un cero en costos fijos
- **Qué se veía:** Por un momento el total decía $0.00 mientras llegaban los costos de la otra clínica.
- **Causa:** La pantalla ya no contaba los costos de la clínica anterior y todavía no tenía los nuevos.
- **Qué cambió:** Mientras llegan se muestra como cargando y no como cero. (`f81cce6`)
- **Cómo se comprobó:** Prueba del hook que fallaba antes, y en la app al cambiar de clínica.

### En tableta y con nombres largos se perdían montos y acciones de los activos
- **Qué se veía:** Con un nombre de 120 letras el menú de editar y eliminar quedaba fuera de la tabla. A 1024 las tarjetas cortaban los montos de más de un millón.
- **Causa:** El nombre pedía todo el ancho y cuatro tarjetas no caben a 1024 junto al menú lateral.
- **Qué cambió:** El nombre se parte en varias líneas y a 1024 las tarjetas van de dos en dos. (`56320ed`)
- **Cómo se comprobó:** En la app a 768, 1024, 1100 y 1280, con nombres de 120 letras y montos de 9,999,999.99.

### Con nombres largos se perdían las acciones de los costos fijos
- **Qué se veía:** El menú de editar y eliminar quedaba fuera de la pantalla.
- **Causa:** El concepto pedía todo el ancho de la tabla.
- **Qué cambió:** El concepto se parte en varias líneas, en la tabla y en el resumen por categoría. (`ba007d7`)
- **Cómo se comprobó:** En la app a 768, 1024, 1100 y 1280, con nombres de 120 letras.

### En el teléfono el nombre de cada costo salía cortado en Tiempo
- **Qué se veía:** Se leía solo el principio del nombre, y en un teléfono no hay forma de ver el resto.
- **Causa:** El texto estaba limitado a una línea.
- **Qué cambió:** El nombre completo ocupa las líneas que necesite. (`f3f8021`)
- **Cómo se comprobó:** En la app a 320 y 360 con nombres largos.

### Al registrar el primer activo en la configuración inicial salían dos avisos
- **Qué se veía:** La misma felicitación aparecía dos veces antes de volver a la guía.
- **Causa:** Avisaban el guardado y también la revisión que hace la pantalla al cargar.
- **Qué cambió:** Avisa solo el guardado y regresa a la guía una vez. (`38c7ae5`)
- **Cómo se comprobó:** En la app con una clínica en configuración inicial, un aviso y regreso a /setup.

### A 320 en inglés el monto mensual se salía de su tarjeta
- **Qué se veía:** El texto $1,600.00/month cruzaba el borde.
- **Causa:** El monto y la palabra no se podían separar en dos líneas.
- **Qué cambió:** Puede bajar de línea antes de la diagonal. (`14efc67`)
- **Cómo se comprobó:** En la app a 320 en inglés y en español.

### La rueda del ratón cambiaba los números de la ventana de tiempo
- **Qué se veía:** Al bajar por la ventana con el cursor sobre un campo, 20 pasaba a 18, 7.5 a 5.5, 80 a 78 y 85250 a 85248, sin que la persona lo notara.
- **Causa:** El navegador cambia el número del campo activo cuando gira la rueda.
- **Qué cambió:** El campo deja de estar activo y la ventana baja con normalidad. (`d2b1130`)
- **Cómo se comprobó:** En la app, girando la rueda sobre los cuatro campos, ninguno cambia.

### Al abrir las ventanas el teclado seguía en la página de atrás
- **Qué se veía:** Quien usa el teclado tenía que recorrer la página de atrás para llegar al formulario, y al cerrar perdía su lugar.
- **Causa:** La ventana compartida no toma el teclado al abrir ni lo devuelve al cerrar.
- **Qué cambió:** Las ventanas de activos, costos y tiempo usan la pieza que ya existe para eso en Servicios. (`d1005f6`)
- **Cómo se comprobó:** En la app, el primer tabulador cae en el primer campo y Escape regresa al botón, en las tres ventanas.

### Ordenar los costos por categoría daba un orden sin sentido
- **Qué se veía:** Salían Equipo, Seguros, Mantenimiento, Renta.
- **Causa:** Ordenaba por el código oculto en inglés y no por el nombre que se lee.
- **Qué cambió:** Cada renglón lleva el nombre que se lee y se ordena por él. (`59d9c99`)
- **Cómo se comprobó:** En la app: Equipo, Mantenimiento, Renta, Salarios, Seguros, Servicios.

### Con la sesión terminada se leía Unauthorized
- **Qué se veía:** Al guardar salía esa palabra en inglés, sin decir qué hacer.
- **Causa:** El texto viene en inglés de la revisión de la clínica y las rutas lo pasaban tal cual.
- **Qué cambió:** Dice Sesión expirada. Por favor inicia sesión nuevamente. El bloqueo no cambia, solo el texto. Otras rutas de costos ya usan la misma pieza. (`08b49d2`)
- **Cómo se comprobó:** Tres pruebas que fallaban antes. En la app el formulario sigue abierto con lo escrito y al entrar de nuevo se guarda.

### Sin permiso se leía You do not have permission: assets.create
- **Qué se veía:** Si la dueña le quitaba el permiso a alguien con la pantalla abierta, al guardar salía ese texto en inglés con un código.
- **Causa:** El texto viene en inglés de la revisión de permisos y las rutas lo pasaban tal cual.
- **Qué cambió:** Dice No tienes permiso para acceder a esta función, al guardar activos, costos fijos y tiempo. El bloqueo no cambia, solo el texto. Al eliminar todavía sale en inglés, porque ese texto es de un archivo compartido. (`f855838`)
- **Cómo se comprobó:** Cinco pruebas que fallaban antes. En la app con administrador y recepcionista, en los dos idiomas. El formulario sigue abierto con lo escrito.

### A quien ya no pertenece a la clínica le salía Clinic access denied
- **Qué se veía:** Una persona dada de baja con la pantalla abierta leía ese texto en inglés al guardar.
- **Causa:** Solo se traducía el aviso de sesión terminada.
- **Qué cambió:** Lee el mismo aviso de falta de permiso, en su idioma. El bloqueo no cambia, solo el texto. (`a120204`)
- **Cómo se comprobó:** Prueba que fallaba antes. No se dio de baja a nadie en la app, porque las cuentas son compartidas.

### Costos fijos: guardar sin categoría ya lleva a la persona hasta ese campo
- **Qué se veía:** En el teléfono, con el teclado abierto, al guardar un costo fijo sin categoría no pasaba nada a la vista. El mensaje Elige una categoría salía arriba, fuera de la parte visible de la ventana, y el selector no se marcaba en rojo.
- **Causa:** Al fallar el guardado la ventana lleva el teclado al primer campo que falta, pero el de la categoría no tenía un lugar al que ir. Concepto y monto sí lo tienen.
- **Qué cambió:** El campo de categoría recibe el teclado igual que los demás, así que la ventana sube hasta él, con el borde rojo y su mensaje. Si la lista de categorías todavía se está leyendo, el teclado va al campo completo. (`ac37ae67`)
- **Cómo se comprobó:** Prueba escrita antes en app/fixed-costs/components/FixedCostFormModal.test.tsx: 2 fallaban y 1 pasaba, después las 3 en verde. En la app, poniendo el teclado a mano en ese botón a 360 por 420, la parte visible va de 154 a 283 y el mensaje queda entre 245 y 265, cuando antes estaba entre menos 17 y 3. A 360 por 560 en oscuro la parte visible va de 168 a 423 y el mensaje queda entre 260 y 280. No salió ninguna petición.

### Activos y Costos fijos: una categoría larga queda dentro de su campo
- **Qué se veía:** Al editar un registro con una categoría larga, el texto se salía por arriba y por abajo del campo. Con una sola palabra larga se salía por la derecha y toda la ventana se deslizaba de lado.
- **Causa:** El botón del selector tiene un alto fijo y no parte las palabras largas.
- **Qué cambió:** En las dos ventanas el campo crece hacia abajo y parte la palabra si hace falta. Un nombre corto conserva los 44 px. De la propuesta dejé fuera whitespace-normal porque no cambia nada. (`bd40a832`)
- **Cómo se comprobó:** Clases puestas a mano en la app: Costos fijos a 320, 360, 768 y a 360 en oscuro, Activos a 1024 y 1280. El texto queda dentro con 8 px de aire, la flecha también, y la ventana ya no se desliza de lado (antes medía 641 en una pantalla de 320). Las pruebas de las dos ventanas pasan.

### Costos fijos: el desglose por categoría ya no parte palabras comunes a 1024
- **Qué se veía:** En una laptop de 1024 de ancho, palabras como Educación, Publicidad, Mantenimiento y Seguros salían partidas en dos renglones.
- **Causa:** El nombre y el importe compartían siempre el mismo renglón, y a ese ancho la tarjeta es muy angosta.
- **Qué cambió:** Cuando no caben juntos, el importe baja al renglón de abajo, alineado a la derecha, y el nombre se lee entero. (`f51f66c8`)
- **Cómo se comprobó:** Clases puestas a mano en la app a 1024 en español, a 1024 en inglés y oscuro, a 1080, 1280 y 360. Ninguna palabra común se parte, los importes quedan a la derecha y nada se sale. Solo se parte una palabra única que no cabe ni sola.

### Costos fijos: sin nada que desglosar ya no sale una tarjeta vacía
- **Qué se veía:** Sin costos fijos ni activos salía una tarjeta que solo decía Desglose por categoría. En el teléfono quedaba arriba del mensaje que invita a agregar el primer costo.
- **Causa:** La tarjeta se pintaba siempre, sin mirar si había algo que repartir.
- **Qué cambió:** La tarjeta no sale mientras el total es cero, y en el teléfono tampoco queda su hueco. (`234a2195`)
- **Cómo se comprobó:** Prueba escrita antes en CategoryBreakdownCard.test.tsx: 3 fallaban y 1 pasaba, después las 4 en verde. En la app, con las respuestas cambiadas en el navegador, a 360 la lista sube de 736 a 650 y a 1280 se queda en 355.

### Activos y Costos fijos: cada menú de tres puntos dice de qué renglón es
- **Qué se veía:** Con un lector de pantalla todos los menús se llamaban Acciones, sin decir de qué activo o de qué costo eran.
- **Causa:** Las dos páginas le daban el mismo nombre fijo a todos los botones.
- **Qué cambió:** Cada uno dice su renglón, por ejemplo Acciones: Compresor. Es el mismo formato que ya usan Servicios y Gastos. (`350d8255`)
- **Cómo se comprobó:** Pruebas escritas antes en app/assets/page.test.tsx y app/fixed-costs/page.test.tsx: 4 fallaban y después las 4 en verde.

### Tiempo: la ventana ya no promete que los días laborales se actualizan solos
- **Qué se veía:** Ajustar Configuración decía que el sistema actualizaría automáticamente los días laborales según la actividad. En realidad se quedan como estaban hasta tocar Actualizar Patrón y guardar.
- **Causa:** Los textos prometían algo que el código no hace. Los días encontrados se guardan con la configuración y nadie los vuelve a calcular.
- **Qué cambió:** Cambié las dos claves en los dos idiomas: Usar los días que encontramos, y Si tus días cambian, toca Actualizar Patrón y guarda. Otras dos líneas de la misma ventana también decían automáticamente, y ahora dicen Usando los días que encontramos, y Usando los días que encontramos en tus tratamientos. La ayuda que nombra Actualizar Patrón solo sale para quien tiene ese botón, porque hay roles que no lo ven. (`faa1f5f1`)
- **Cómo se comprobó:** Busqué las claves en todo el código: solo las usa esa ventana y ningún otro archivo de textos las reemplaza. La prueba nueva de WorkingDaysSelector.test.tsx sobre quién ve la ayuda fallaba antes y pasa después.

### Tiempo: el teclado se queda en los botones que vuelven a leer
- **Qué se veía:** Al tocar con el teclado Actualizar Patrón, el teclado se iba al principio de la página. Con el botón Actualizar de arriba pasaba igual, y no venía en la lista.
- **Causa:** El botón se desactivaba mientras buscaba. El navegador le quita el teclado a un botón desactivado y no se lo devuelve.
- **Qué cambió:** Los dos botones conservan el teclado, se ven apagados mientras esperan y no hacen nada si se tocan otra vez. (`ac163231`)
- **Cómo se comprobó:** En la app de hoy, con respuestas demoradas 300 ms, el teclado quedaba en el cuerpo de la página en los dos casos. Las pruebas nuevas de WorkingDaysSelector.test.tsx y app/time/page.test.tsx fallan con el botón de antes y pasan con el de ahora. También comprueban que dos toques seguidos hacen una sola lectura. El commit 69328ee5 solo quita un nombre sin usar de esa prueba.

### Tiempo: dice que faltan los costos fijos cuando el costo por minuto es cero
- **Qué se veía:** Sin costos fijos ni activos, Tiempo enseñaba $0.00 por minuto y $0.00 por hora sin ninguna explicación.
- **Causa:** La página ya sabía que el total era cero, pero no lo decía en ningún lado.
- **Qué cambió:** Encima de esas cifras sale Faltan tus costos fijos. Agrégalos para saber cuánto te cuesta cada minuto. Solo aparece cuando el total es cero y se conoce. Si el rol no puede ver los costos, o no se pudieron leer, sigue el aviso que ya existía. Ninguna clave encajaba, así que agregué time.fixed_costs_missing en los dos idiomas. (`e49b2c58`)
- **Cómo se comprobó:** Prueba escrita antes en app/time/page.test.tsx: fallaba y ahora pasa. Otra comprueba que no sale cuando hay costos ni cuando no se conocen. En la app puse el texto final a mano a 1280 en inglés y a 360 en oscuro y español: ocupa dos renglones dentro de la tarjeta y se lee bien.

### Tiempo: guardar manda solo lo que la persona cambió, aunque los datos se hayan actualizado detrás
- **Qué se veía:** Hoy no se podía ver, porque Tiempo no volvía a leer sola. Con el arreglo de volver a la pestaña habría empezado a pasar: si otro aparato cambiaba los días del mes mientras la ventana estaba abierta, al guardar se mandaban también los días viejos y se deshacía ese cambio.
- **Causa:** La ventana comparaba lo escrito con la configuración del momento, no con la que enseñó al abrirse.
- **Qué cambió:** Compara con la que tenía al abrirse, así que solo viaja lo que la persona tocó. Va antes que el arreglo de la lectura para que ningún commit tenga ese problema. (`65239c23`)
- **Cómo se comprobó:** Prueba escrita antes en TimeSettingsDialog.test.tsx. La persona cambia solo las horas a 7.5 y, detrás, los días pasan de 22 a 20 y la productividad de 80 a 75. Antes mandaba también 22 días y 80 de productividad. Ahora manda solo las horas, y lo escrito sigue en la ventana.

### Tiempo: se vuelve a leer al regresar a la pestaña
- **Qué se veía:** Con Tiempo abierto, si desde otro aparato la renta subía de $18,500.00 a $35,000.00, al volver seguía en $4.24 por minuto y $35,850.50 de costos fijos. Servicios ya calculaba con $6.20.
- **Causa:** Tiempo leía una sola vez por clínica. Las otras pantallas de costos vuelven a leer al regresar.
- **Qué cambió:** hooks/use-time-settings.ts vuelve a leer al regresar, con 5 segundos de pausa desde la última lectura. No lee con la pestaña oculta, ni mientras se guarda algo, ni si la lectura anterior no ha terminado. Las cifras siguen en pantalla, no aparece ninguna carga y un fallo no cambia nada. Una lectura lenta que empezó antes de guardar ya no regresa la configuración vieja. Lo que devuelve el hook es lo mismo y usa useApi solo con execute y post. Es una opción nueva, refreshOnReturn, y solo la pide Tiempo. En el tablero la dejé apagada porque la ventana de la meta mensual (components/dashboard/BreakEvenProgress.tsx, líneas 65 a 70) llena su campo otra vez cuando la meta cambia, y borraría lo que se está escribiendo. El commit d8d8bbe3 solo aclara esto en un comentario y cambia un nombre interno. (`c8d44e0c`)
- **Cómo se comprobó:** 8 pruebas nuevas en hooks/use-time-settings.test.ts con el reloj controlado, 5 de ellas fallaban antes. Con la renta en $35,000.00 pasa a $52,350.50 y $6.20 por minuto. A los 4,999 ms no lee y a los 5,000 sí. Quité cada protección una por una y siempre falló al menos una prueba. Otra prueba comprueba que la página pide la opción. En la aplicación, con Tiempo abierto en otra pestaña, se borró un costo fijo de $4,000.00, y al volver a ella el minuto pasó solo de $5.21 a $4.79.

### Tiempo: la categoría se llama Alquiler, igual que en Costos fijos
- **Qué se veía:** Un costo antiguo salía como Renta y otro nuevo de la misma categoría salía como Alquiler.
- **Causa:** Tiempo traducía por su cuenta el código guardado. Costos fijos usa el nombre de la categoría compartida.
- **Qué cambió:** El desglose de Tiempo usa la misma función que Costos fijos, categoryNamer. La página pide las categorías junto con las otras lecturas. (`8396aa6d`)
- **Cómo se comprobó:** Prueba escrita antes en app/time/page.test.tsx con un costo guardado como rent y otro como Alquiler: fallaba y ahora los dos dicen Alquiler, y una categoría propia conserva su nombre. En la app leí los datos reales de la clínica de prueba: la categoría compartida rent se llama Alquiler y el costo de la renta está guardado como rent.

## Gastos

### "Variación vs. plan" comparaba años de gastos con un solo mes
- **Qué se veía:** con el filtro "Todo el tiempo", la tarjeta decía en rojo que la clínica iba $33,749 por encima del plan. En realidad iba $25,042.19 por debajo.
- **Causa:** sin fechas elegidas, la ruta sumaba los gastos de todos los meses y los comparaba con los costos fijos de un mes.
- **Qué cambió:** el plan cubre los mismos días que los gastos: desde el mes del primer gasto hasta hoy, en la fecha de la clínica.
- **Cómo se comprobó:** tres pruebas nuevas, dos fallaban antes. En la aplicación, "Todo el tiempo" da lo mismo que elegir del 1 de octubre a hoy.

### Los meses que crea un gasto recurrente perdían su costo fijo
- **Qué se veía:** se ligaba "Renta" con su costo fijo, y los meses siguientes, creados solos, aparecían sin vínculo.
- **Causa:** el trabajo diario se escribió antes de que existiera ese vínculo y nadie lo agregó.
- **Qué cambió:** cada mes creado conserva el costo fijo, igual que ya conservaba la campaña y el insumo. **Vive en `convex/recurringExpenses.ts`, así que necesita desplegar Convex.**
- **Cómo se comprobó:** prueba que fallaba y, en la aplicación, un gasto del 31 de octubre creó el del 30 de noviembre con su costo fijo. Correr el trabajo tres veces lo creó una sola.

### Ligar un insumo al corregir una compra dejaba las existencias mal para siempre
- **Qué se veía:** se registraba una compra sin insumo y después se le ponía "Anestesia, 2 cajas". Entraban 100 cartuchos. Al borrar ese gasto los 100 se quedaban, y el aviso de borrado no los mencionaba.
- **Causa:** el gasto guardaba la marca "movió existencias" solo al crearse. Al agregar el insumo después, la marca seguía en falso.
- **Qué cambió:** una misma pregunta, "¿esta compra está en las existencias?", la responden la ruta y el aviso. Ya no depende solo de la marca (`3a27dbb`).
- **Cómo se comprobó:** cinco pruebas, dos fallaban antes. Los meses que crea un gasto recurrente siguen sin mover existencias.

### Una compra que el servidor dejaba a la mitad quedaba así para siempre
- **Qué se veía:** con la base de datos sin responder un instante, el gasto quedaba guardado sin sumar las existencias ni crear el equipo. Al tocar Guardar otra vez, la aplicación decía que ya estaba y no completaba lo que faltaba.
- **Causa:** el gasto se guardaba primero, y repetirlo encontraba el gasto y terminaba ahí.
- **Qué cambió:** el gasto se guarda al último. El equipo lleva un identificador que sale del gasto, y el insumo recuerda en `last_stock_expense_id` la última compra que se le sumó. Así, repetir completa lo que falta y nunca suma dos veces (`9a5d5b0`).
- **Cómo se comprobó:** cuatro pruebas que cortan cada escritura por turno, repiten la compra y revisan que quede un gasto, un equipo y las existencias correctas. También con dos toques a la vez.

### Corregir la fecha o la frecuencia de un gasto recurrente podía saltarse meses o crear meses viejos
- **Qué se veía:** se movía a mano la fecha de un mes ya creado y el siguiente se corría con él. Un gasto anual corregido de enero a marzo seguía cobrando en enero. Uno marcado por error como mensual, al pasarlo a anual, se saltaba un año.
- **Causa:** la siguiente fecha se calculaba desde la última copia creada, aunque la persona la hubiera movido.
- **Qué cambió:** con la misma frecuencia manda la fecha que ya estaba pendiente. Un anual mueve sus próximos años lo mismo que se movió su fecha, y uno que cambia de frecuencia sigue en el primer aniversario. Un recurrente antiguo sin fecha pendiente ya no crea de golpe todos sus meses pasados (`5a5afa6`).
- **Cómo se comprobó:** ocho pruebas, cinco fallaban antes, con cambios de año y meses cortos.

### Un año escrito sin el siglo inflaba el plan de "Todo el tiempo"
- **Qué se veía:** con un gasto antiguo fechado en el año 0026, el plan sumaba dos mil años de costos fijos.
- **Causa:** el plan empezaba en la fecha del primer gasto, fuera la que fuera.
- **Qué cambió:** se ignoran las fechas que no son de este siglo. El formulario ya no deja escribirlas (`c974585`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### Guardar un dato regresaba los demás a lo que había antes
- **Qué se veía:** la asistente corregía desde su teléfono una compra de guantes, de 2 a 3 cajas y de $379.80 a $569.70. La doctora tenía los gastos abiertos en la laptop, abría el mismo gasto y escribía solo el proveedor. Al guardar, el gasto volvía a 2 cajas y $379.80, y las existencias bajaban de 340 a 240. Nadie se enteraba.
- **Causa:** la ventana mandaba todos los datos con lo que se leyó al abrir la página, no solo lo que se escribió. Pasaba en gastos, activos, costos fijos, insumos y tiempo de trabajo.
- **Qué cambió:** cada ventana manda solo lo que la persona cambió, y las rutas de activos, costos fijos e insumos aceptan un cambio suelto sin exigir los demás datos (`7d9bca6`). Los servicios ya lo hacían, menos con el nombre.
- **Cómo se comprobó:** en la aplicación, con las dos ventanas a la vez. Quedaron las dos correcciones: 3 cajas, $569.70, el proveedor "Depósito Dental" y 340 piezas en existencia. La ventana de la doctora mandó solo el proveedor.

### Los gastos recurrentes se registraban un día antes
- **Qué se veía:** una renta del día 24 aparecía el 23 por la tarde. Una del día 1 aparecía el último día del mes anterior.
- **Causa:** el trabajo diario corre a las 18:05 de México, y usaba la fecha del servidor, que a esa hora ya es la de mañana.
- **Qué cambió:** usa la fecha del consultorio (`b91a4a3`). Con el horario de hoy cada gasto se crea el mismo día por la tarde. Para que salga en la madrugada hay que cambiar una línea de `vercel.json`, anotada para el orquestador.
- **Cómo se comprobó:** las dos pruebas de la ruta ponen el reloj en el 23 por la tarde. Fallaban antes.

### Borrar una compra dejaba mal las existencias si la caja había cambiado
- **Qué se veía:** había 40 guantes y se compraron 2 cajas de 50, quedaron 140. Después la caja pasó a traer 100. Al borrar esa compra el insumo quedaba en 0 y salía "Sin stock". Lo correcto es 40.
- **Causa:** el gasto no recordaba cuántas porciones había sumado, y al borrarlo se usaban las de hoy.
- **Qué cambió:** cada compra guarda las porciones por caja del día en que se hizo (`a42c634`). Las compras anteriores a este cambio siguen con la cuenta de hoy.
- **Cómo se comprobó:** prueba que compra tres cajas, cambia la caja, corrige a dos y borra. Fallaba antes.

### Corregir una compra por error y regresarla inventaba existencias
- **Qué se veía:** se compraban 2 cajas de 10 y se usaban 15, quedaban 5. Si alguien ponía 1 caja por error y luego regresaba a 2, el insumo quedaba en 10. También al elegir otro insumo por error y volver al correcto.
- **Causa:** la resta se detenía en cero, y lo que no se pudo restar se olvidaba.
- **Qué cambió:** la compra recuerda, por cada insumo, cuántas porciones traía su caja y lo que no pudo regresar, y lo descuenta al sumar otra vez (`0b0024c`, `cfb7230d`). El primer arreglo no servía con datos reales, porque Convex cambia los guiones de un identificador cuando se usa como nombre de un dato. Lo vio el revisor de datos y el segundo lo corrige, también si la caja cambió de tamaño entre medio.
- **Cómo se comprobó:** pruebas con identificadores reales: menos cajas, otro insumo, ningún insumo y otra caja. Fallaban antes. En la aplicación, una compra de 2 cajas de 50 llevó las existencias de 40 a 140, corregida a una quedó en 90, borrada en 40, y al elegir otro insumo por error y regresar todo volvió a su lugar.

### Los meses de un gasto recurrente que se borró no se podían repetir
- **Qué se veía:** se borraba el gasto recurrente original, y sus meses decían "para cambiar la repetición edita el gasto marcado como recurrente", que ya no existía.
- **Causa:** cada mes creado apuntaba al original para siempre, aunque ya no estuviera.
- **Qué cambió:** cuando el original no existe, el formulario deja repetir desde ese mes. Sigue después de los meses que ya hay, y no toca las existencias (`6acb6e9`).
- **Cómo se comprobó:** tres pruebas que fallaban antes.

### La siguiente fecha de un gasto recurrente corregido se saltaba un pago
- **Qué se veía:** un seguro anual del 10 de mayo de 2025, corregido al 28 de abril de 2026, se saltaba 2027. Uno marcado como semanal por error y pasado a mensual el 8 de abril se saltaba el pago del 10.
- **Causa:** al cambiar el año o la frecuencia, la cuenta partía de la fecha pendiente anterior y no de la fecha del gasto.
- **Qué cambió:** cuando cambia el año o se pasa a mensual o anual, la siguiente fecha sale del propio gasto (`9652e7e`).
- **Cómo se comprobó:** pruebas de los dos casos, que fallaban. Las que ya existían siguen pasando.

### Un gasto dictado a Lara se guardaba en la clínica de otra pestaña
- **Qué se veía:** con dos clínicas abiertas en dos pestañas, lo que se le dictaba a Lara en la primera se guardaba en la segunda.
- **Causa:** Lara dice la clínica dentro del mensaje, y la ruta solo miraba la dirección. Sin ella tomaba la última que se abrió.
- **Qué cambió:** la ruta usa la clínica que viene en el mensaje (`120a4a0`).
- **Cómo se comprobó:** dos pruebas que fallaban antes.

### Comprar materiales encendía una alerta roja de presupuesto
- **Qué se veía:** se registraba una compra con el tipo "Materiales" y contaba como costo fijo del mes. La tarjeta decía que la clínica iba por encima del plan.
- **Causa:** la casilla "Gasto variable" empieza apagada, y elegir el tipo no la movía.
- **Qué cambió:** al elegir Materiales, Laboratorio o Insumos dentales, o al elegir un insumo, la casilla se enciende sola. La persona la puede cambiar (`5013cca`). Los gastos ya guardados no cambian.
- **Cómo se comprobó:** pruebas de los cinco tipos y del insumo, que fallaban antes.

### El campo de cajas enseñaba un número que el formulario ya no tenía
- **Qué se veía:** en un gasto de 3 cajas se elegía "No actualizar inventario" y luego otra vez el insumo. El campo decía 3 y al guardar pedía escribir cuántas cajas.
- **Causa:** al vaciarlo, el formulario volvía a enseñar el valor con que se abrió.
- **Qué cambió:** el campo queda vacío de verdad (`5013cca`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### El total y las gráficas no seguían a la búsqueda
- **Qué se veía:** se buscaba "Telmex", la lista enseñaba 3 gastos y la tarjeta de arriba seguía sumando todos.
- **Causa:** los filtros sí llegaban a las tarjetas, y la búsqueda solo a la lista.
- **Qué cambió:** el total, los recurrentes y las gráficas salen de los gastos que se ven. La comparación con el plan sigue usando todos los del periodo (`3a87e94`).
- **Cómo se comprobó:** prueba de la cuenta por categoría y por mes. La ruta y la pantalla usan la misma función.

### Elegir categoría y subcategoría dejaba la lista vacía
- **Qué se veía:** se elegía "Mantenimiento" y la lista de subcategorías ofrecía las 25 de todas las categorías. "Mantenimiento" con "Gas" nunca encuentra nada.
- **Causa:** el filtro no miraba la categoría elegida.
- **Qué cambió:** solo se ofrecen las de esa categoría, y al cambiarla se quita la que ya no corresponde (`7e9de33`).
- **Cómo se comprobó:** pruebas nuevas del filtro.

### Tres detalles más
- **Qué se veía:** los meses que crea un gasto recurrente copiaban el número de factura del primero. "Vincular a costo fijo" prometía comparar presupuesto contra lo real, y no existe esa comparación. Con la aplicación en inglés, las alertas nombraban las categorías de insumos en español.
- **Causa:** una copia de más en el trabajo diario, un texto viejo, y una traducción que solo conocía las claves.
- **Qué cambió:** el número de factura queda vacío (`67542de`, **necesita desplegar Convex**), el texto dice lo que hace (`eba22ec`) y las alertas usan los mismos nombres que Insumos (`167dfb4`).
- **Cómo se comprobó:** prueba del número de factura que fallaba. Los otros dos se leyeron en pantalla.

### Una fecha que no existe dejaba la pantalla de Gastos sin abrir para toda la clínica
- **Qué se veía:** si un gasto se guardaba con la fecha "24/12/2026", "ayer" o "2026-13-45", desde ese momento Gastos enseñaba "Application error" en inglés, sin menú ni lista, a cualquier persona de la clínica. El gasto ya no se podía corregir ni borrar. Con "2026-02-31" la lista decía 3 de marzo y la gráfica febrero. El formulario no manda esas fechas, pero podían llegar por Lara o por un respaldo.
- **Causa:** la regla solo miraba la forma del texto y no si el día existe, y al dibujar una fecha rota la página entera se caía.
- **Qué cambió:** las rutas rechazan un día que no está en el calendario, con un mensaje claro, también en la fecha de compra de un activo. Si ya hay uno guardado, la pantalla abre, lo enseña tal como está escrito y deja corregirlo (`e0f5d874`).
- **Cómo se comprobó:** pruebas de las rutas y de la pantalla con las cuatro fechas, que fallaban antes.

### Marcar como recurrente un mes de la renta podía dejar la renta repetida dos veces
- **Qué se veía:** si una petición marcaba como recurrente uno de los meses que crea la propia renta, quedaban dos series que se repetían a la vez.
- **Causa:** el arreglo que deja continuar los meses de un recurrente borrado no miraba si el original seguía ahí.
- **Qué cambió:** un mes solo se vuelve independiente cuando su original ya no existe (`fe0f36c6`).
- **Cómo se comprobó:** prueba nueva que fallaba, con el original todavía guardado. El caso del original borrado ya tenía la suya.

### Se aceptaba una compra a medias y se contestaba que todo había salido bien
- **Qué se veía:** una petición con "crear activo" sin nombre ni años contestaba bien y el activo nunca nacía. Con un insumo sin cantidad, el inventario no se movía. Con "se repite" sin cada cuánto, el gasto no se repetía nunca. El formulario ya lo revisa, así que solo pasaba con Lara u otro programa.
- **Causa:** las reglas de esas parejas de datos estaban en el formulario y no en la ruta.
- **Qué cambió:** la ruta usa las mismas reglas y contesta qué falta. También pone un tope de un millón de cajas, porque una cantidad absurda dejaba el inventario en cero al borrar la compra (`d8d16f17`).
- **Cómo se comprobó:** pruebas de los tres casos y del tope, que fallaban antes.


### Con la sesión terminada, un gasto o una categoría contestaban en inglés
- **Qué se veía:** la persona dejaba Gastos abierto, su sesión se terminaba, y al guardar leía "Unauthorized".
- **Causa:** esa respuesta sale de una pieza compartida que contesta en inglés, y estas dos la enseñaban como llegaba.
- **Qué cambió:** dice que la sesión terminó y que hay que volver a entrar (`2d17be67`).
- **Cómo se comprobó:** pruebas del guardado y de la ruta, que fallaban antes. En la aplicación, a 360 y a 1280 y con la sesión vencida, registrar, corregir y eliminar un gasto, y crear, renombrar y eliminar una categoría dicen "Sesión expirada. Por favor inicia sesión nuevamente.". La ventana conserva lo escrito, y al volver a entrar se guardó una sola vez.

### Un gasto recurrente de antes decía que se repite y nunca se repetía
- **Qué se veía:** una renta marcada como recurrente cuando la frecuencia todavía no existía. La ventana enseña "Se repite, Mensual, día 15". Se corregía el monto, se guardaba bien, y ningún mes se creaba.
- **Causa:** la ventana rellena sola la frecuencia y el día. Al guardar solo lo que cambió, comparaba con lo que ella misma había puesto y no con lo guardado, que estaba vacío.
- **Qué cambió:** compara con lo guardado, así que la frecuencia viaja y la repetición arranca (`5eea0f6e`). Laralis no toca por su cuenta los gastos que nadie abre.
- **Cómo se comprobó:** lo encontró el revisor de datos. Prueba de la pantalla completa, que fallaba.

### Dos meses de una renta borrada podían repetirse a la vez
- **Qué se veía:** se borraba la renta original y se marcaba diciembre para que siguiera repitiéndose. Noviembre también ofrecía repetirse. Si alguien lo marcaba quedaban dos rentas de $18,500 en cada mes que sigue.
- **Causa:** los meses seguían apuntando a la renta borrada, y ninguno sabía que otro ya la había reemplazado.
- **Qué cambió:** el mes que empieza a repetirse adopta a los demás, y su siguiente fecha sale del último mes que ya existe (`47f415b8`).
- **Cómo se comprobó:** pruebas de los dos casos, corriendo el trabajo diario día por día. Fallaban antes. En la aplicación, un mes de una renta borrada volvió a repetirse con su siguiente fecha en enero y sin crear otro diciembre.

### Un gasto se guardaba y la ventana seguía abierta varios segundos
- **Qué se veía:** el gasto quedaba guardado en medio segundo, pero sin aviso y con la ventana abierta hasta que se volvía a leer la lista, 9 segundos con mala señal. Si esa lectura fallaba salía "Gasto guardado correctamente" y debajo "Aún no hay gastos", con el total en $0.00.
- **Causa:** el aviso y el cierre esperaban a la lista, y nadie miraba si la lectura había fallado.
- **Qué cambió:** se avisa y se cierra en cuanto contesta el guardado, con el gasto ya en su lugar de la lista. La lectura sigue detrás y, si falla, una línea dice que lo que se ve puede estar atrasado, con un botón para intentar de nuevo. Sin conexión, el aviso lo dice (`66ba4825`).
- **Cómo se comprobó:** trece pruebas del guardado, siete fallaban antes.

### El filtro de categorías salía vacío cuando no se pudieron leer
- **Qué se veía:** se abría el filtro Categoría y no había nada que elegir, sin explicación.
- **Causa:** la lista vacía y la lista que falló se veían igual.
- **Qué cambió:** dice que no se pudieron cargar y deja intentarlo otra vez (`b24ea59e`).
- **Cómo se comprobó:** prueba nueva que fallaba.

### Los menús de dos gastos sin descripción se llamaban igual
- **Qué se veía:** quien escucha la pantalla oía "Acciones: Sin descripción" en cada gasto guardado sin descripción, y no había forma de saber cuál iba a editar o a borrar.
- **Causa:** el nombre del menú solo miraba la descripción, que es opcional.
- **Qué cambió:** sin descripción, el menú lleva el proveedor, y sin proveedor la categoría. Es el mismo nombre que ya usaba la pregunta antes de borrar (`a41c3eec`).
- **Cómo se comprobó:** prueba nueva con los tres casos, dos fallaban antes. En la aplicación, tres gastos sin descripción se llaman "Acciones: Proveedor Textos SA", "Acciones: Servicios" y "Acciones: Marketing", a 360 y a 1280.

### Un gasto mensual del día 31 se quedaba para siempre en el 28
- **Qué se veía:** Un gasto que se repite cada mes el día 31 pasaba al 28 en febrero, y desde ahí todos los meses siguientes salían con día 28.
- **Causa:** La tarea diaria calculaba cada fecha a partir de la anterior, así que el día elegido se perdía en el primer mes corto.
- **Qué cambió:** Cada fecha sale del día que eligió la persona y solo se recorta en los meses que no lo tienen. Está en convex/recurringExpenses.ts, así que no llega a producción hasta publicar Convex. (`0ab302e`)
- **Cómo se comprobó:** 7 pruebas nuevas. En la app, un gasto del día 31 creó los meses siguientes con días 31, 30, 31 y 30.

### Corregir un gasto recurrente volvía a crear meses que ya existían
- **Qué se veía:** Con un gasto mensual del 15 de agosto ya al día, cambiar solo la descripción hacía que la tarea diaria creara otra vez cuatro meses. Quedaban 9 gastos en lugar de 5.
- **Causa:** Cada edición recalculaba la siguiente fecha desde la fecha original del gasto, sin mirar los meses ya creados.
- **Qué cambió:** La siguiente fecha solo cambia si cambia la repetición, y siempre queda después del último mes creado. Antes de este arreglo moví la parte de Convex de las rutas a app/api/expenses/expense-records.ts sin cambiar su comportamiento (9125a5a), porque los archivos pasaban del límite de líneas. (`3820cdb`)
- **Cómo se comprobó:** En la app, después de cambiar la descripción la siguiente fecha sigue en 2027-01-15, la tarea crea 0 gastos y hay 5. Al pasar al día 5 queda en 2027-01-05. También con pruebas de la ruta.

### El primer mes de un gasto de fin de mes se saltaba
- **Qué se veía:** Un gasto mensual del 31 de enero quedaba programado para el 31 de marzo y febrero nunca se creaba. Uno anual del 29 de febrero de 2024 quedaba para el 1 de marzo de 2025.
- **Causa:** La ruta sumaba un mes a la fecha y los días sobrantes pasaban al mes siguiente.
- **Qué cambió:** La ruta usa la misma regla que la tarea diaria. (`3820cdb`)
- **Cómo se comprobó:** 31 de enero da 28 de febrero, 30 de enero da 28 de febrero, 31 de agosto da 30 de septiembre y 29 de febrero de 2024 da 28 de febrero de 2025. En pruebas y por la ruta.

### Una persona sin permiso podía lanzar la tarea de gastos recurrentes
- **Qué se veía:** Una cuenta que solo puede mirar recibía una respuesta correcta y la tarea corría. Si se pedía una clínica inexistente, corría la clínica propia.
- **Causa:** La opción de lanzarla a mano no revisaba el permiso de crear gastos ni que la clínica resuelta fuera la pedida.
- **Qué cambió:** Pide el permiso de crear gastos y rechaza una clínica a la que la persona no tiene acceso. (`87f7683`)
- **Cómo se comprobó:** 4 pruebas nuevas. En la app los dos casos responden ahora 403.

### Un gasto podía cambiar las existencias de otra clínica
- **Qué se veía:** Al mandar el identificador de un insumo de otra clínica, el gasto se guardaba y las existencias de esa otra clínica cambiaban.
- **Causa:** La ruta no revisaba a qué clínica pertenecen el insumo, el costo fijo y la campaña.
- **Qué cambió:** Los tres se buscan dentro de la clínica del gasto. Si no están, no se guarda y se explica por qué. (`ef87b13`)
- **Cómo se comprobó:** Reproducido antes con dos clínicas de prueba. Ahora responde 400 con "Ese insumo ya no está en esta clínica. Elige otro o quita el vínculo." y las existencias ajenas no se mueven. También con pruebas.

### Corregir una compra dejaba mal las existencias del insumo
- **Qué se veía:** Con 40 guantes, comprar 2 cajas de 100 deja 240. Si ya solo quedan 70 y la persona corrige la compra a 3 cajas, deben quedar 170. La cuenta anterior dejaba 300.
- **Causa:** Se quitaba toda la compra anterior sin bajar de cero y luego se sumaba la nueva, así que reaparecían las piezas ya usadas.
- **Qué cambió:** Solo se suma o se resta la diferencia. Las existencias se cuentan en porciones, igual que en la pantalla de Insumos. (`425d401`)
- **Cómo se comprobó:** En pruebas y en la app: 70 más una caja da 170, cambiar la compra a otro insumo mueve las porciones, y quitar el insumo o borrar el gasto las devuelve. La cuenta está escrita como ejemplo en el código y en la prueba.

### Corregir solo el precio no cambiaba el último precio de compra del insumo
- **Qué se veía:** Una compra de 3 cajas corregida a 600.00 seguía mostrando 133.33 por caja como último precio, en lugar de 200.00.
- **Causa:** El último precio solo se guardaba cuando cambiaban la cantidad o el insumo.
- **Qué cambió:** El último precio se lee otra vez de la compra más reciente cuando cambia lo comprado o lo pagado, y también al borrar el gasto. (`425d401`)
- **Cómo se comprobó:** En la app, al corregir el monto a 600.00 el insumo pasa a 200.00 por caja. También con pruebas.

### El equipo creado desde un gasto valía cero en Activos
- **Qué se veía:** Un equipo de 12,000.00 a 5 años registrado como gasto no sumaba a la inversión ni a la depreciación, y bajaba a 32 el promedio de meses.
- **Causa:** El gasto guardaba el precio y la vida del equipo con otros nombres que la pantalla de Activos no leía.
- **Qué cambió:** Se guardan los mismos campos que guarda Activos, y también los anteriores por si algo los lee. (`944cb40`)
- **Cómo se comprobó:** En la app la depreciación mensual pasa de 2,100.00 a 2,300.00 (12,000 entre 60 meses son 200) y la inversión de 114,000.00 a 126,000.00.

### El formulario rechazaba las categorías creadas por la clínica
- **Qué se veía:** Al elegir una categoría propia, por ejemplo Fletes y mensajería, el gasto no se guardaba.
- **Causa:** La ruta solo conocía las categorías que trae la app.
- **Qué cambió:** Acepta también las de la clínica. Si la categoría ya no existe lo dice. (`03d362c`)
- **Cómo se comprobó:** En la app se guarda con su categoría (201). Una inventada responde "Esa categoría ya no existe. Elige otra." También con pruebas.

### Al filtrar desaparecían gastos
- **Qué se veía:** Al filtrar por recurrentes o por compras que movieron existencias no salían los gastos que no tenían esa marca guardada. Los gastos del mismo día salían sin orden fijo y la lista se cortaba en 3,000.
- **Causa:** El filtro comparaba con falso y a esos registros les faltaba el dato. Al crear un gasto tampoco se guardaba la marca auto_processed, que es la falta 13 del archivo de pendientes de Convex.
- **Qué cambió:** La falta del dato cuenta como no, el más reciente va primero, los montos se comparan en centavos exactos, el límite sube a 10,000 y cada gasto nuevo guarda la marca. (`4e541dc`)
- **Cómo se comprobó:** 4 pruebas nuevas y la lista en la app con los mismos filtros.

### Las gráficas no coincidían con la lista filtrada
- **Qué se veía:** Con un filtro puesto, la lista mostraba unos gastos y las gráficas por categoría y por mes sumaban otros.
- **Causa:** Las gráficas solo leían las fechas y no los demás filtros.
- **Qué cambió:** Usan los mismos filtros que la lista. (`9b65e1b`)
- **Cómo se comprobó:** Con 5 juegos de filtros coinciden la cantidad y el total. El plan de diciembre da 33,750.50 y el de los días 1 a 23 da 25,040.69, igual que a mano. 3 pruebas nuevas.

### Los avisos fallaban en precios, insumos y fin de mes
- **Qué se veía:** El aviso de cambio de precio nunca salía, el contador de insumos bajos se quedaba en 5, los textos estaban solo en español, el mes se cortaba con la hora universal y en modo oscuro las tarjetas se veían claras.
- **Causa:** Comparaba con un campo que no existe, recortaba la lista antes de contar y usaba fechas universales.
- **Qué cambió:** Compara el precio del catálogo con el de la última compra, cuenta todos los insumos bajos, usa el mes de la clínica y traduce los mensajes. Sin gastos ya no sale el aviso de 100% por debajo. (`fe67379`)
- **Cómo se comprobó:** Guantes de 189.90 a 237.38 muestra +25%. Visto en claro, en oscuro y en los dos idiomas. 4 pruebas nuevas.

### Quitar el insumo, el costo fijo o la campaña de un gasto no hacía nada
- **Qué se veía:** La persona quitaba el vínculo, la app decía que se había guardado y el gasto seguía igual, con las existencias sin devolver.
- **Causa:** El formulario mandaba el campo vacío como si no existiera.
- **Qué cambió:** Lo que la persona quita se manda como vacío y se borra. (`6009aa5`)
- **Cómo se comprobó:** En la app, al quitar los tres vínculos quedan vacíos en la base y las existencias regresan. Pruebas nuevas del envío.

### Opciones del formulario con palabras internas e incompletas
- **Qué se veía:** Se leía "Renta del consultorio (rent)", solo se ofrecían 200 insumos y una persona en inglés veía las categorías en español.
- **Causa:** Las opciones se armaban con el valor guardado y pedían una lista cortada.
- **Qué cambió:** Se muestran los nombres en el idioma de la persona y todas las opciones. La búsqueda de la categoría usa la misma lista que el formulario (239ecca, sin cambio visible). (`bc6fdde`)
- **Cómo se comprobó:** Opciones leídas en pantalla a 1280 en español y a 360 en inglés.

### El formulario cambiaba lo escrito y guardaba gastos a medias
- **Qué se veía:** 0.50 se veía como .50 y 0.05 se volvía 5. Un año escrito 26 se guardaba como 0026. Un insumo sin cantidad o un equipo sin datos se omitían sin avisar.
- **Causa:** El campo convertía el número en cada tecla y las reglas no revisaban esos casos.
- **Qué cambió:** Se conserva lo que la persona escribe, se convierte al guardar y cada falta se dice junto a su campo. El día de repetición solo aparece en la mensual, porque en las demás no hacía nada. (`8548dc8`)
- **Cómo se comprobó:** Tecleado y pegado real de "$1,234.50", que se guarda como 123450 centavos, a 360 y a 1280. Los años 26 y 20266 ya no se guardan. Pruebas nuevas del formulario y de las reglas.

### Los errores al guardar salían en inglés o sin explicar
- **Qué se veía:** Cuando el servidor rechazaba un gasto, la persona leía un texto técnico en inglés.
- **Causa:** Las rutas respondían con mensajes fijos y la pantalla los mostraba tal cual.
- **Qué cambió:** Las rutas explican el motivo en el idioma de la persona. Ante un fallo inesperado la pantalla muestra su propio texto. (`d7eea75`)
- **Cómo se comprobó:** Con respuestas 500 de tres tipos se lee "No se pudo eliminar el gasto." y "No se pudo actualizar el gasto."

### Con textos largos no se veían el monto ni el menú
- **Qué se veía:** Un concepto de 200 caracteres estiraba la tabla a 2749 px dentro de una caja de 940, y en el teléfono no se sabía qué gasto era recurrente.
- **Causa:** Las celdas no permitían partir ni recortar el texto.
- **Qué cambió:** Los textos largos se recortan o bajan de línea, el teléfono muestra la marca Recurrente y el menú de cada fila dice a qué gasto pertenece. (`61cfceb`)
- **Cómo se comprobó:** La tabla mide 940 en su caja de 940. Con montos de 9,999,999.99 nada se corta.

### El filtro por monto buscaba cantidades equivocadas
- **Qué se veía:** Al escribir 19.99 se pedían 100, 1900, 1989.9999 y 1998.9999 centavos, una vez por tecla. Además "Todo el tiempo" escondía los gastos con fecha de los próximos días.
- **Causa:** Multiplicaba sin redondear y buscaba en cada tecla. El periodo terminaba hoy.
- **Qué cambió:** Busca una sola vez, al terminar de escribir, con centavos exactos. "Todo el tiempo" ya no pone fecha final. (`797f232`)
- **Cómo se comprobó:** Una sola petición con 1999. Con "Todo el tiempo" volvieron a salir los 6 movimientos, antes se veían 5.

### Botones, contador y ventana de borrar en inglés o con claves internas
- **Qué se veía:** Una persona en español leía "Cancel" y junto a la tabla salía expenses.expenses.title. Había 3 tarjetas en una cuadrícula de 4.
- **Causa:** Faltaba pasar los textos a las ventanas compartidas y la clave estaba repetida.
- **Qué cambió:** Todos los textos salen en el idioma de la persona, la ventana de borrar dice qué gasto es y las tarjetas ocupan el ancho. (`07bea55`)
- **Cómo se comprobó:** Visto en español y en inglés a 360 y a 1280. Son los dos errores que venían confirmados en la lista.

### La pantalla mostraba ceros cuando no había podido cargar
- **Qué se veía:** Si fallaba la carga se leía "$0.00", "0 movimientos", "Plan sin configurar" y "Aún no hay gastos", sin ningún aviso.
- **Causa:** Un fallo se trataba igual que una lista vacía.
- **Qué cambió:** Se dice que no se pudieron cargar los gastos, con un botón para reintentar. Mientras llegan los datos se ven marcadores de carga. (`f5fba81`)
- **Cómo se comprobó:** Con la red cortada y con respuestas de 4 segundos en 4G lento, a 360 y a 1280, nunca aparecen esos ceros.

### Los gastos de un filtro aparecían bajo otro
- **Qué se veía:** Al elegir Servicios y enseguida Mantenimiento con internet lento, bajo Mantenimiento aparecía la Renta de 18,500.00.
- **Causa:** La respuesta atrasada del primer filtro reemplazaba a la del segundo.
- **Qué cambió:** Cada respuesta se queda con su filtro y la atrasada ya no se muestra. (`f5fba81`)
- **Cómo se comprobó:** Reproducido retrasando la primera respuesta. Pruebas nuevas del hook.

### No se entendía a dónde iba un gasto guardado fuera de los filtros
- **Qué se veía:** Con un filtro puesto, el gasto nuevo no aparecía y parecía que no se había guardado. Buscar papeleria sin acento tampoco encontraba Papelería.
- **Causa:** El aviso no miraba los filtros y la búsqueda comparaba letra por letra.
- **Qué cambió:** El aviso dice que los filtros lo esconden y ofrece quitarlos. La búsqueda ignora acentos y mira concepto, proveedor y categoría. (`f5fba81`)
- **Cómo se comprobó:** En la app a 360 y a 1280.

### La ventana de borrar anunciaba un cambio de existencias que no ocurría
- **Qué se veía:** Al borrar un mes creado por la tarea diaria se avisaba que bajarían las existencias, y no bajaban.
- **Causa:** El aviso solo miraba si el gasto tenía insumo, no si lo había sumado.
- **Qué cambió:** Solo se avisa cuando ese gasto sí sumó existencias. (`da8b524`)
- **Cómo se comprobó:** En la app con un gasto original y con uno creado por la tarea.

### En una tableta no se veía el monto de los gastos
- **Qué se veía:** A 768 de ancho el monto quedaba cortado detrás del menú de la fila. A 1024 la columna del monto quedaba oculta por completo.
- **Causa:** La tabla medía 742 y 915 px dentro de una caja de 684.
- **Qué cambió:** La categoría y la marca de recurrente se muestran bajo el concepto hasta que hay ancho para sus columnas. (`3fcda1a`)
- **Cómo se comprobó:** Con 305 gastos, 0 de 50 montos ocultos a 768, 844x390, 1024 y 1280. A 320, 360 y 390 tampoco hay desborde.

### El botón de guardar quedaba fuera de la pantalla
- **Qué se veía:** En un teléfono acostado de 844x390, y en uno de 320x568, el botón de guardar quedaba debajo del borde y no se podía tocar.
- **Causa:** La ventana compartida recorta el pie cuando el formulario es más alto que la pantalla.
- **Qué cambió:** Solo se desliza el formulario y el pie queda fijo. (`82cd644`)
- **Cómo se comprobó:** El botón queda entre 302 y 346 px a 844x390, entre 448 y 492 a 320x568 y entre 620 y 664 a 360x740.

### La dueña veía Acceso Denegado por un fallo de red
- **Qué se veía:** Si fallaba la lectura de permisos, la dueña leía que no tenía permiso para ver Gastos.
- **Causa:** No poder leer los permisos se trataba igual que no tenerlos.
- **Qué cambió:** Si no se pudieron leer, la pantalla se muestra y el servidor sigue decidiendo. Quien no tiene permiso lo sigue viendo negado. (`be1512b`)
- **Cómo se comprobó:** Con la petición cortada a 1280 y con error 500 a 360 la página funciona. Admin y viewer siguen viendo el aviso.

### Quien no tiene acceso veía un error de carga antes del aviso
- **Qué se veía:** Una cuenta sin permiso leía durante unos 350 ms que no se pudieron cargar los gastos, y después que no tiene permiso.
- **Causa:** El rechazo del servidor llegaba antes que la lista de permisos.
- **Qué cambió:** El error de carga espera a saber los permisos. (`1b59dd5`)
- **Cómo se comprobó:** Medido cuadro por cuadro, ya no aparece.

### Faltaban acentos en el filtro de fechas
- **Qué se veía:** Decía Ultimos 7 dias.
- **Causa:** El texto en español estaba escrito sin acentos.
- **Qué cambió:** Últimos 7 días, Últimos 30 días y Últimos 90 días. (`d11f9f2`)
- **Cómo se comprobó:** Visto en la pantalla.

### La rueda del ratón cambiaba el monto
- **Qué se veía:** Al bajar por el formulario con la rueda, 1250.50 se volvía 1250.47, el día 10 pasaba a 7 y la vida de 5 años a 2, sin que nadie lo notara.
- **Causa:** El navegador cambia el número del campo activo cuando la rueda gira encima.
- **Qué cambió:** El campo se suelta al girar la rueda y conserva lo escrito. (`29c7bc3`)
- **Cómo se comprobó:** En la app a 1280 y con una prueba nueva.

### Con mala señal se guardaba dos veces el mismo gasto
- **Qué se veía:** El servidor guardaba, la respuesta se perdía, la persona volvía a pulsar guardar y quedaban 2 gastos de 500.00 y 200 guantes en lugar de 100.
- **Causa:** El segundo intento llegaba como un gasto nuevo.
- **Qué cambió:** El formulario manda un identificador que se repite solo mientras el mismo contenido no tuvo respuesta, y el servidor devuelve el gasto que ya tiene. Nunca escribe sobre un gasto de otra clínica. (`06a8048`)
- **Cómo se comprobó:** Cortando la respuesta después de guardar, a 360 y a 1280, queda 1 gasto y 100 guantes. 3 pruebas nuevas.

### Después de un fallo la lista mostraba gastos ya borrados
- **Qué se veía:** Si se perdía la respuesta de un borrado, la pantalla seguía con "Total gastado $50.00" y el servidor ya no tenía ninguno.
- **Causa:** Al fallar no se volvía a leer la lista.
- **Qué cambió:** Después de cualquier fallo se vuelve a leer. (`edf2cab`)
- **Cómo se comprobó:** En la app queda en 0 movimientos. Prueba nueva.

### El teclado se quedaba detrás de las ventanas
- **Qué se veía:** Al abrir el formulario con Enter, Tab recorría los filtros y los 50 menús de la tabla que estaban tapados.
- **Causa:** La ventana compartida cancela el paso del teclado a su interior.
- **Qué cambió:** El teclado entra al formulario y vuelve al botón que lo abrió, con la misma pieza que ya usaba Servicios. (`4c949bc`)
- **Cómo se comprobó:** A 1280 y a 360: Tab va a fecha, monto y concepto, y Escape regresa a "Registrar gasto" o al menú de la fila.

### Un vínculo que ya no está en las listas se veía vacío
- **Qué se veía:** Si el insumo, el costo fijo o la campaña del gasto ya no estaban en la lista, aparecían tres casillas en blanco.
- **Causa:** La lista no tenía esa opción y no había texto para ese caso.
- **Qué cambió:** Dice "Se conserva como estaba". (`8bb1db6`)
- **Cómo se comprobó:** En los dos idiomas, y al guardar el vínculo se conserva. Prueba nueva.

### El formulario no ofrecía insumos ni costos fijos si no se leían los permisos
- **Qué se veía:** Con la lectura de permisos fallida, las dos listas solo tenían la opción de no vincular.
- **Causa:** Esas listas seguían usando la regla vieja de permisos.
- **Qué cambió:** Usan la misma regla que la pantalla. (`38384fd`)
- **Cómo se comprobó:** Con la petición cortada pasan de 1 opción a 4 costos fijos y 5 insumos, contando la opción de no vincular.

### Un guardado lento cerraba el siguiente formulario
- **Qué se veía:** Con internet lento la persona cerraba la ventana mientras se guardaba, empezaba otro gasto, y al llegar la respuesta del primero se cerraba el segundo y se perdía lo escrito.
- **Causa:** La respuesta cerraba la ventana que estuviera abierta, sin mirar si era la suya.
- **Qué cambió:** Cada guardado solo cierra su propia ventana, con la pieza que ya usan Activos y Costos fijos. (`907f976`)
- **Cómo se comprobó:** Con respuestas de 7 segundos, a 360 y a 1280, el segundo formulario sigue abierto con "200" y "Segundo", y se guardan los dos. También al editar.

### Las ventanas se vaciaban mientras se cerraban
- **Qué se veía:** Al cancelar una edición se veía por un momento el formulario vacío con la opción de crear un activo. La ventana de borrar perdía su texto y en inglés mostraba Procesando.
- **Causa:** El gasto elegido se borraba de la memoria antes de terminar el cierre.
- **Qué cambió:** El gasto se conserva hasta que la ventana termina de cerrarse, y la confirmación solo actúa una vez. (`61d963e`)
- **Cómo se comprobó:** Medido cuadro por cuadro. Cancelar a medias y volver a abrir muestra siempre los datos correctos, y el doble clic en eliminar manda un solo borrado.

### Mensajes de depuración en las rutas de gastos
- **Qué se veía:** El registro del servidor se llenaba con avisos internos en cada gasto.
- **Causa:** Quedaron de una revisión anterior.
- **Qué cambió:** Se quitaron 8. Los dos de la tarea diaria se quedan porque sirven para saber si corrió. (`d3e7e47`)
- **Cómo se comprobó:** Búsqueda en los archivos y pruebas de las rutas.

### Una alerta de existencias bajas escribía el nombre del insumo una letra por renglón
- **Qué se veía:** En Gastos desde el teléfono, si el insumo y su categoría eran palabras largas, la categoría ocupaba toda la fila, se salía de la tarjeta y el nombre quedaba con una letra por renglón.
- **Causa:** La etiqueta de la categoría no podía encoger ni partirse, y el nombre cedía todo su espacio.
- **Qué cambió:** La etiqueta ocupa como máximo la mitad de la fila y su texto se parte. Si el insumo no tiene categoría ya no aparece una etiqueta vacía. En los cambios de precio, los montos dejan siempre lugar al nombre. (`7ec05596`)
- **Cómo se comprobó:** En el navegador de 320 a 1280, en claro y en oscuro. A 320 la fila pasó de 1,638 a 158 de alto y se leen el nombre y la categoría. También con precios de siete cifras.

### El campo Vincular a costo fijo salía cortado
- **Qué se veía:** En Registrar gasto, desde 640 de ancho, el campo decía Sin vinculación a y unos puntos, sin forma de leer el resto.
- **Causa:** El texto que trae la aplicación era más largo que el campo.
- **Qué cambió:** Ahora dice Sin costo fijo, y en inglés No fixed cost. Los dos idiomas dicen lo mismo. (`0fa067d5`)
- **Cómo se comprobó:** En el navegador, en español y en inglés, a nueve anchos. Ningún texto sale cortado.

### Gastos seguía como si no hubiera categorías y guardaba Otros sin decirlo
- **Qué se veía:** Si las categorías no se podían leer, Registrar gasto enseñaba Elige una categoría con la lista vacía, y al guardar mandaba Otros. Tampoco avisaba cuando fallaban las listas de costos fijos o de insumos. Al editar, el campo de la categoría salía vacío.
- **Causa:** El formulario no leía el error de cada lista, y solo agregaba a las opciones la categoría que el gasto ya tenía, no la que traía elegida.
- **Qué cambió:** El campo enseña siempre la categoría que se va a guardar. Cada lista que no llegó lo dice junto a su campo, con el botón Intentar de nuevo. (`f96ba176`)
- **Cómo se comprobó:** Ocho pruebas que fallaban antes. En el navegador, en español a 1280 y en inglés a 360 en oscuro, con falla del servidor, con la petición cortada y con respuesta tardía. El campo dice Otros, sale el aviso, al intentar de nuevo aparecen las 8 opciones y se guarda la misma categoría. Con las tres listas fallando a la vez, de 320 a 1280, los avisos quedan dentro de su lugar.

### Gastos podía ofrecer campañas de otra clínica y callaba si no se pudieron leer
- **Qué se veía:** Con otra pestaña abierta en otra clínica, el campo Campaña de marketing ofrecía campañas ajenas, que el servidor rechazaba al guardar. Si la lista fallaba no había ningún aviso, y también se pedía para quien no tiene acceso a campañas.
- **Causa:** La petición no decía de qué clínica se querían las campañas ni revisaba el permiso de la persona.
- **Qué cambió:** El formulario pide las campañas de la clínica abierta y solo si la persona las puede ver. Si no se pudieron leer lo dice, con el botón Intentar de nuevo. (`45a9c9dd`)
- **Cómo se comprobó:** Cuatro pruebas que fallaban antes. En el navegador, en español a 360 en oscuro y en inglés a 1280, sale el aviso, al intentar de nuevo aparece Primavera (Facebook) y se guarda. Una persona sin acceso no las pide y no ve ningún aviso. No se cambió ningún dato guardado.

### En Gastos, el navegador contestaba los números y las fechas equivocadas
- **Qué se veía:** Con -5 en el monto, o 0, -1 o 1.5 en el día de repetición, salía un globo del navegador, muchas veces en inglés, que se iba solo y no dejaba ningún mensaje en el campo. Lo mismo pasaba con fechas fuera de rango.
- **Causa:** Los campos llevaban límites que el navegador revisa antes que el formulario.
- **Qué cambió:** Se quitaron esos límites y contesta Laralis junto al campo, como en las otras pantallas. El teléfono conserva el teclado de números y la rueda del ratón no cambia el monto. (`20456d1e`)
- **Cómo se comprobó:** Cinco pruebas que fallaban antes. En el navegador, en español a 360 y en inglés a 1280, -5 y 0 dicen El monto debe ser mayor a 0. El día 0, -1, 1.5 y 32 dicen Escribe un día entre 1 y 31. Los años 1999, 2100 y 0026 dicen Revisa la fecha, sobre todo el año. No se manda nada y no sale ningún globo. Pegar $1,234.50 deja 1234.50. Además se guardó un gasto de prueba en el servidor real de esta máquina, se leyó bien y se borró.

### En inglés, Gastos hablaba de varias clínicas y llamaba de tres formas a un gasto
- **Qué se veía:** Decía que controla los gastos de todas tus clínicas aunque solo enseña una, y a los gastos los llamaba entries, transactions y movements.
- **Causa:** Los textos en inglés no siguieron los cambios del español.
- **Qué cambió:** El subtítulo dice lo mismo que en español, el botón dice Register expense y en toda la pantalla se usa solo la palabra expense. (`b7ae5461`)
- **Cómo se comprobó:** Leído en el navegador en inglés a 320, 360, 430, 768 y 1280. Los dos idiomas tienen los mismos 210 textos de Gastos.

### Gastos llamaba Renta a la categoría que Costos fijos llama Alquiler
- **Qué se veía:** En Vincular a costo fijo, un costo antiguo salía como Renta del consultorio (Renta) y uno nuevo de la misma categoría como fa1 bodega (Alquiler).
- **Causa:** Gastos traducía por su cuenta el nombre guardado, en lugar de usar el nombre de la categoría.
- **Qué cambió:** Usa la misma función que la pantalla de Costos fijos, así que los dos dicen Alquiler, y en inglés Rent. (`e73cdf4f`)
- **Cómo se comprobó:** Dos pruebas que fallaban antes. En el navegador, en español a 360 y en inglés a 1280. Si la persona no puede leer esas categorías, se usa la traducción de siempre y no sale ningún aviso.

### Los nombres largos no se leían completos en el formulario de gastos
- **Qué se veía:** Con un nombre largo de categoría, subcategoría, campaña, insumo o costo fijo solo se veía el primer renglón, y la flecha del campo se encogía hasta 5.
- **Causa:** El campo cortaba el texto a un renglón y tenía un alto fijo.
- **Qué cambió:** El campo crece y enseña el nombre completo. Es la misma pieza que usa la ventana de Insumo. En un commit aparte (5495a144) se quitaron dos nombres que ya no se usaban en las pruebas. (`578b706c`)
- **Cómo se comprobó:** En el navegador a 320, 360, 430, 768 y 1280. El campo mide de 58 a 98 de alto según el nombre, la flecha conserva su tamaño, nada se desliza de lado y los nombres cortos siguen en 44. Al final se llenó el formulario completo en español a 360 en oscuro y en inglés a 1280, se guardó, se editó y se mandó lo correcto.

## En varias pantallas de costos

### Los nombres y las notas no tenían límite, y con uno larguísimo no se podía eliminar
- **Qué se veía:** se pegaba por error un texto de 5,000 letras en el nombre de un activo, se guardaba, y la ventana de eliminar medía más que la pantalla. En el teléfono no se alcanzaba ni Eliminar ni Cancelar.
- **Causa:** esos campos solo pedían no estar vacíos.
- **Qué cambió:** los nombres y conceptos aceptan hasta 200 letras, los textos cortos hasta 500 y las notas hasta 5,000, con un mensaje junto al campo (`d8d16f17`, `87887647`). Que la ventana de confirmar se pueda recorrer es de la zona base-visual.
- **Cómo se comprobó:** pruebas de cada campo y de cada ruta, que fallaban antes.

### Las rutas tomaban como número lo que no lo es
- **Qué se veía:** nada en las pantallas, que siempre mandan números. Con otro programa, "true" se guardaba como $1.00, una lista vacía como $0.00, y una meta mensual escrita con letras borraba la que había. Un cuerpo vacío daba error 500 o contestaba que se había guardado.
- **Causa:** la conversión a número de JavaScript acepta casi cualquier cosa.
- **Qué cambió:** solo se aceptan números o textos que son un número. Lo demás se rechaza con un mensaje en el idioma de la persona y no cambia lo guardado (`d8d16f17`).
- **Cómo se comprobó:** pruebas de activos, costos fijos, insumos, servicios, gastos y tiempo.

### El recuadro de "Acceso Denegado" salía pegado a los bordes
- **Qué se veía:** en Costos fijos, Tiempo, Servicios y Gastos, quien no tiene permiso veía el recuadro pegado a la orilla de la pantalla.
- **Causa:** esas cuatro pantallas lo dibujaban fuera de su margen.
- **Qué cambió:** tiene el margen de su pantalla, como en Activos e Insumos (`8885579b`).
- **Cómo se comprobó:** en la aplicación, con cuentas sin permiso en Costos fijos, Tiempo, Gastos, Activos e Insumos: el recuadro deja entre 16 y 32 puntos de margen a 360 y a 1280 de ancho.

### Tres cambios que solo se habrían visto al juntar las ocho ramas
- **Qué se veía:** nada todavía. Con las piezas nuevas de otras zonas, el botón del filtro de precios habría perdido el signo de pesos, y Tiempo habría dicho que los costos no se pudieron cargar a quien simplemente no tiene permiso para verlos.
- **Causa:** el filtro nuevo pone el signo solo cuando se le dice que es dinero, y las lecturas nuevas entregan traducida la respuesta de "sin permiso", que Tiempo reconocía por la palabra en inglés.
- **Qué cambió:** los filtros de dinero de Servicios, Insumos y Gastos lo dicen, y Tiempo reconoce las dos respuestas (`93db5c64`, `831eaa03`, `4db9ecce`). La categoría larga de Activos, Costos fijos, Servicios, Insumos y Gastos se sigue leyendo completa cuando el selector nuevo la recorte (`99953aaa`, `e263b85e`).
- **Cómo se comprobó:** las mismas pruebas pasan en esta rama y en una copia con las ocho juntas. Sin el cambio fallaban en la copia.

### La guía de configuración se llevaba a la persona a media tarea
- **Qué se veía:** en una clínica nueva, con el sillón ya registrado, se volvía a Activos desde la guía para agregar el compresor. La pantalla se cerraba sola y decía "¡Perfecto! Continuemos con el siguiente paso". Con un equipo de menos, el costo por minuto salía bajo. También pasaba que un guardado lento regresaba a la guía a quien ya estaba escribiendo en otra pantalla, y se perdía lo escrito.
- **Causa:** Activos revisaba al abrir si el paso estaba cumplido y se iba por su cuenta. Las cinco pantallas regresaban a la guía al guardar, sin mirar si la persona seguía ahí.
- **Qué cambió:** solo se regresa después de guardar, y solo si la pantalla sigue abierta. Es la misma pieza para Activos, Costos fijos, Tiempo, Insumos y Servicios (`d5a4deff`, `de0a7e29`, `da9996c6`).
- **Cómo se comprobó:** pruebas con el guardado lento y con un equipo ya registrado. En la aplicación, después de guardar el primer activo se vuelve a la guía (1 de 5 pasos listos), la guía ya no se lleva a quien regresa a Activos por otro equipo, y quien se va antes de que conteste el guardado se queda en su pantalla nueva.

### Cambiar una categoría sin permiso contestaba en inglés
- **Qué se veía:** si a alguien le quitaban el permiso de un tipo de categorías mientras tenía la ventana abierta, el aviso decía "Forbidden".
- **Causa:** la ruta comprueba dos veces, el tipo que se pide y el tipo real de la categoría. La segunda usaba el texto en inglés de otra zona.
- **Qué cambió:** las dos contestan con el mismo texto traducido (`951b5de8`).
- **Cómo se comprobó:** la prueba de los permisos ahora también mira el texto, y fallaba. En la aplicación, a una cuenta de administrador, que cambia insumos y no gastos, la ruta le contesta "No tienes permiso para acceder a esta función" en su idioma cuando pide cambiar una categoría de gastos, y la categoría no cambia.

### El segundo toque de un doble toque repetía la acción o contestaba la pregunta
- **Qué se veía:** en el teléfono, a 360 de ancho y con 100 ms entre un toque y otro, "Agregar 1 insumo" dejaba el insumo dos veces en la receta y su costo contado dos veces. El bote de basura quitaba dos insumos. "Agregar Uno" dos veces no dejaba ningún renglón nuevo. Una categoría y un insumo se eliminaban sin que nadie leyera la pregunta.
- **Causa:** lo que aparece con el primer toque queda justo debajo del dedo y recibe el segundo.
- **Qué cambió:** lo que acaba de aparecer no responde a toques durante medio segundo. Con el teclado sí responde (`4b2f2e8d`).
- **Cómo se comprobó:** pruebas de la receta, de Agregar Múltiples, de las categorías y de eliminar un insumo. En la aplicación, a 360 x 740 y con 110 a 140 ms entre un toque y otro: "Agregar 1 insumo" deja uno solo, aun cuando los dos toques caen en el mismo botón. El bote de basura quita un renglón y el que sube a su lugar se queda. "Agregar Uno" deja un renglón nuevo. La categoría y el insumo siguen guardados después del doble toque y solo se eliminan al contestar la pregunta un segundo después.

### El mensaje de un campo mal llenado quedaba debajo de la parte visible
- **Qué se veía:** en un teléfono de 360 x 640, al guardar un gasto con el día de repetición equivocado, la ventana bajaba hasta el campo y "Escribe un día entre 1 y 31" quedaba entre 507 y 527. La parte visible terminaba en 503.
- **Causa:** el navegador lleva a la vista el campo y no cuenta el mensaje que va debajo.
- **Qué cambió:** en las ventanas de costos, el campo pide ese espacio de más al acomodarse (`dd64a680`).
- **Cómo se comprobó:** medido en la aplicación con el campo fuera de la vista al tocar Guardar. A 360 x 640 el mensaje queda entre 340 y 360 y la parte visible termina en 503. A 360 x 740, entre 395 y 415, y termina en 603. A 1366 x 650, entre 329 y 349, y termina en 532. También se ve completo cuando el campo estaba pegado al borde de abajo, y en Activos, Insumos y Tiempo a 360 x 640.

### El aviso de una falla seguía ahí después de corregir el campo
- **Qué se veía:** en la receta del asistente se agregaba un insumo sin conexión y salía "No hay conexión" en rojo. Se corregía el nombre y el aviso seguía ahí. Siguiente no avanzaba y nada decía que faltaba tocar Agregar. Pasaba igual en el paso del horario, al crear una categoría y al cambiarle el nombre.
- **Causa:** el aviso solo se quitaba al volver a enviar.
- **Qué cambió:** se quita en cuanto la persona escribe (`767e1de5`).
- **Cómo se comprobó:** pruebas nuevas. En la aplicación, a 360 x 740, una letra quita el aviso en el insumo, en los tres campos del horario y en la categoría, nueva o con otro nombre.

### Al volver de otra aplicación, la siguiente tecla borraba lo que estaba a medio escribir
- **Qué se veía:** en Tiempo se escribía "7." en las horas, se iba a otra aplicación a ver un mensaje, se regresaba y se escribía "5". Quedaban 5 horas en lugar de 7.5, y el minuto salía en $7.47 en lugar de $4.98. En Costos fijos, de "Renta del" quedaba solo " consultorio".
- **Causa:** un campo selecciona lo que tiene cuando recibe el teclado, y al regresar a la aplicación lo recibe otra vez.
- **Qué cambió:** las ventanas de costos recuerdan en qué campo se quedó la persona, y ese no se vuelve a seleccionar (`767e1de5`). El arreglo de fondo va en dos archivos de base-visual, anotados en "Errores en archivos de otra zona".
- **Cómo se comprobó:** prueba nueva. En la aplicación, cambiando de pestaña de verdad, "7." y "5" dan 7.5, y "Renta del" y " consultorio" dan "Renta del consultorio". Al llegar con Tab el número se sigue seleccionando.

## Los cinco usos reales

Se repitieron el 24 de diciembre sobre una versión de producción con el código final. La clínica de prueba trabaja 26 días de 8 horas al 75%, que son 9,360 minutos, con $46,800.00 de costos fijos y un sillón que se desgasta $2,000.00 al mes. Son $5.21 por minuto.

1. **Editar un servicio que ya existía, con descuento puesto, a 360 de ancho.** "Resina QA" vale $2,500.00 y con 10% el paciente paga $2,250.00. Se guardó sin tocar nada y el registro quedó idéntico, con su motivo, su recargo y sus tres insumos. Al cambiar solo el nombre, solo cambió el nombre. Al regresarlo quedó como al principio. Escribir $9,999 y cancelar no cambió nada.
2. **Subir el precio de un insumo que usan tres servicios.** La anestesia pasó de $45.00 a $54.00. La endodoncia, que lleva dos, pasó de $955.20 a $973.20, la limpieza de $304.45 a $313.45 y la resina de $442.60 a $451.60. Son las mismas cifras que a mano. Ningún precio se movió, y al regresarla a $45.00 los tres costos volvieron a ser los de antes.
3. **Pegar una cantidad copiada de una hoja de cálculo.** "$3,250.50" queda en 3250.50, también con espacios, con tabulador o con salto de línea, y se guardó como $3,250.50. Lo mismo en gastos, insumos, activos, la meta de Tiempo y el precio de un servicio.
4. **Borrar un costo fijo.** Al borrar "Servicios QA" ($4,000.00) el total bajó de $48,800.00 a $44,800.00 y el minuto de $5.21 a $4.79. Bajaron los costos de los tres servicios, por ejemplo la endodoncia de $955.20 a $904.80, y ningún precio se movió.
5. **Gasto recurrente desde un teléfono de 360 de ancho.** "Internet del consultorio", $1,499.50, cada mes. Se guardó con doble toque y quedó uno solo, con la fecha de México. Para cancelarlo se quitó "Es un gasto recurrente". El gasto de diciembre se conserva, y tres corridas del trabajo diario no crearon otro. Uno que empezó en octubre y sigue activo sí recibió noviembre y diciembre, una vez cada uno.

También se vieron las seis pantallas a 360 y a 1280 con nombres de más de 130 letras y cantidades de un centavo a más de doce millones. Nada se corta ni obliga a moverse de lado. En Gastos, el renglón, el total, el número de movimientos y el orden son correctos en el mismo momento de crear, corregir o borrar, también con un filtro puesto. Las gráficas y las alertas se actualizan al terminar su propia lectura.

## Decisiones para Ismael

Son casos con dos formas defendibles de trabajar. No se cambió ninguna. Los números son inventados.

### 1. Cuánto recargo se propone al crear un servicio
Cuando la doctora crea un servicio, la app ya trae escrito un porcentaje que se suma al costo. El formulario normal propone 30% y el asistente rápido propone 60%. Un servicio que cuesta $500 sale en $650 por un camino y en $800 por el otro, con los mismos datos.
- **Opción A:** 60% en los dos. Es lo que hoy propone el asistente rápido.
- **Opción B:** 30% en los dos. Protege menos: si algo del costo se quedó sin capturar, el consultorio puede perder.
- **Opción C:** 40% en los dos, que es la utilidad de la hoja de cálculo del consultorio.
- **Recomiendo C**, porque es el número con el que la doctora ya trabajaba. La persona lo puede cambiar siempre.

### 2. Redondear el precio
La hoja de cálculo redondea el precio al múltiplo de $50 más cercano. El asistente rápido hace lo mismo y deja escoger otro redondeo. El formulario normal guarda los centavos exactos. Un costo de $343.20 con 40% da $480.48 en el formulario y $500 en el asistente.
- **Opción A:** que el formulario proponga el precio ya redondeado a $50 y deje escribir otro.
- **Opción B:** dejarlo como está, con centavos exactos en el formulario.
- **Recomiendo A**, porque nadie cobra $480.48 en caja y así los dos caminos dan el mismo precio.

### 3. Activos que ya terminaron su vida útil
Un sillón de $60,000 que dura 5 años suma $1,000 al mes a los costos fijos. Al sexto año sigue sumando $1,000, aunque ya se pagó.
- **Opción A:** que deje de sumar al cumplir su vida. El costo por minuto baja de golpe ese mes.
- **Opción B:** que siga sumando. El precio incluye así lo que se va ahorrando para reponerlo.
- **Recomiendo B con un aviso en la pantalla de activos**, del tipo "ya cumplió su vida útil, revisa si lo sigues usando". Un consultorio que deja de cobrar el desgaste no junta para el siguiente sillón.

### 4. Una pregunta sobre permisos
Se le hace a Ismael aparte, fuera de este repositorio.

### 5. Consultorio sin activos
La guía de configuración pide registrar al menos un activo antes del primer tratamiento. La ruta que guarda el tratamiento solo pide un costo por minuto. Un consultorio que renta todo el equipo se queda detenido en la guía.
- **Opción A:** permitir "no tengo equipo propio" y seguir.
- **Opción B:** exigir siempre un activo.
- **Recomiendo A.** La cuenta sale bien con cero depreciación.

### 6. Compra que se repite cada mes
Un gasto recurrente ligado a un insumo ("2 cajas de guantes cada mes") sube el inventario la primera vez. Los meses siguientes se registra el gasto y el inventario se queda igual.
- **Opción A:** que cada mes sume también las cajas.
- **Opción B:** que sume solo cuando la persona confirme que llegaron.
- **Recomiendo B.** El pago puede ser automático y la caja llegar una semana después.

### 7. Redondear al más cercano o siempre hacia arriba
El asistente rápido redondea al múltiplo más cercano, igual que la hoja. Con un recargo chico el precio puede quedar abajo del costo. Un servicio que cuesta $113.00 con 10% da $124.30 exactos. Con múltiplos de $50, el más cercano es $100.00 y se pierden $13.00 cada vez. Hacia arriba queda en $150.00.
- **Opción A:** dejar el más cercano. La pantalla ya avisa en rojo cuando el precio queda abajo del costo, y ahí mismo se elige un redondeo más fino.
- **Opción B:** redondear siempre hacia arriba. Nunca se pierde por redondear, y los precios suben un poco en todos los servicios.
- **Recomiendo A**, porque es lo que hace la hoja y el aviso cubre el caso raro.

### 8. Un insumo que se escribe otra vez con otro precio
En el asistente rápido se puede crear un insumo. Si el nombre ya existe, la app usa el que está guardado y lo dice. Los guantes están guardados a $1.90 cada uno. La persona escribe "Guantes" con otro precio, porque subieron a $2.50. El servicio se calcula con $1.90.
- **Opción A:** usar lo guardado y avisar, como hoy.
- **Opción B:** preguntar ahí mismo si quiere cambiar el precio guardado. Eso mueve también el costo de los demás servicios que usan guantes.
- **Recomiendo A.** Cambiar el precio de un insumo mueve otros servicios, y es mejor hacerlo a propósito en la pantalla de Insumos.

### 9. Descuento para todos cuando algunos servicios ya tienen el suyo
El descuento general cambia todos los servicios. Una extracción de $1,200 que ya tenía $150 de descuento se cobra en $1,050. Al aplicar 10% a todos queda en $1,080, así que el paciente paga más que antes. La ventana avisa que se cambian los descuentos de todos.
- **Opción A:** reemplazar también los descuentos puestos uno por uno, como hoy.
- **Opción B:** respetar los que ya tienen descuento y aplicar el general a los demás.
- **Recomiendo B.** Un descuento puesto a mano en un servicio se puso por algo, y nadie espera que una promoción suba un precio.

### 10. Si los tratamientos bajan el inventario
Un documento del proyecto dice que al completar un tratamiento bajan las existencias. La aplicación nunca lo ha hecho. Con 40 pares de guantes y 10 limpiezas de 2 pares, la pantalla sigue diciendo 40 y en el cajón quedan 20.
- **Opción A:** que al completar un tratamiento se descuente su receta, y que al cancelarlo se devuelva.
- **Opción B:** que las existencias se sigan escribiendo a mano, y corregir el documento.
- **Recomiendo A, como trabajo aparte.** Sin eso el aviso de "queda poco" solo sirve si alguien cuenta el cajón. Es una función nueva y toca datos, por eso no se hizo aquí.

### 11. Cuándo avisar que queda poco de un insumo
Con un mínimo de 10 guantes, la pantalla avisa cuando quedan 10. Un documento del proyecto dice que avisa cuando quedan 9.
- **Opción A:** avisar al llegar al mínimo, como hoy.
- **Opción B:** avisar cuando baje del mínimo.
- **Recomiendo A** y corregir el documento. Avisar un poco antes le da tiempo de comprar.

### 12. Con qué comparar el aviso de presupuesto del mes
La aplicación reparte el plan del mes por días. Un consultorio planea $33,750.50 de costos fijos en diciembre. El día 1 paga la renta de $18,500 y el 15 los sueldos de $15,000. Lleva $33,500, menos que el plan del mes. El 23 de diciembre la aplicación calcula que a esa fecha tocaban $25,040.69 y avisa "33.8% por encima del presupuesto".
- **Opción A:** comparar con lo que toca hasta hoy, como ahora. Avisa pronto y da falsas alarmas, porque la renta y los sueldos se pagan de golpe.
- **Opción B:** comparar con el plan de todo el mes. Avisa solo cuando de verdad se pasó.
- **Recomiendo B.** Un aviso que sale casi cada mes deja de leerse.

### 13. Corregir o borrar el gasto con el que se compró un equipo
Un compresor de $12,000 a 5 años se registra como gasto y aparece en Activos con $200 de desgaste al mes. Si después el gasto se corrige a $10,000 o se borra, en Activos sigue el compresor de $12,000 y sigue sumando $200 al costo por minuto.
- **Opción A:** dejarlos separados y avisar, al corregir o borrar el gasto, que el equipo sigue en Activos.
- **Opción B:** cambiar o borrar también el equipo.
- **Recomiendo A.** El equipo pudo corregirse a mano, y borrarlo sin que la persona lo vea cambia sus costos.

### 14. Volver a activar un gasto recurrente que estaba cancelado
Un gasto mensual de $500 del 15 de agosto se cancela, y en diciembre se activa otra vez. La aplicación crea septiembre, octubre, noviembre y diciembre, $2,000 que quizá nunca se pagaron.
- **Opción A:** crear los meses en que estuvo parado, como ahora. Sirve a quien lo canceló por error.
- **Opción B:** seguir desde la próxima fecha, el 15 de enero. Un gasto nuevo con fecha pasada seguiría creando sus meses.
- **Recomiendo B.** Cancelar casi siempre quiere decir que esos meses no se pagaron.

### 15. Cuántas quincenas tiene un año
Un sueldo de $5,000 por quincena se cuenta hoy como un pago cada 14 días, 26 al año, y suma $10,833.33 al mes. En México la quincena se paga el 15 y el último día del mes, 24 al año, y serían $10,000.00. Con 8,448 minutos de trabajo la diferencia es de 10 centavos por minuto.
- **Opción A:** dejar 26 pagos.
- **Opción B:** usar 24 pagos. Lo ya guardado no cambia, porque se guarda el monto del mes.
- **Recomiendo B.** La palabra que lee la persona es "Quincenal". La zona de cálculo llegó a lo mismo.

### 16. Productividad menor de 50% o mayor de 95%
La ventana de Tiempo acepta de 50 a 95%. Un consultorio que empieza puede estar en 40%. Con $35,850.50 de costos, 22 días y 8 horas, el minuto cuesta $8.49 con 40% y $6.79 con 50%. Obligarlo a poner 50 le hace creer que una limpieza de 45 minutos cuesta $76 menos de lo real.
- **Opción A:** dejar los límites.
- **Opción B:** aceptar de 10 a 100% y avisar cuando el número sea raro.
- **Recomiendo B.**

### 17. Días del mes y días de la semana que no coinciden
En la misma ventana se escribe cuántos días se trabaja al mes y se marcan los días de la semana. Una dentista escribe 22 y marca lunes, miércoles y viernes, que son 13 al mes. El costo por minuto usa 22 y sale $4.24. Con 13 serían $7.18. El punto de equilibrio usa los días marcados.
- **Opción A:** dejarlo así.
- **Opción B:** avisar cuando no coinciden.
- **Opción C:** sacar el número de los días marcados y quitar el campo.
- **Recomiendo B.** Avisa del error sin mover los costos de nadie.

### 18. Eliminar un equipo que se compró desde un gasto
Al eliminar en Activos el compresor de la decisión 13, desaparece su desgaste del mes y el gasto de $12,000 se queda, apuntando a un equipo que ya no existe. La base anterior no lo permitía.
- **Opción A:** permitirlo, como hoy.
- **Opción B:** impedirlo y explicar por qué.
- **Opción C:** permitirlo y quitar también el enlace en el gasto.
- **Recomiendo C.** El dinero sí se gastó, así que el gasto se queda, sin un enlace roto.

### 19. Cambiar el monto de un gasto recurrente también cambia el primer mes, que ya se pagó
La renta se registró en octubre por $18,500 y se repite cada mes. En diciembre sube a $19,500 y la persona corrige el gasto marcado como recurrente. Octubre pasa a decir $19,500, noviembre y diciembre se quedan en $18,500, y enero ya llega con el monto nuevo. La cuenta de octubre queda mal en $1,000.
- **Opción A:** dejarlo así.
- **Opción B:** avisar en la ventana que el cambio también corrige ese mes.
- **Opción C:** que el cambio valga solo para los meses que vienen.
- **Recomiendo B ahora,** porque es un texto. C es mejor a la larga y pide separar el gasto de su repetición.

### 20. Comprar un equipo cuenta contra los costos fijos del mes
Un mes va justo en su plan, con $25,040.69 al 23 de diciembre. Se registra un autoclave de $45,000 como activo de 5 años. La tarjeta dice que la clínica va 179.7% por encima del plan. Ese mismo autoclave ya suma $750 al mes de desgaste en los costos fijos, así que se compara dos veces.
- **Opción A:** contarlo como hoy.
- **Opción B:** dejar fuera de esa comparación los gastos que crearon un activo. Siguen en el total gastado.
- **Recomiendo B.** El plan ya lleva el desgaste del equipo, no su precio completo.

### 21. Un insumo que nunca se ha contado sale como "Sin stock"
Al crear un insumo sin escribir cuánto hay, queda en 0, sale en rojo y cuenta como alerta alta en Gastos. Un consultorio que captura 60 insumos para sacar sus costos, sin contarlos, ve 60 alertas altas.
- **Opción A:** dejarlo así. Cero quiere decir que no hay.
- **Opción B:** no avisar hasta que alguien escriba una cantidad o registre una compra.
- **Recomiendo B.** Un aviso que sale para todo deja de leerse, y entonces tampoco se ve el que de verdad falta.

### 22. Dónde se corrige una categoría mal escrita en Activos y en Costos fijos
En esas dos pantallas se pueden crear categorías y no hay dónde cambiarles el nombre ni eliminarlas. En Insumos y en Servicios sí está Gestionar categorías. Si alguien escribe "Moviliario", se queda en la lista para siempre.
- **Opción A:** poner la misma ventana en las dos pantallas, y que los registros sigan a su categoría.
- **Opción B:** dejarlo como está.
- **Recomiendo A.** Es una pieza que ya existe.

### 23. Un precio más bajo que el descuento en pesos que ya tiene el servicio
Una extracción tiene $150 de descuento. Si al editarla se escribe un precio de $100, se guarda y el paciente paga $0.00. La ventana de descuento no deja hacer lo mismo al revés: ahí el descuento no puede pasar del precio.
- **Opción A:** que el formulario tampoco lo deje, con el mismo mensaje.
- **Opción B:** dejarlo, porque el formulario ya enseña que el precio final queda en $0.00.
- **Recomiendo A.** Casi siempre será un error al escribir, y el resultado es cobrar cero.

### 24. Un tratamiento de cortesía no se puede crear como completado
Servicios deja poner un descuento de 100% y dice que el servicio quedará gratis. Al registrar ese tratamiento como Completado, la aplicación pide un precio mayor a $0. La cortesía queda como pendiente, o hay que inventarle un precio.
- **Opción A:** permitir $0 en un tratamiento completado.
- **Opción B:** dejar la regla y decirlo en la ventana de descuento.
- **Recomiendo A.** La cortesía ocurrió y gastó tiempo e insumos. La rama de pacientes ya respeta el $0 en lo demás, solo falta esta regla.

### 25. Con qué opción abre la ventana "Aplicar Descuento" para todos los servicios
Hoy abre con "Sin descuento" elegido. En un consultorio con 25 servicios y 4 con descuento, el botón azul de esa ventana dice "Quitar Descuento", y con un toque los 4 vuelven a su precio normal. La ventana lo avisa en un recuadro amarillo antes de tocar, y no se puede deshacer.
- **Opción A:** dejarla así, porque también sirve para quitar todos los descuentos.
- **Opción B:** abrirla en "Descuento porcentual" con la cantidad vacía, y que quitar todos se elija a propósito.
- **Recomiendo B.** Quien tocó "Aplicar Descuento" quiere poner uno.

### 26. Un equipo con fecha de compra en el futuro
Un sillón de $120,000 a 5 años que se va a comprar en tres meses suma $2,000 al mes a los costos desde que se registra, aunque todavía no esté en el consultorio. Con 8,448 minutos al mes son 24 centavos más por minuto.
- **Opción A:** contarlo desde que se registra, como hoy. Le sirve a quien quiere ir juntando el dinero.
- **Opción B:** contarlo desde el mes de la compra.
- **Recomiendo B.** Y si se prefiere la A, avisar en la ventana cuando la fecha es futura, porque casi siempre será un año mal escrito.

### 27. Que un costo fijo recuerde cada cuánto se paga
Un seguro anual de $10,000 se guarda como $833.33 al mes. Al abrirlo otra vez dice "Mensual" y $833.33. Al año siguiente sube a $11,000. Si la persona escribe 11000 sin volver a elegir "Anual", se cuentan $11,000 cada mes en lugar de $916.67, y el minuto sube $1.19.
- **Opción A:** dejarlo así, porque la ventana enseña "Mensual".
- **Opción B:** guardar también la frecuencia y el monto que se escribió, en dos campos opcionales, y abrir la ventana con ellos. Lo ya guardado seguiría como mensual.
- **Recomiendo B.** La persona reconoce el monto de su recibo, no el que queda al repartirlo.

### 28. Si dos personas cambian la receta del mismo servicio a la vez
La limpieza lleva guantes y cuesta $50.00 de insumos. La doctora la abre en su laptop. Mientras tanto la asistente le agrega anestesia desde el teléfono, y pasa a $73.00. La doctora sube los guantes de 2 a 3 y guarda. Queda en $51.90, sin la anestesia, porque la receta se guarda completa y la suya no la tenía.
- **Opción A:** que gane la última que guarda, como hoy. Los demás datos del servicio ya no tienen este problema, porque se manda solo lo que cambió.
- **Opción B:** avisar que la receta cambió desde que se abrió la ventana, y enseñar la nueva antes de guardar.
- **Recomiendo B.** Pasa pocas veces, pero cuando pasa el servicio se cobra sin un insumo y nadie se entera.

### 29. Un monto con más de dos decimales
Si alguien escribe 10.555, se guardan $10.56 sin decir nada. Al pegar 2712.857142 de una hoja de cálculo se guardan $2,712.86.
- **Opción A:** redondear al centavo, como hoy.
- **Opción B:** rechazarlo junto al campo y pedir dos decimales.
- **Recomiendo A.** Lo que se pega de una hoja casi siempre trae decimales de sobra, y nadie espera pelear con eso. La diferencia nunca pasa de medio centavo.

### 30. Crear un servicio cuando todavía no hay insumos
En una clínica sin insumos, la pantalla de Servicios manda primero a Insumos. El asistente rápido, dentro de un tratamiento nuevo, sí deja crear el servicio, y la guía de configuración lo da por bueno. Una consulta de valoración de 20 minutos no gasta nada, así que se puede costear con el puro tiempo.
- **Opción A:** pedir siempre los insumos primero, en los tres lugares.
- **Opción B:** dejar crear el servicio en los tres, y convertir el aviso en una sugerencia. La ruta de tratamientos ya acepta un servicio sin receta en la rama de pacientes.
- **Recomiendo B.** El aviso sirve para que no se olvide un insumo, pero no debería detener a quien ya sabe que no lleva ninguno.

## Para después

Esto se encontró en costos y no se corrigió al cerrar. Ninguno pierde ni cambia datos, cobra o calcula mal, ni deja entrar a quien no debe. Son casos raros, detalles de estilo e ideas.

1. **Un servicio que se guardó después de cerrar el asistente no se puede elegir.** `components/services/PriceStep.tsx:45-50`, con `components/ui/select-with-create.tsx:303-311` (270-277 en la rama de base-visual) y `hooks/use-treatments.ts` (139-145 en la de pacientes). Se reproduce en Tratamientos, Nuevo tratamiento, Agregar Servicio: llenar los tres pasos, tocar Crear con la respuesta demorada 4 segundos, cerrar el asistente antes y abrir otra vez el selector. El servicio no está, y crearlo de nuevo dice que ya existe. Aparece al recargar o al salir y volver. Propuesta: que el selector le pase al asistente una segunda función que agregue la opción sin elegirla, y que `PriceStep` la llame junto con el aviso.
2. **Costos fijos a 1024 de ancho corta el encabezado Acciones si hay una categoría larga.** `app/fixed-costs/page.tsx:66-74`. Los tres puntos sí se ven. Propuesta sin probar: una categoría más angosta entre 1024 y 1279, donde hoy usa `max-w-[7rem]`.
3. **Costos fijos sin activos: la lista sube un poco al terminar de cargar.** `app/fixed-costs/components/CategoryBreakdownCard.tsx:33-36`. Se ve con internet lento en una clínica con costos y sin activos: el renglón "Depreciación de Activos" espera con un guion y se quita cuando se sabe que es 0. Se aceptó en `1030d04e`, porque antes la lista se movía 411 puntos cuando sí hay activos. Propuesta: dejarlo así, o enseñar $0.00 en lugar de quitar el renglón.
4. **En el último paso del asistente, el mensaje de una falla sigue ahí al cambiar el redondeo.** `components/services/PriceStep.tsx:76,100`. Se reproduce tocando Crear sin conexión y cambiando después "Redondear a". Nada se había guardado, así que el mensaje es cierto. Propuesta: `setProblem(null)` al cambiar el redondeo.
5. **Con teclado, después de Intentar de nuevo en la receta no se ve dónde quedó.** `components/services/RecipeStep.tsx:72`. La caja de la lista recibe el teclado y lleva `!outline-none`. Se reproduce con la lectura de insumos en error y Enter sobre Intentar de nuevo. Propuesta: quitar `!outline-none`, o pasar el teclado al buscador.
6. **El descuento para todos avisa tarde con internet lento.** `hooks/use-services.ts:101`. Los descuentos ya se guardaron, pero el aviso espera a que se lea la lista otra vez. Se reproduce demorando esa lectura. Propuesta: avisar en cuanto contestan los guardados y leer la lista detrás, como Gastos en `66ba4825`.
7. **"50 minutos" sale en dos renglones a 1280 en Servicios.** `app/services/components/ServicesTable.tsx:144`. Propuesta: `whitespace-nowrap`, después de medir que quepa a 1024 y a 1280 en los dos idiomas.
8. **En inglés se puede repetir una categoría que viene con Laralis.** `app/api/categories/category-store.ts:94-99`. Con la aplicación en inglés, desde el selector de categoría de un formulario se crea "Surgery" o "Rent" y queda otra igual, porque solo se compara con los nombres guardados en español. Gestionar Categorías ya lo rechaza (`69ed558d`). Propuesta: comparar también con los nombres traducidos de las categorías que vienen con Laralis, y decir en el aviso el nombre que la persona lee.
9. **Dos `as any` que marca ESLint.** `app/fixed-costs/components/FixedCostFormModal.tsx:56` y `app/time/components/TimeSettingsDialog.tsx:66`. No cambia nada en pantalla. Propuesta: `as unknown as Resolver<...>`, como en `components/services/use-new-supply-form.ts:19`.
10. **Idea para la lista:** enseñar en Gastos la fecha del siguiente pago de un gasto recurrente. El dato se guarda bien y ninguna pantalla lo enseña.
11. **Dos toques seguidos en "Eliminar" de un insumo, en la receta del asistente, abren la pregunta y la cierran.** `components/services/SupplyRow.tsx:92`. El insumo no se elimina, y con un solo toque la pregunta se queda. Se reproduce en Tratamientos, Nuevo tratamiento, Agregar Servicio, con unos 110 ms entre un toque y otro, si el renglón se ve completo. Propuesta: que ese botón solo abra la pregunta, que ya tiene su Cancelar.

## Errores en archivos de otra zona

No se tocaron. Se tomaron 122 notas mientras se trabajaba en costos, y el 24 de diciembre se compararon con las otras siete ramas. Ahí ya estaban corregidas 87. Aquí van las que siguen abiertas y las que salieron después. Las líneas son las que tenía la rama de cada zona el 24 de diciembre a las 07:00 UTC. Para ver un archivo ahí: `git show origin/claude/ismael-cloud-rules-<rama>:apps/dental/<archivo>`, con `uwxg9z` para base-visual, `7y679h` velocidad, `v3snbf` pacientes, `vtuwvb` calculo, `yz1zlb` panel, `d7zzqp` configuracion y `31rhmu` lara.

### Para revisar primero

- **Un doble toque en "Eliminar" borra sin que nadie lea la pregunta.** `components/ui/ConfirmDialog.tsx:72` (base-visual). Se reproduce en Servicios a 360 x 740: abrir los tres puntos de un renglón que esté a unos 224 de alto y tocar "Eliminar" dos veces, con 300 ms entre un toque y el otro. La opción del menú queda encima del botón que confirma, y el segundo toque borra el servicio. Con 90 y 150 ms no pasó. Propuesta: que la ventana no responda a toques durante su primer medio segundo, como `components/pricing/use-double-tap-guard.ts`. El freno de 300 ms que ya tiene solo evita confirmar dos veces.
- **El trabajo diario de los gastos recurrentes corre a las 18:05 de México.** `vercel.json:21` (orquestador). Cada gasto se crea el día que toca, pero por la tarde, porque `5 0 * * *` está en horario universal. Propuesta: `5 6 * * *`, que son las 00:05. La ruta usa la fecha del consultorio con cualquiera de los dos horarios.
- **Un tratamiento nuevo guarda para siempre un costo por minuto más bajo que el real si la clínica tiene equipos antiguos.** `app/api/treatments/costs.ts:18-21` (pacientes). Se reproduce con un equipo guardado con `depreciation_years`, o comprado desde un gasto antiguo (`acquisition_cost_cents` y `useful_life_years`): el tratamiento guarda $1.30 por minuto y son $1.56. Propuesta: usar `readFixedCostPerMinuteCents` de `app/api/services/clinic-costs.ts`, que es la cuenta que enseñan Tiempo y Servicios. Las reservas llaman a la misma función (`app/api/bookings/[id]/route.ts:457`), así que quedan bien con el mismo cambio.
- **Esos mismos equipos cuentan $0 en las pantallas de análisis y en Lara.** `app/api/equilibrium/route.ts:78,140`, `app/api/time/cost-per-minute/route.ts:29`, `app/api/analytics/break-even/route.ts:139` y `app/api/analytics/profit-analysis/route.ts:149,163` (calculo), y `lib/ai/snapshot/service-costs.ts:36-40` (lara). Se reproduce con uno de $240,000 a 5 años: el minuto sube de $4.24 a $4.72 en Servicios y la ganancia del panel no cambia. Propuesta: pasar los renglones por `normalizeAssetRecord` de `app/api/assets/asset-record.ts` antes de `calculateTotalMonthlyDepreciation`.
- **Va junto con esta rama: la semana que nadie eligió.** `lib/ai/actions/plan.ts:330-333` (lara). Se reproduce en una clínica antigua donde nadie marcó los días de la semana, con $65,000 de costos fijos: se le pide a Lara pasar de 20 a 18 días al mes, y el punto de equilibrio dice 27 días y $4,444.44 diarios. Lo correcto es 18 días y $6,666.67. Propuesta: `if (hasUnchosenWeek(rows.timeSettings)) patch.working_days_config = null`, con la función de `app/api/settings/time/time-settings-record.ts`. `lib/ai/snapshot/capacity.ts:25` (lara) y `lib/calc/time-settings.ts:34` (calculo) también leen esa semana sin revisar si alguien la eligió.
- **En modo claro, al tocar un campo de número la cantidad se vuelve casi invisible.** `app/globals.css:33` (base-visual). El campo selecciona el número y queda blanco sobre azul muy claro, contraste 1.27. Se reproduce en cualquier formulario. Propuesta probada en el navegador: cambiar `text-primary-foreground` por `text-foreground` en `::selection`.

### base-visual

- **Un número a medio escribir se borra al volver de otra aplicación.** `components/ui/form-field.tsx:173-176` (141-144 en esta rama) y `components/ui/numeric-input.tsx:25`. Se reproduce escribiendo "7." en un campo de número, cambiando de pestaña, regresando y escribiendo "5": queda 5. Propuesta: al perder el teclado, recordar si el campo sigue siendo `document.activeElement`, y en ese caso no seleccionarlo al regresar. Así quedó en las ventanas de costos (`767e1de5`).
- **En modo oscuro casi no se ve el ícono que abre el calendario.** `app/globals.css:74-81`. Contraste 1.30, y es lo único que lo abre. Se reproduce en cualquier campo de fecha. Propuesta probada en el navegador: `filter: none` en las dos reglas.
- **Si las categorías no cargan, no hay forma de volver a intentarlo.** `components/ui/category-select.tsx:57-105`. Se reproduce en Costos fijos con `/api/categories` contestando 500. El campo lo dice, pero la categoría es obligatoria, así que hay que cerrar la ventana y se pierde lo escrito. Propuesta: leerlas con `hooks/use-categories.ts`, que reintenta y entrega el error, y ofrecer un botón.
- **En inglés, las categorías que vienen con Laralis salen en español en los formularios.** `components/ui/category-select.tsx:84-85`. Se reproduce en Servicios, Activos y Costos fijos. Las listas ya las traducen. Propuesta: usar `app/services/components/use-category-labeler.ts`.
- **Al crear una categoría repetida solo dice "Error al crear categoría".** `components/ui/select-with-create.tsx:157`. Se reproduce creando "Estética" dos veces desde el selector. El servidor contesta "Ya existe la categoría Estética". Propuesta: enseñar `error.message` cuando exista.
- **Una categoría que tarda en guardarse reemplaza a la que se eligió después.** `components/ui/select-with-create.tsx:143-154`. Se reproduce con la respuesta demorada: crear una, cerrar la ventana, elegir otra y esperar. Propuesta: elegir la nueva solo si su ventana sigue abierta.
- **El selector no le dice a un lector de pantalla qué campo es.** `components/ui/select-with-create.tsx:177`. Con una categoría elegida dice dos veces la categoría. Propuesta: aceptar `aria-label`.
- **Al cerrar la ventana de categoría nueva, el teclado no regresa al selector.** `components/ui/window-guards.ts:29,34`. La ventana recuerda el botón "Nueva categoría", que ya no existe. Propuesta: recordar el botón del selector, como ya hace con los menús.
- **Cuando un guardado falla, el teclado salta del botón a la ventana completa.** `components/ui/form-modal.tsx:185`. Se reproduce guardando con Enter sin conexión: hay que recorrer otra vez todos los campos. Propuesta: `aria-disabled` en lugar de `disabled` en el botón, y no hacer nada si se toca otra vez. Así quedó en Tiempo (`ac163231`).
- **El navegador contesta con sus palabras los números equivocados.** `components/ui/form-modal.tsx:155`. Se reproduce escribiendo -5 en un monto: sale un globo del navegador, muchas veces en inglés, que se va solo. Propuesta: `noValidate` y que cada pantalla dé su mensaje, como en Gastos (`20456d1e`). Las fechas se revisan ahí con la ayuda del navegador (líneas 121 a 126), así que esa revisión tiene que correr también al guardar.
- **En el teléfono, las opciones con nombre largo salen cortadas por la derecha.** `components/ui/select.tsx:78`. Se reproduce con dos resinas que solo cambian en el color del final: se ven iguales. Propuesta probada a 320, 360, 390 y 430: agregar `max-w-[var(--radix-select-content-available-width)]`.
- **Con un texto largo elegido, la flecha del campo casi desaparece.** `components/ui/select.tsx:28`. Propuesta: `shrink-0` en el ícono.
- **Una opción de una sola palabra larga se sale de la lista abierta.** `components/ui/select-with-create.tsx:224`. Propuesta: `min-w-0 [overflow-wrap:anywhere]` en ese texto.
- **Un nombre largo sin espacios se sale de la pregunta antes de borrar.** `components/ui/ConfirmDialog.tsx:103`. Se reproduce a 360 de ancho: el nombre mide 437 y el cuadro 358. Propuesta: `[overflow-wrap:anywhere]` junto al `min-w-0 flex-1` que ya tiene.
- **Filtrar desde la segunda página enseña solo los últimos resultados.** `components/ui/DataTable.tsx:166-168`. Se reproduce en Insumos y en Servicios con más de 50 renglones: pasar a la página 2 y filtrar. Encuentra 52 y se ven 2. El buscador de la propia tabla ya regresa a la primera. Propuesta: un dato opcional que la regrese a la página 1 cuando cambien los filtros de afuera.
- **Dos filtros del panel no dicen qué son a un lector de pantalla.** `components/ui/filter-controls.tsx:281`. Dice "Día" y falta "Desglosar por". Propuesta: `aria-label` con el filtro y la opción, "Desglosar por: Día".
- **En el calendario hay 84 tabuladores antes de llegar a Aplicar.** `components/ui/calendar.tsx:200-225`. Cada día es una parada del teclado. Propuesta: una sola parada, en el día elegido o en hoy, y las flechas para los demás.
- **El botón de idioma está en inglés para un lector de pantalla.** `components/LanguageSwitcher.tsx:51`. Dice "Language". Propuesta: traducirlo.
- **Dos colores por debajo de 4.5.** `components/ui/button.tsx:13`, el botón principal con el ratón encima en modo claro, 4.17. `components/ui/summary-cards.tsx:38`, las tarjetas de color `info` en oscuro, 4.07. Propuesta: que el botón se oscurezca en lugar de aclararse, y un tono más claro para `info` en oscuro.
- **La guía dice que no hay nada hecho cuando no pudo leer los datos.** `app/setup/page.tsx:133-157`. Se reproduce cortando las peticiones y tocando Verificar estado: dice "0 de 5 pasos listos" con todo hecho. Propuesta: `evaluateRequirements` ya devuelve en `unknown` lo que no pudo leer. Conservar el estado anterior de esos pasos y enseñar `toasts.checkError`.
- **En el teléfono, la guía no enseña los pasos.** `app/setup/page.tsx:327` (334 en esta rama). Dice que se puede regresar a un paso, pero esa lista solo se dibuja de 768 en adelante. Propuesta: enseñarla también en el teléfono.
- **Al recargar la bienvenida se pierde lo escrito.** `app/onboarding/page.tsx:13-42`. La página borra el avance cada vez que se abre. Propuesta: borrarlo al terminar, al cancelar o cuando es de otra cuenta.
- **La bienvenida explica el espacio de trabajo con el nombre de otro producto.** `messages/es-overrides.json:43-44` y `messages/en-overrides.json:72-73`. Dice "Como una marca en Metricool", y el primer campo lleva dos asteriscos. Propuesta: "El nombre de tu consultorio o de tu grupo de clínicas", sin asterisco en el texto.
- **Textos en inglés dentro del archivo en español.** `messages/es-overrides.json:35-39`. Ninguna pantalla usa esas claves, basta con borrarlas.

### pacientes

- **Al juntar las ramas, el filtro de precios pierde el signo de pesos.** `app/treatments/page.tsx:170`. La pieza nueva lo pone solo cuando el filtro lleva `multiplier`. Propuesta: `multiplier: 1`, como quedó en Servicios, Insumos y Gastos.
- **La casilla del precio que empieza con un 0 enseña 0650 al escribir 650.** `app/treatments/components/PricingFields.tsx:81-94`. Propuesta: seleccionar el texto al entrar al campo, menos al volver de otra aplicación.
- **"1 minutos".** `app/patients/[id]/page.tsx:242` y `app/treatments/components/treatment-columns.tsx:140`. Se reproduce con un tratamiento de un minuto. Propuesta: `services.minutesCount`, que ya distingue uno de varios.

### calculo

- **Una pérdida se lee como "sin ganancia".** `lib/calc/tarifa.ts:116`. `calculateRequiredMargin` contesta 0 cuando el precio está por debajo del costo. Se reproduce en un tratamiento que cuesta $500 y se cobra en $400: el recargo dice 0, y en Servicios el mismo caso dice -20%. La usan `app/treatments/treatment-form-values.ts:187-190` (pacientes) y `lib/ai/actions/plan.ts:96` (lara). Propuesta: devolver el recargo negativo y cambiar su prueba. En pacientes un comentario da el 0 por bueno, así que conviene acordarlo con esa zona.
- **Una función toma en centavos lo que se guarda en pesos.** `lib/calc/tarifa.ts:166-173`. Es el descuento fijo de `calculateDiscountAmount`. Hoy solo la llama `app/tariffs/components/DiscountModal.tsx`, una ventana que nadie abre. Propuesta: borrar las dos.
- `components/pricing/service-price.ts` tiene las reglas de descuento y recargo de costos, con pruebas. Podría vivir en `lib/calc`.

### configuracion

- **La pantalla del equipo ofrece un permiso que no hace nada.** `lib/permissions/role-templates.ts:421`. Ofrece "Ajustar existencias" (`supplies.manage_stock`), y la ruta que cambia las existencias pide `supplies.edit`. Propuesta: quitarlo de la lista, o aceptarlo en esa ruta.
- **Una falla de la configuración inicial sale en inglés.** `app/setup/resume/page.tsx:68` (rama de configuracion) y `app/setup/page.tsx:241-242` (rama de base-visual). Propuesta: `requestErrorMessage` de `lib/api/browser.ts`, que llega con la rama de velocidad.
- **La guía promete un "valor residual" y asignar activos a servicios.** `messages/es.json:394-395` en la rama de configuracion, y lo mismo en `messages/en.json`. Ninguno existe y ninguna pantalla usa esos textos, basta con borrarlos.

### panel

- **El valor del inventario siempre es $0, y un insumo sin mínimo cuenta con 0.** `app/api/dashboard/supplies/route.ts:26,31`. Lee campos que nadie guarda, y por eso el aviso del panel se calla cuando todos los insumos están bajos (`components/dashboard/panel/OverviewTab.tsx:50`). Se reproduce en cualquier clínica con insumos. Propuesta: 10 cuando falta el mínimo, como en el resto de la aplicación, y `price_cents / portions` por las existencias para el valor.
- **La notificación de existencias bajas está solo en español.** `lib/notifications/product-push.ts:13,31,32`. Propuesta: el texto en el idioma de la persona. Que diga "porciones" y que use 10 cuando falta el mínimo ya está en la rama de configuracion.
- **Una ruta llama existencias bajas a que la caja traiga menos de 10 porciones.** `app/api/analytics/inventory/alerts/route.ts:63,162`. Solo la llaman dos pruebas de Cypress. Propuesta: borrarla con esas pruebas, o comparar las existencias con el mínimo.
- **Un gasto de la próxima semana cuenta en "Este año" y no en "Todo el tiempo".** `hooks/use-date-filter.ts:137-143`. El código dice que es a propósito. Propuesta: decidir si se queda así.

### velocidad

- **Después de guardar, la ventana espera a que se lea la lista otra vez.** `hooks/use-swr-crud.ts:128-133,149-150,199`. Pasa en Activos, Insumos, Costos fijos y Servicios. Se reproduce demorando la lectura de la lista: el aviso de que se guardó sale pronto y la ventana sigue abierta hasta que la lista llega. En esa rama el tope es de 30 segundos, leído en el código. Si la lectura falla y la lista ya estaba en pantalla, nadie lo dice, y quien no ve lo que creó lo vuelve a crear. Propuesta: poner en la lista el renglón que devuelve la ruta, cerrar en seguida y decir cuando la lista no se pudo actualizar, como quedó en Gastos (`66ba4825`).
- **La lectura de recetas es más lenta de lo necesario.** `lib/convex/reads.ts:22-64`. El servidor lee las de todas las clínicas y se queda con las propias, porque no hay un índice por servicio ni por insumo. Propuesta: agregarlos a `service_supplies` en `convex/schema.ts:44-51`, como ya tiene `clinic_users`. Mientras no se despliegue `convex/lib/reads.ts`, el tope es de 8,192 renglones.

### Otras piezas

- `convex/lib/recurringDates.ts:66` y `lib/calc/recurringDates.test.ts:49-84`. `advanceNextDue` ya no la usa nadie, y su prueba exige el error viejo, que el día 31 se quede en 28. Propuesta: borrar las dos.
- `hooks/use-campaigns.ts:27`. Con las ramas juntas nadie usa la función, solo el tipo `Campaign`. Propuesta: borrar la función y dejar el tipo.

## Cómo probarlo

1. `npm run dev:cloud` y entrar como `qa-owner@laralis.test`.
2. En Servicios, abrir uno con descuento, cambiar solo el nombre y guardar. El precio, el descuento y la receta siguen iguales.
3. En Insumos, subir el precio de uno que usen varios servicios. En Servicios sube el costo y baja el recargo real. El precio no se mueve.
4. En Costos fijos, borrar uno y mirar el costo por minuto en Tiempo y en Servicios.
5. En Gastos, desde un teléfono de 360 de ancho, registrar uno recurrente, tocar dos veces Guardar y ver que quedó uno solo.

Pruebas de la zona, desde `apps/dental`: `npx vitest run app/api/services app/api/supplies app/api/assets app/api/fixed-costs app/api/expenses app/api/categories app/api/settings/time app/api/cron/recurring-expenses app/services app/expenses app/supplies app/fixed-costs app/assets app/time app/tariffs components/pricing components/services hooks lib/requirements lib/types lib/validation.test.ts convex --coverage.enabled=false`.

Con el código final pasan las 852, en 87 archivos. `npm run typecheck:dental` da 163 errores en toda la aplicación, ninguno nuevo (`main` tiene 187). De costos quedan dos, en `app/tariffs/components/DiscountModal.tsx`, una ventana antigua que nadie abre. `npm run i18n:check:dental` no encuentra textos faltantes: 5,170 en cada idioma. Las pruebas de toda la aplicación se corren al juntar las ramas.

## Riesgos y marcha atrás

- No hay migraciones ni se reescribió ningún dato guardado. Los tratamientos conservan el precio y el costo del día en que se hicieron.
- Cada error va en su propio commit, así que se puede revertir uno sin tocar los demás. Los que cambian cómo se guardan los datos o quién puede entrar van separados de los de pantalla.
- Las ramas de Supabase que siguen en las rutas quedaron como estaban.

## Límites conocidos

- Si la base de datos falla justo entre las existencias y el gasto al corregir o borrar una compra, repetir la corrección mueve las existencias dos veces. Registrar una compra ya no tiene ese problema. Para cerrarlo hace falta una sola función de Convex que haga las dos cosas.
- Si la base de datos falla justo a la mitad de una compra nueva, repetirla la completa. Si la persona corrige el formulario o lo cierra en lugar de repetir, el equipo o las cajas pueden quedar sin su gasto. Lo cierra la misma función de Convex.
- Dos compras del mismo insumo en el mismo instante, desde dos aparatos, pueden perder un cambio de existencias. Es la misma causa.
- Si la respuesta de un guardado se pierde y la persona corrige el dato antes de repetir, quedan dos renglones, el primero y el corregido. Los dos se ven en la lista. Si repite sin corregir, queda uno.
- Sin conexión, al eliminar o editar desde una lista el aviso todavía dice "Failed to fetch". Sale de `hooks/use-swr-crud.ts`, de otra zona. La rama de velocidad ya lo cambió por un texto en español.
- Datos guardados antes de `5439d85` pueden traer una categoría llamada "[object Object]". No se reescribió nada guardado, se renombra o se borra desde Gestionar categorías.
- Los renglones antiguos con textos más largos que los nuevos límites (nombre de más de 200 letras, descripción de más de 5,000, motivo de más de 500) piden acortarlos antes de guardar otro dato. El aviso sale junto al campo.
- Un gasto recurrente guardado antes de que existiera la frecuencia empieza a repetirse cuando alguien lo abre y lo guarda. Laralis no lo cambia por su cuenta.
- Se borra la renta original, que caía el día 5, y se vuelve a encender la repetición en noviembre cuando ya existe la de diciembre. Si en ese momento se escoge otro día, por ejemplo el 20, o si la de diciembre se había cambiado al día 3, diciembre queda con dos rentas. Encendiéndola en el último mes que existe sale bien. Lo midió el revisor de datos.
- Un mes que en la versión publicada se marcó como recurrente después de borrar el original no se repite aunque se edite. Quitar la marca, guardar y volver a ponerla lo arregla.
- En Tiempo, si el alojamiento contesta con una página de error en lugar de datos, el aviso todavía puede decir "Gateway Timeout". Sale de `hooks/use-api.ts` y la rama de velocidad ya lo cambió.
- El trabajo diario crea un solo pago atrasado de cada gasto recurrente en cada corrida. Si estuvo parado tres meses, se pone al día en tres corridas.
- Las compras guardadas antes del 24 de diciembre no recuerdan cuántas porciones traía la caja, así que al corregirlas o borrarlas se usa la caja de hoy.
- Un costo fijo inactivo y un activo vendido o desechado se cuentan igual que los demás en todas las pantallas. Solo pueden venir de un respaldo viejo, porque ninguna pantalla los guarda así.
- Quien pruebe esta rama sola con varias clínicas verá que al recargar regresa a la primera de la lista. Es de `hooks/use-current-clinic.ts` y ya está corregido en la rama de velocidad.
- No se midió la rapidez con un catálogo grande, por ejemplo 150 insumos, 150 servicios y 600 gastos en un teléfono lento.
- No se probó en un teléfono físico, en Safari, con el teclado en pantalla, con un lector de pantalla real, ni con la página ampliada o la letra grande. Se usó Chrome con esos tamaños.
- Tampoco se probaron roles hechos a la medida, una persona con acceso solo a la segunda clínica de un espacio, más de 60 gastos en la lista, gastos que llegan de un respaldo, una clínica sin horario en el servidor real, ni el trabajo diario para todas las clínicas a la vez como corre en producción.

## Commits que tocan datos, acceso o permisos

Van aparte de los de pantalla. Un revisor los miró en tres vueltas, cada vez solo lo que había cambiado desde la anterior.

- **Servicios:** `abb3de9`, `d05b58d`, `7070eac`, `f6c4a31`, `bf38f92`, `cd7b7aa`, `e42cb48`, `de8e53a`, `717ea9c`, `68aed7e`, `45044c4`, `0614aac`, `d679bfd`, `95ab462`, `0f69ce0`, `0f88db1`, `081628f`, `38597ba`, `2a673c2`, `768b81d`, `43e0b0e`, `dab2750`, `2e5bbd4`, `b1e3647`, `d79a134`, `b7b222d` (toca también el identificador de activos, costos fijos, insumos y gastos), `eb8b296a`, `b36c1f00`
- **Insumos, categorías, activos, costos fijos y tiempo:** `a3268a1`, `5a575f1`, `cce975e`, `c1c5741`, `7ca137d`, `99266cd`, `3c1978b`, `1aad26f`, `11f02e6`, `71294f6`, `43a06a5`, `5439d85`, `a52d143`, `459ec34`, `7ab9aee`, `e438ca2`, `72c8d4d`, `50a8666`, `2699472`, `c9f22e4`, `532169f`, `cd60356`, `caa30cd`, `fd27214`, `d2d35bc`, `c7a4883`, `120c053`, `766a47d`, `2587bcb` (toca todas las rutas de la zona), `73f5d6e`, `7d9bca6` (toca también gastos y servicios), `fc09b01`, `65239c23`, `e5a6603d`, `dbbe5cb1`
- **Gastos:** `0ab302e`, `9125a5a`, `3820cdb`, `87f7683`, `ef87b13`, `425d401`, `944cb40`, `03d362c`, `4e541dc`, `6009aa5`, `239ecca`, `da8b524`, `f469735`, `93d21df`, `be1512b`, `77376bc`, `06a8048`, `8548dc8`, `38384fd`, `907f976`, `61d963e`, `3a27dbb`, `9a5d5b0`, `5a5afa6`, `c974585`, `9652e7e`, `120a4a0`, `b91a4a3`, `67542de`, `a42c634`, `6acb6e9`, `0b0024c`, `fe0f36c6`, `e0f5d874`, `d8d16f17` (toca también las otras rutas de la zona), `47f415b8`, `cfb7230d`, `45a9c9dd`, `5eea0f6e`
- **Solo el texto con que se contesta que no hay sesión o permiso:** `08b49d2`, `eaa92c2`, `f855838`, `27b8cf1`, `a120204`, `2d17be67`, `951b5de8`

## Hay que desplegar Convex

`apps/dental/convex/recurringExpenses.ts` cambió en `0ab302e`, `93d21df` y `67542de`. Mientras no se despliegue, el trabajo que crea los gastos de cada mes sigue con las reglas de antes. La aplicación nueva funciona con la versión publicada y la versión nueva funciona con la aplicación publicada, así que el orden no importa.

## Unir esta rama con las otras siete

Se probó en una copia aparte, sin tocar ninguna rama. Con seis no hay choques de texto. Con base-visual (`uwxg9z`) chocan solo `messages/es.json` y `messages/en.json`: las dos ramas cambiaron los mismos ocho textos en español y tres en inglés. Se quedan los de esta rama, porque describen lo que hacen hoy sus pantallas: `assets.addAssetDialogTitle`, `assets.formMonthsLabel`, `businessSetup.assets.priceHelp`, `services.cost_summary_note`, `services.filters.durationRange`, `services.time_settings_warning` y `time.min_hours_help`. En `common.retry` sirve cualquiera de los dos.

Al unir base-visual hay que quitar `sm:pb-24` de `app/services/page.tsx:116`. Ahí deja libre el menú del último servicio debajo del botón de Lara, pero en esa rama `components/layouts/AppLayout.tsx:167` ya deja ese espacio en todas las pantallas, y juntos quedarían 192 puntos vacíos al final.

- La depreciación se suma en dos lugares, `summarizeAssets` de `app/api/assets/asset-record.ts` aquí y `calculateTotalMonthlyDepreciation` de `lib/calc/depreciacion.ts` en la rama de cálculo. Dan el mismo número si antes se leen los nombres antiguos. Conviene dejar una sola.
- Los ocho puntos que la zona de cálculo anotó sobre archivos de costos ya se repitieron en la aplicación. Siete salían bien, uno se corrigió (`bed3c42`), y el de las quincenas es la decisión 15 de este documento.
- Estos se arreglan solos al unir base-visual y configuracion: el primer toque en Configurar activos de una clínica nueva, que manda a `/setup/resume`, el botón de terminar la guía a cuatro toques, "Estado: draft" en esa pantalla, y el segundo clic de un doble clic en Siguiente, que en la laptop cae fuera del asistente y lo cierra.

## Nota para el esquema

`docs/database` lo comparten las 8 ramas y no se tocó. Falta agregar allí cuatro campos nuevos y opcionales. No necesitan migración ni desplegar Convex.

- `categories.replaces_id`: la copia propia que hace un consultorio al renombrar una categoría que viene con Laralis apunta con él a la original.
- `supplies.last_stock_expense_id`: la última compra que se sumó a las existencias de ese insumo. Sirve para que repetir una compra que quedó a medias no la sume dos veces.
- `expenses.portions_per_presentation`: cuántas porciones traía cada caja el día de la compra. Un 0 quiere decir que esa compra no sumó existencias.
- `expenses.returned_boxes`: por cada insumo que una corrección quitó de la compra, cuántas porciones traía su caja y cuántas no se pudieron restar porque ya se habían usado. Con eso, regresar la compra a como estaba deja las existencias iguales.

## Código sin uso que se encontró

No se borró, porque nadie lo pidió: `components/expenses/**`, `components/pricing/TariffDrawer.tsx`, `hooks/use-tariffs.ts`, `app/tariffs/components/**` y `app/tariffs/page.tsx.deprecated`. La dirección `/tariffs` ya manda a Servicios.
