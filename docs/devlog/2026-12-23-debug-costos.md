# Depuración de la zona de costos

Fecha: 2026-12-23. Rama: `claude/ismael-cloud-rules-bo7fsy`. Tareas relacionadas: TASK-20261223-convex-only-gaps (filas 13, 16, 32 y 37 en lo que toca a costos).

## Contexto

Laralis le dice a un consultorio dental cuánto le cuesta de verdad cada tratamiento y qué precio ponerle. Esta zona es la que hace esa cuenta: activos, costos fijos, tiempo de trabajo, insumos, servicios y gastos.

La cadena es esta. Lo que se desgasta un activo cada mes se suma a los costos fijos. Ese total se reparte entre los minutos que de verdad se trabajan y sale cuánto cuesta un minuto. Ese minuto por la duración del servicio, más los insumos de su receta, es el costo. Al costo se le suma un recargo, se le quita el descuento, y queda el precio que paga el paciente.

## Qué se hizo

Se usó la aplicación como la usaría la doctora, en teléfono, tableta y laptop, con los cinco roles, en español y en inglés, en claro y en oscuro. Cada error se reprodujo antes de tocar nada. Si era una cuenta o una ruta, primero se escribió la prueba que fallaba y después el arreglo. Al final de cada arreglo se volvió a usar la pantalla.

Quedaron corregidos 163 errores, agrupados abajo por pantalla. Los nombres, precios y clínicas de los ejemplos son inventados.

**Hay que desplegar Convex.** `apps/dental/convex/recurringExpenses.ts` cambió. La app nueva funciona con la versión publicada y la función nueva funciona con la app publicada, así que el orden no importa. Mientras no se despliegue siguen dos fallas de los gastos recurrentes: el día 31 se corre al pasar por un mes corto, y los meses creados solos pierden su vínculo con el costo fijo.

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
- **Qué cambió:** cada servicio nuevo se guarda como activo (`d79a134`). Los que ya se guardaron sin la marca siguen rechazados hasta que se corrija quien la lee, `app/api/public/book/route.ts:544`, que es de otra zona.
- **Cómo se comprobó:** lo encontró la revisión de los commits que tocan datos. Con la ruta real, sin la marca la reserva contesta 400 y con la marca contesta 201. Quedó una prueba.


### Servicios no contaba los equipos viejos comprados desde un gasto
- **Qué se veía:** con un equipo de $240,000 a 5 años registrado hace tiempo desde un gasto, la pantalla de Tiempo decía $4.72 por minuto y la de Servicios seguía en $4.24. El costo de cada servicio salía más bajo de lo real.
- **Causa:** esos equipos se guardaron con otros nombres de campo. Activos y Tiempo ya los leían, y la cuenta de servicios tenía su propia lectura.
- **Qué cambió:** la cuenta de servicios usa la misma lectura de activos que las otras pantallas (`0ead188`). Ningún precio guardado se mueve.
- **Cómo se comprobó:** prueba que fallaba antes, con la cuenta hecha a mano: $39,850.50 entre 8,448 minutos son $4.72.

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

## Asistente rápido de servicio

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

## Activos, costos fijos y tiempo

### Lo que se escribía para un consultorio podía guardarse en otro
- **Qué se veía:** nada. Una persona con dos consultorios pierde el acceso a uno mientras tiene la pantalla abierta, guarda un costo fijo, y ese costo aparece en el otro.
- **Causa:** cuando la clínica pedida ya no es de la persona, `lib/clinic.ts` contesta con otra de las suyas. Las rutas de costos guardaban ahí sin comparar.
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

## Los cinco usos reales

1. **Editar un servicio que ya existía, con descuento puesto.** "Resina simple" vale $899.50 y con 10% el paciente paga $809.55. Se abrió y se guardó sin tocar nada. Quedaron iguales el precio, el precio original, el descuento, el motivo, el recargo y las tres líneas de insumos.
2. **Subir el precio de un insumo que usan tres servicios.** La anestesia pasó de $1,150.00 a $1,380.00 (50 porciones, de $23.00 a $27.60 cada una). A mano, la extracción cuesta 50 minutos x $4.24 más sus insumos, $302.40. La pulpotomía $184.30 y la resina $345.90. La lista dice lo mismo. Ningún precio se movió.
3. **Pegar una cantidad copiada de una hoja de cálculo.** "$3,250.50" pegado en un costo fijo queda en 3250.50 y se guarda completo. Se repitió en gastos, insumos, activos, tiempo y servicios.
4. **Borrar un costo fijo.** Al borrar "Luz y agua" ($3,250.50) el total bajó de $35,850.50 a $32,600.00 y el minuto de $4.24 a $3.86. Los costos de los servicios bajaron con él y ningún precio se movió.
5. **Gasto recurrente desde un teléfono de 360 de ancho.** "Internet del consultorio", $1,499.50, cada mes. Se guardó con doble toque y quedó uno solo, con la fecha local aunque en el servidor ya era el día siguiente. Para cancelarlo se quitó "Es un gasto recurrente". El gasto de diciembre se conserva y ya no se repite.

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

### 4. Si un administrador puede cambiar precios
En los permisos, "cambiar precios" está separado de "editar servicios". El rol de administrador tiene el segundo y no el primero. Lara lo respeta: si un administrador le pide subir un precio, se niega. La pantalla de servicios no lo mira, así que el mismo administrador abre el servicio, escribe otro precio o pone un descuento, y se guarda.
- **Opción A:** que la pantalla también lo respete. El administrador podría corregir nombre, minutos e insumos, y el precio quedaría en manos de la dueña.
- **Opción B:** darle ese permiso al administrador, y que Lara también se lo permita.
- **Recomiendo A**, porque es lo que ya dice la tabla de permisos. No se cambió porque hoy hay quien trabaja así, y de un día para otro dejaría de poder.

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

### 10. El botón Atrás de Android con una ventana abierta
Si la doctora está llenando un servicio y toca Atrás en su teléfono, la aplicación sale de la pantalla y se pierde lo escrito. Pasa en todas las ventanas de Laralis.
- **Opción A:** que Atrás cierre solo la ventana y la deje en la misma pantalla.
- **Opción B:** dejarlo como está.
- **Recomiendo A**, hecho una sola vez en la ventana compartida. Es de la zona base-visual.

### 11. Si los tratamientos bajan el inventario
Un documento del proyecto dice que al completar un tratamiento bajan las existencias. La aplicación nunca lo ha hecho. Con 40 pares de guantes y 10 limpiezas de 2 pares, la pantalla sigue diciendo 40 y en el cajón quedan 20.
- **Opción A:** que al completar un tratamiento se descuente su receta, y que al cancelarlo se devuelva.
- **Opción B:** que las existencias se sigan escribiendo a mano, y corregir el documento.
- **Recomiendo A, como trabajo aparte.** Sin eso el aviso de "queda poco" solo sirve si alguien cuenta el cajón. Es una función nueva y toca datos, por eso no se hizo aquí.

### 12. Cuándo avisar que queda poco de un insumo
Con un mínimo de 10 guantes, la pantalla avisa cuando quedan 10. Un documento del proyecto dice que avisa cuando quedan 9.
- **Opción A:** avisar al llegar al mínimo, como hoy.
- **Opción B:** avisar cuando baje del mínimo.
- **Recomiendo A** y corregir el documento. Avisar un poco antes le da tiempo de comprar.

### 13. Con qué comparar el aviso de presupuesto del mes
La aplicación reparte el plan del mes por días. Un consultorio planea $33,750.50 de costos fijos en diciembre. El día 1 paga la renta de $18,500 y el 15 los sueldos de $15,000. Lleva $33,500, menos que el plan del mes. El 23 de diciembre la aplicación calcula que a esa fecha tocaban $25,040.69 y avisa "33.8% por encima del presupuesto".
- **Opción A:** comparar con lo que toca hasta hoy, como ahora. Avisa pronto y da falsas alarmas, porque la renta y los sueldos se pagan de golpe.
- **Opción B:** comparar con el plan de todo el mes. Avisa solo cuando de verdad se pasó.
- **Recomiendo B.** Un aviso que sale casi cada mes deja de leerse.

### 14. Corregir o borrar el gasto con el que se compró un equipo
Un compresor de $12,000 a 5 años se registra como gasto y aparece en Activos con $200 de desgaste al mes. Si después el gasto se corrige a $10,000 o se borra, en Activos sigue el compresor de $12,000 y sigue sumando $200 al costo por minuto.
- **Opción A:** dejarlos separados y avisar, al corregir o borrar el gasto, que el equipo sigue en Activos.
- **Opción B:** cambiar o borrar también el equipo.
- **Recomiendo A.** El equipo pudo corregirse a mano, y borrarlo sin que la persona lo vea cambia sus costos.

### 15. Volver a activar un gasto recurrente que estaba cancelado
Un gasto mensual de $500 del 15 de agosto se cancela, y en diciembre se activa otra vez. La aplicación crea septiembre, octubre, noviembre y diciembre, $2,000 que quizá nunca se pagaron.
- **Opción A:** crear los meses en que estuvo parado, como ahora. Sirve a quien lo canceló por error.
- **Opción B:** seguir desde la próxima fecha, el 15 de enero. Un gasto nuevo con fecha pasada seguiría creando sus meses.
- **Recomiendo B.** Cancelar casi siempre quiere decir que esos meses no se pagaron.

### 16. Cuántas quincenas tiene un año
Un sueldo de $5,000 por quincena se cuenta hoy como un pago cada 14 días, 26 al año, y suma $10,833.33 al mes. En México la quincena se paga el 15 y el último día del mes, 24 al año, y serían $10,000.00. Con 8,448 minutos de trabajo la diferencia es de 10 centavos por minuto.
- **Opción A:** dejar 26 pagos.
- **Opción B:** usar 24 pagos. Lo ya guardado no cambia, porque se guarda el monto del mes.
- **Recomiendo B.** La palabra que lee la persona es "Quincenal". La zona de cálculo llegó a lo mismo.

### 17. Productividad menor de 50% o mayor de 95%
La ventana de Tiempo acepta de 50 a 95%. Un consultorio que empieza puede estar en 40%. Con $35,850.50 de costos, 22 días y 8 horas, el minuto cuesta $8.49 con 40% y $6.79 con 50%. Obligarlo a poner 50 le hace creer que una limpieza de 45 minutos cuesta $76 menos de lo real.
- **Opción A:** dejar los límites.
- **Opción B:** aceptar de 10 a 100% y avisar cuando el número sea raro.
- **Recomiendo B.**

### 18. Días del mes y días de la semana que no coinciden
En la misma ventana se escribe cuántos días se trabaja al mes y se marcan los días de la semana. Una dentista escribe 22 y marca lunes, miércoles y viernes, que son 13 al mes. El costo por minuto usa 22 y sale $4.24. Con 13 serían $7.18. El punto de equilibrio usa los días marcados.
- **Opción A:** dejarlo así.
- **Opción B:** avisar cuando no coinciden.
- **Opción C:** sacar el número de los días marcados y quitar el campo.
- **Recomiendo B.** Avisa del error sin mover los costos de nadie.

### 19. Eliminar un equipo que se compró desde un gasto
Al eliminar en Activos el compresor de la decisión 14, desaparece su desgaste del mes y el gasto de $12,000 se queda, apuntando a un equipo que ya no existe. La base anterior no lo permitía.
- **Opción A:** permitirlo, como hoy.
- **Opción B:** impedirlo y explicar por qué.
- **Opción C:** permitirlo y quitar también el enlace en el gasto.
- **Recomiendo C.** El dinero sí se gastó, así que el gasto se queda, sin un enlace roto.

## Errores en archivos de otra zona

No se tocaron. Cada uno trae dónde está, cómo se reproduce y qué cambio se propone. Las rutas parten de `apps/dental`.

### Para revisar primero

- **Quien tiene más de un consultorio y recarga la página termina en el primero de la lista, sin aviso, y lo que capture se guarda ahí.** `hooks/use-current-clinic.ts:25-45`. Solo pasa en la versión publicada, en desarrollo no se ve. La lista de clínicas puede llegar antes de que el programa haya leído cuál estaba elegida, y entonces escoge la primera y la guarda como elegida. Medido en nueve pantallas: 17 de 27 cargas. Reproducir: con dos clínicas, elegir la segunda, compilar, y recargar Servicios varias veces. Propuesta probada en el navegador, 0 de 27: usar `clinicId ?? getCookie('clinicId')` en el efecto que elige la clínica y en el `useMemo` que la devuelve. (configuracion)
- **El correo y la contraseña pueden quedar escritos en la dirección.** `components/auth/AuthForm.tsx:48`. Si la persona entra a su cuenta antes de que terminen de cargar los programas de la página, el navegador manda el formulario por su cuenta y los datos van a la dirección, al historial y a los registros del servidor. Reproducir: retrasar los archivos de `/_next/static/chunks`, escribir datos inventados en `/auth/login` y tocar Enter. Propuesta: agregar `method="post"`. Revisar también `/auth/reset-password` y `/auth/convex-reset-password`. (configuracion)
- **Una petición que nombra una clínica ajena no se niega.** `lib/clinic.ts:237-263`. Contesta en silencio con la clínica guardada en el navegador, para leer y para guardar. No enseña datos ajenos, pero guarda en un lugar que la petición no pidió. Reproducir: `GET /api/supplies?clinicId=` con un identificador inventado contesta 200. Propuesta: contestar 403 cuando la persona no tiene acceso a la que nombró. (configuracion)
- **Crear un paciente desde un tratamiento nuevo guarda también el tratamiento**, con el paciente que estaba elegido antes y marcado como pagado. `components/ui/form-modal.tsx:71-81`. El envío de la ventana pequeña llega también al formulario de atrás. Reproducir: en Tratamientos, Agregar, elegir a Ana y Extracción, abrir otra vez Paciente, crear a Berta y tocar Crear. Salen dos peticiones, la de Berta y un tratamiento de Ana por $1,050.00 pagado. Propuesta: `e.stopPropagation()` después de `e.preventDefault()` en `handleSubmit`. En costos ya se evitó pantalla por pantalla. (base-visual)
- **Un tratamiento nuevo guarda para siempre un costo por minuto equivocado cuando la clínica tiene equipos importados.** `app/api/treatments/route.ts:77-97` y `:592-601`, que se usa en la 239 y se guarda en la 299 y la 310. Tiene su propia cuenta. Un sillón de $120,000 a 5 años, restaurado desde un respaldo, llega con `depreciation_years` y sin `depreciation_months` (`lib/export/importer.ts:485-493`), y se cobra entero cada mes. Medido: guarda $16.93 por minuto y son $1.56. Con un equipo comprado desde un gasto antiguo guarda $1.30. Propuesta: usar `readFixedCostPerMinuteCents` de `app/api/services/clinic-costs.ts`, que es la cuenta que ya enseñan Tiempo y Servicios, y que el importador guarde `depreciation_months = depreciation_years * 12`. (pacientes, y configuracion por el importador)
- `app/api/public/book/route.ts:544`. **Los pacientes no pueden reservar los servicios que se crearon en la aplicación desde que guarda en Convex.** La página los ofrece y al enviar contesta 400, porque les falta la marca `is_active`. Los nuevos ya se guardan con ella (`d79a134`). Los que ya existen siguen rechazados. Propuesta: rechazar solo cuando `service.is_active === false`. (pacientes)
- `hooks/use-treatments.ts:273-316` y `app/treatments/page.tsx:440-451,776`. **Un tratamiento guardado justo después de crear su servicio con el asistente rápido sale con precio $0.00 y 30 minutos**, aunque el servicio quedó bien. Lee la lista vieja de servicios. Propuesta: usar lo que devuelve `await servicesApi.get()`. (pacientes)
- `components/layouts/MobileHeader.tsx:27-48`, con el logo de `AppLayout.tsx:101-116`. **A 320 y 360 de ancho el botón del menú queda fuera de la pantalla** y el teléfono no tiene otra navegación. A 390 sale cortado. Reproducir: cualquier pantalla a 360 con un espacio y una clínica que sumen unas 25 letras, el botón va de 370 a 414. Propuesta probada en el navegador: `min-w-0 flex-1 overflow-hidden` en la caja del logo, `shrink-0` en la de los botones y `min-w-0` en el enlace. Sus nombres para lector de pantalla están en inglés. (base-visual)
- `contexts/workspace-context.tsx:272-276,440-460`. **Con mala señal, si falla una sola vez la lista de espacios de trabajo, la aplicación cree que la persona no tiene clínica y la manda a la bienvenida que ofrece crear una.** Reproducir: con la sesión iniciada abrir `/expenses` y cortar la primera petición a `/api/workspaces?list=true`. Propuesta: redirigir solo cuando el servidor contestó una lista vacía, y si falló mostrar un botón para intentar de nuevo. (configuracion)

### Al juntar esta rama con la de cálculo

Se hizo una copia aparte con las dos (`993b56c` y esta), sin unir las ramas. No hay choques de texto. Pasan las 565 pruebas cortas de costos y la revisión de tipos no trae errores nuevos. Los ocho puntos de su lista que caen en archivos de costos se repitieron en la aplicación: siete ya salían bien aquí, y el de las quincenas es una decisión, la 16 de abajo. Quedan dos cuentas iguales con distinto nombre, `summarizeAssets` aquí y `calculateTotalMonthlyDepreciation` allá, que dan el mismo número si antes se leen los nombres antiguos.

### base-visual

- `components/ui/select-with-create.tsx:192-241` y `category-select.tsx`. En el teléfono la lista de categorías queda cortada. A 360x740 "Otros" y "Nueva categoría" quedan debajo de la pantalla y solo se llega escribiendo en el buscador. Es la misma causa que la de servicios, más abajo.
- `components/ui/ConfirmDialog.tsx:65`. Un doble clic en confirmar lo manda dos veces mientras el cuadro se cierra. Propuesta: empezar `handleConfirm` con `if (!open) return`. En costos ya se evitó desde las pantallas.
- `components/ui/summary-cards.tsx:45`. Cuatro tarjetas a 1024 junto al menú cortan montos de más de un millón. Propuesta: `lg:grid-cols-2 xl:grid-cols-4`.
- `app/styles/base.css:174-178`. En modo oscuro todos los botones se ponen grises al pasar el ratón, también el azul de guardar y el rojo de eliminar. En el teléfono se quedan grises después de tocarlos. Propuesta: aplicar la regla solo a botones sin color propio y dentro de `@media (hover: hover)`.
- `components/ui/date-range-picker.tsx:114-128,163`. Con la aplicación en inglés el calendario sale en español. A 1280x800 el panel se sale por arriba y se corta "Hoy". "Todo el tiempo" y "Este año" terminan hoy y esconden lo que tiene fecha posterior. En Gastos ya se compensó. Propuesta: leer el idioma con `useLocale`, no mandar fecha final en "Todo el tiempo" y limitar el alto.
- `components/ui/form-field.tsx:314`. "No options available" está fijo en inglés. `messages/es.json:130`: "Jovenes" no lleva acento.
- `hooks/use-api.ts:85,101`. Si la dirección cambia mientras una respuesta viene en camino, la respuesta vieja reemplaza a la nueva. Después de una falla los datos quedan vacíos y la lista parece no tener nada.
- `components/ui/form-modal.tsx:104`. En pantallas bajas los botones de guardar y cancelar no se alcanzan. Reproducir: Nuevo tratamiento a 844x390. Propuesta: `flex flex-col` en el contenido. Las ventanas de costos ya lo piden por su cuenta.
- `components/ui/form-modal.tsx:60,61,111,216`, `mobile-modal.tsx:108` y `dialog.tsx:72`. Textos en inglés por defecto: "Cancel", "Save", "Close" y "Dialog content". Propuesta: `common.cancel`, `common.save` y `common.close`.
- `components/ui/form-modal.tsx`. Un toque fuera de la ventana, Escape o el botón Atrás del teléfono cierran y se pierde lo escrito, sin preguntar.
- `components/ui/form-modal.tsx`, pie de la ventana. Con el teclado del teléfono abierto (360x420) los dos botones apilados ocupan 140 puntos y del formulario se ven 109. Se puede escribir y llegar al final, pero incómodo. Propuesta: los dos botones en una sola línea cuando la pantalla es baja.
- `components/ui/mobile-modal.tsx:87-94`. Al abrir una ventana con el teclado, el tabulador sigue en la página de atrás. Propuesta: `contentRef.current?.focus({ preventScroll: true })` después de `preventDefault`. En costos se resolvió con `app/services/components/FocusedContent.tsx`, que entonces sobraría.
- `components/ui/mobile-modal.tsx:78,105-109,178`. La X mide 20x20 y el pie se corta entre 7 y 13 puntos en pantallas cortas. Propuesta: 44x44 y columna flexible con `min-h-0`.
- `components/ui/alert-dialog.tsx:21,39`. Una confirmación abierta desde un formulario queda detrás, porque usa `z-50` y el formulario `z-80`. Propuesta: `z-[90]` y `z-[100]`.
- `components/ui/select-with-create.tsx:192-241`. En el selector de servicio de un tratamiento, "Agregar Servicio" queda fuera de la pantalla con unos 25 servicios. Propuesta probada: `flex flex-col max-h-[var(--radix-popover-content-available-height)]` y dejar que la lista se encoja. En `:100,128,219,287,321` hay mensajes de prueba en la consola, y el de la 219 incluye el nombre del paciente. La búsqueda distingue acentos.
- `components/ui/smart-filters.tsx:579-580`. Un máximo de 19.99 deja fuera lo que cuesta $19.99, porque 19.99 por 100 da 1998.9999. Propuesta: `Math.round(Number(valor) * mult)`. En `:342,352` el filtro de minutos se enseña como dinero. El filtro de sí o no se dibuja y no filtra. Los botones miden 32 de alto.
- `components/ui/DataTable.tsx:129-138`. Al ordenar por nombre, lo que empieza con acento o minúscula queda al final. Propuesta: `localeCompare` sin distinguir acentos. En `:136,189,227` el círculo de carga no se ve (`border-3` no existe). En `:422` el botón redondo de Lara tapa "página siguiente" con más de 50 renglones. En `:431,443` hay textos en inglés.
- `components/ui/PageHeader.tsx:30,31,51`. Los botones no ceden espacio y tapan el título en tableta. En Servicios ya se resolvió desde la página.
- `components/ui/form-field.tsx:151-180,253`. Los errores salen en rojo y un lector de pantalla no los anuncia. Propuesta: `aria-invalid` y `aria-describedby`. Los campos miden 40 de alto en el teléfono.
- `components/ui/input.tsx`. Girar la rueda del ratón cambia el número que tiene el cursor, en toda la aplicación. En costos ya se evita con `components/pricing/leave-number-on-wheel.ts`.
- `app/styles/base.css:88` y `tailwind.config.ts:21`. En modo oscuro el borde de los campos casi no se distingue (contraste 1.06). Propuesta: dar a `--input` el valor de `--border` (0 0% 28%) y poner `borderColor.DEFAULT` en `hsl(var(--border))`.
- `components/ui/category-select.tsx:83`. En inglés las categorías que vienen con Laralis siguen en español.
- `components/ui/crud-page-layout.tsx:147,214` y `ConfirmDialog.tsx:100,121`. Textos fijos en un idioma: "¿Eliminar registro?", "Procesando...", "Dialog confirmation". El buscador queda angosto y pegado a la derecha a 360. El botón de agregar desaparece cuando una búsqueda no encuentra nada.
- `components/ui/ActionDropdown.tsx:40` y `dropdown-menu.tsx:91`. Los tres puntos miden 32x32 y cada opción 32 de alto.
- `components/ui/loading.tsx:68`. "Cargando..." escrito a mano, sale en español con la aplicación en inglés.
- `components/layouts/NavigationConfig.tsx:82` y `MobileBottomNav.tsx:80`. A la recepcionista se le ofrecen Insumos y Servicios y al entrar lee "Acceso Denegado".
- `components/layouts/ContextIndicator.tsx:43`. Quien tiene varias clínicas no puede cambiar de una a otra dentro de la aplicación. `BusinessSwitcher` existe y ninguna pantalla lo usa.
- `hooks/use-swr-crud.ts:184,194,199,228-230,255-258` y `hooks/use-crud-operations.ts:213`. Sin conexión la persona lee "Failed to fetch", y a veces "Missing prerequisites". `handleUpdate` y `handleDelete` no dicen la clínica. El error de carga no se expone, así que una lista que falló parece vacía.
- `hooks/use-toast.ts` con `app/layout.tsx:36`. Los avisos de `useToast` nunca se dibujan, porque solo está montado el otro sistema. Los usan `useApi`, `useSwrApi`, recetas, perfil y varias pantallas de configuración.
- `messages/es-overrides.json` tiene inglés en `actions.*`, y `messages/en-overrides.json` tiene español en `assets.form.*`. `common.createSuccess` dice "creado" para palabras femeninas.

### pacientes

- `hooks/use-treatments.ts:371,390`. Cuando un tratamiento no se guarda, el aviso dice `common.createError`. Propuesta: pasarle `entity`.
- Altas de pacientes y de tratamientos. Con mala señal, si el servidor guarda y la respuesta se pierde, volver a tocar Guardar puede crear lo mismo dos veces, como pasaba en Gastos. No se probó ahí. Propuesta: usar `useDialogSave` de `app/assets/use-dialog-save.ts`, que repite el identificador, y que la ruta devuelva el registro que ya tiene.
- `app/treatments/page.tsx:679,703`. Al editar un tratamiento, el precio y el saldo se redondean a pesos enteros. Uno de $809.55 queda en $810.00 con solo abrir y guardar. Propuesta: `price_cents / 100` sin redondear.
- `app/treatments/page.tsx:277` y `TreatmentForm.tsx`. Al elegir un servicio, el precio dice $0 y el margen 60, sea cual sea el servicio. Al guardar sí usa el del servicio. Propuesta: llenar los dos campos al elegir.
- `app/api/treatments/route.ts:246,616`. Un servicio sin insumos, como una valoración, no se puede registrar (contesta 412 y la persona lee "precondition_failed"). La regla del proyecto dice que un servicio no necesita insumos.
- `hooks/use-treatments.ts:288,305`. Lee `fixed_per_minute_cents` de `/api/settings/time`, que nunca lo ha devuelto. `snapshot_costs` se guarda con costo fijo 0. La columna `fixed_cost_per_minute_cents` sí queda bien. Propuesta: que la ruta llene `snapshot_costs` con sus propios números.
- `app/treatments/components/TreatmentForm.tsx:330-342`. Cada tecla en Duración y en Cantidad lanza un error en la página. Propuesta: `value` y `onChange` con `setValue` en lugar de `register`.
- `app/treatments/components/TreatmentForm.tsx:221,263`. Ofrece "Agregar Servicio" a quien no puede crearlos.
- `app/treatments/page.tsx:1017,1030,1056` y `hooks/use-treatments.ts:195,384,492`. Textos en inglés y sin acento: "Save", "Cancel", "Treatment creado exitosamente", "Duracion". `messages/es-overrides.json:441-442` tapa los textos correctos. Lo mismo en `use-patients.ts:40`, `use-medications.ts:48` y `use-prescriptions.ts:60`.
- `app/api/treatments/route.ts:241-275,546-557,603-669`. Los motivos por los que no se guarda están en inglés.

### calculo

- **Los equipos importados o comprados desde un gasto antiguo cuentan $0 en las pantallas de análisis.** Los primeros guardan los años en `depreciation_years`, y los segundos se llaman `acquisition_cost_cents` y `useful_life_years`. Activos, Costos fijos, Tiempo y Servicios ya los leen. En la rama de cálculo (`993b56c`) los pasan sin leer `app/api/equilibrium/route.ts:78`, `app/api/time/cost-per-minute/route.ts:29`, `app/api/analytics/break-even/route.ts:139` y `app/api/analytics/profit-analysis/route.ts:149,163`. Lo mismo en `lib/ai/ClinicSnapshotService.ts:740-758`, `lib/ai/actions/pricing-actions.ts:485-489`, `lib/ai/actions/analytics-actions.ts:114-118` y `lib/ai/data-tools/catalog.ts:148-155`. Un equipo de $240,000 a 5 años mueve el minuto de $4.24 a $4.72 en Servicios y deja el punto de equilibrio igual. Propuesta: `calculateTotalMonthlyDepreciation(rows.map(normalizeAssetRecord))`, con `normalizeAssetRecord` de `app/api/assets/asset-record.ts`.
- `app/api/treatments/route.ts:90` y `lib/ai/ClinicSnapshotService.ts:329,581-626`. Leen `work_days` antes que `working_days_per_month`. Con horarios guardados desde la aplicación toman el número viejo. Propuesta: `readWorkSchedule` de `lib/calc/time-settings.ts`, que está en la rama de cálculo.
- `lib/calc`: `calculateRequiredMargin` contesta 0 cuando el precio está por debajo del costo, así que una pérdida se lee como "sin ganancia". `calculateDiscountAmount` toma el descuento fijo en centavos y la aplicación lo guarda en pesos.
- `components/pricing/service-price.ts` tiene las reglas de descuento y recargo de la zona, con pruebas. Podría vivir en `lib/calc`.

### configuracion

- `lib/clinic.ts:296-306`. Con la sesión vencida y la galleta todavía guardada, las rutas contestan 500 y no 401. La persona lee "Intenta de nuevo" y no funciona hasta que recarga. Propuesta: `try` y `catch` alrededor de `getConvexAuthUserLegacyId()`, como en `lib/auth/server-auth.ts`.
- `lib/middleware/with-permission.ts:91-120` y `lib/permissions/check.ts:55-88`. Contestan en inglés ("Unauthorized", "You do not have permission: assets.delete"). Se lee al eliminar un activo o un costo fijo con la sesión terminada. Propuesta: traducir `message` y dejar `error` como está, porque `hooks/use-time-settings.ts` lo usa.
- `lib/export/checksum.ts:158`. La exportación de la clínica falla con 500 si un activo no trae `disposal_value_cents`. Propuesta: comparar con `!= null`.
- `components/layouts/NavigationConfig.tsx:132`. El administrador puede cambiar el tiempo de trabajo y no ve Tiempo en el menú. Propuesta: mostrarlo según `settings.view`.
- `app/api/setup/status/route.ts:51-52`. Dice que no hay costos fijos ni activos cuando los guardados no traen la marca `is_active`. Propuesta: contar todo lo que no tenga `is_active` en `false`.
- `contexts/workspace-context.tsx:330-341` con `GET /api/clinics`. A un miembro se le listan clínicas que no puede abrir y se escoge la primera, así que todo contesta 403.
- `hooks/use-current-clinic.ts` y `hooks/use-permissions.ts`. Usan la clínica guardada en el navegador, que otra pestaña pudo cambiar, y no la del encabezado. Además se piden de nuevo en cada pantalla. En costos se resolvió con `components/pricing/use-screen-clinic.ts`.
- `hooks/use-permissions.ts` y `components/auth/PermissionGate.tsx`. Una falla de red se lee como "Acceso Denegado". En costos se resolvió con `components/pricing/use-access.ts`.
- `lib/permissions/check.ts:58`. El mensaje de falta de permiso está en inglés y llega a los avisos.
- `lib/permissions/role-templates.ts:421`. El permiso `supplies.manage_stock` del asistente no sirve, ninguna ruta lo consulta.
- `hooks/use-onboarding.ts:140,148`, `app/onboarding/page.tsx:108-122` y `components/onboarding/ChecklistStep.tsx:52`. La configuración inicial enseña nombres internos ("Faltan: fixed_costs"), pide un requisito que no existe (`tariffs`) y tiene pasos solo en español.
- `messages/es.json:379-380`. La guía promete un "valor residual" y asignar activos a servicios. Ninguno existe.
- `app/setup/page.tsx:96,98,149,154`. Mensajes de prueba en la consola.

### panel

- `components/dashboard/BreakEvenProgress.tsx:59,174-191`. Después de guardar la meta del mes la tarjeta sigue con la anterior hasta recargar, y salen dos avisos. Propuesta: usar el `saveSettings` que ya tiene la página.
- `components/dashboard/CategoryBreakdown.tsx:140` y `app/api/analytics/planned-vs-actual/route.ts:175-179,306-310`. Textos fijos en inglés.
- `hooks/use-dashboard.ts:127-128`. El aviso de existencias bajas nunca aparece. Lee `data[4].supplies.lowStock` y la ruta contesta `lowStock` sin ese nivel.
- `app/api/dashboard/supplies/route.ts:25-32`. Un insumo sin mínimo guardado cuenta con 0 y el resto de la aplicación usa 10. El valor del inventario siempre es 0, porque lee campos que nadie guarda.
- `lib/notifications/product-push.ts:12,13,31,32`. La notificación de existencias bajas está solo en español, dice unidades cuando se cuentan porciones y usa 0 como mínimo.
- `app/api/analytics/inventory/alerts/route.ts:64`. Llama existencias bajas a que la caja traiga menos de 10 porciones. Ninguna pantalla la usa.

### velocidad

- `lib/convex/server.ts:133`. La lectura de recetas trae las de todas las clínicas, con un tope de 10,000 filas. Al pasar de ahí, un insumo en uso podría parecer libre y dejarse borrar. Propuesta: un índice por insumo en Convex.
- Cada pantalla pide varias veces `/api/clinics`, `/api/permissions/my`, `/api/auth/me` y `/api/workspaces`.

### lara

- **Consecuencia de esta rama.** `components/ai-assistant/EntryMode/GenericEntryFlow.tsx:161-166`. Los mensajes de los formularios de costos ahora son claves de traducción. Al faltar un dato, Lara enseñaba "name: Name is required" y ahora enseña "name: assets.validation.name". Propuesta: traducir cada mensaje como hace `components/pricing/use-field-error.ts` y decir el campo con su nombre en español.
- `app/api/actions/update-time-settings/route.ts:24-26`. Lara acepta 0% de productividad, 40 días o 30 horas. Con 0% el costo por minuto queda en cero. Propuesta: los límites de `zSettingsTime` en `lib/zod.ts`.
- `lib/ai/ClinicSnapshotService.ts:655`. Un servicio sin la marca `is_active` cuenta como "sin precio". En una clínica con pocos tratamientos, Lara dice que hacen falta 0 tratamientos para cubrir los costos cuando faltan 38. Propuesta: `s.is_active !== false`.
- `lib/ai/actions/analytics-actions.ts:98,116`. El punto de equilibrio de Lara se calcula con cero de depreciación para los equipos registrados en Activos, porque lee otros nombres de campo. Visto en el código, sin ejecutarlo. Propuesta: usar la lectura de `app/api/assets/asset-record.ts`.
- `app/api/actions/create-expense/route.ts:58` y `lib/ai/actions/pricing-actions.ts:833`. Lara acepta una categoría de otra clínica al registrar un gasto. Propuesta: rechazarla como hace `app/api/expenses/expense-links.ts`.
- `lib/ai/actions/pricing-actions.ts:128-135,327-337`. Al cambiar un precio escribe solo `price_cents`. Si el servicio tiene descuento, el precio anterior queda viejo y la siguiente edición lo regresa. Debe escribir también `original_price_cents` y `final_price_with_discount_cents`.

### Otras piezas

- `hooks/use-campaigns.ts:30`. No dice de qué clínica pide las campañas. Con otra pestaña en otra clínica, el formulario de gastos ofrece campañas ajenas. El servidor ya las rechaza al guardar. Propuesta: agregar `clinicId` a la dirección.
- `convex/lib/recurringDates.ts:66` y `lib/calc/recurringDates.test.ts:61`. `advanceNextDue` ya no la usa nadie y su prueba exige el error viejo, que el día 31 se quede en 28. Propuesta: borrar las dos.

## Cómo probarlo

1. `npm run dev:cloud` y entrar como `qa-owner@laralis.test`.
2. En Servicios, abrir uno con descuento, cambiar solo el nombre y guardar. El precio, el descuento y la receta siguen iguales.
3. En Insumos, subir el precio de uno que usen varios servicios. En Servicios sube el costo y baja el recargo real. El precio no se mueve.
4. En Costos fijos, borrar uno y mirar el costo por minuto en Tiempo y en Servicios.
5. En Gastos, desde un teléfono de 360 de ancho, registrar uno recurrente, tocar dos veces Guardar y ver que quedó uno solo.

Pruebas de la zona: `npx vitest run app/api/services app/api/supplies app/api/assets app/api/fixed-costs app/api/expenses app/api/categories app/api/settings/time app/services app/expenses app/supplies app/fixed-costs components/pricing components/services lib/requirements convex` desde `apps/dental`.

## Riesgos y marcha atrás

- No hay migraciones ni se reescribió ningún dato guardado. Los tratamientos conservan el precio y el costo del día en que se hicieron.
- Cada error va en su propio commit, así que se puede revertir uno sin tocar los demás. Los que cambian cómo se guardan los datos o quién puede entrar van separados de los de pantalla.
- Las ramas de Supabase que siguen en las rutas quedaron como estaban.

## Límites conocidos

- Si la base de datos falla justo entre las existencias y el gasto al corregir o borrar una compra, repetir la corrección mueve las existencias dos veces. Registrar una compra ya no tiene ese problema. Para cerrarlo hace falta una sola función de Convex que haga las dos cosas.
- Dos compras del mismo insumo en el mismo instante, desde dos aparatos, pueden perder un cambio de existencias. Es la misma causa.
- Si la respuesta de un guardado se pierde y la persona corrige el dato antes de repetir, quedan dos renglones, el primero y el corregido. Los dos se ven en la lista. Si repite sin corregir, queda uno.
- Sin conexión, al eliminar o editar desde una lista el aviso todavía dice "Failed to fetch". Sale de `hooks/use-swr-crud.ts`, de otra zona.
- Datos guardados antes de `5439d85` pueden traer una categoría llamada "[object Object]". No se reescribió nada guardado, se renombra o se borra desde Gestionar categorías.
- No se probó en un teléfono físico, en Safari ni con un teclado real en pantalla. Se usó Chrome con esos tamaños.

## Nota para el esquema

`docs/database` lo comparten las 8 ramas y no se tocó. Falta agregar allí dos campos nuevos y opcionales. No necesitan migración ni desplegar Convex.

- `categories.replaces_id`: la copia propia que hace un consultorio al renombrar una categoría que viene con Laralis apunta con él a la original.
- `supplies.last_stock_expense_id`: la última compra que se sumó a las existencias de ese insumo. Sirve para que repetir una compra que quedó a medias no la sume dos veces.

## Código sin uso que se encontró

No se borró, porque nadie lo pidió: `components/expenses/**`, `components/pricing/TariffDrawer.tsx`, `hooks/use-tariffs.ts`, `app/tariffs/components/**` y `app/tariffs/page.tsx.deprecated`. La dirección `/tariffs` ya manda a Servicios.
