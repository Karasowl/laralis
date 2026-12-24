# Depuración de la zona de costos

Fecha: 2026-12-23. Rama: `claude/ismael-cloud-rules-bo7fsy`. Tareas relacionadas: TASK-20261223-convex-only-gaps (filas 13, 16, 32 y 37 en lo que toca a costos).

## Contexto

Laralis le dice a un consultorio dental cuánto le cuesta de verdad cada tratamiento y qué precio ponerle. Esta zona es la que hace esa cuenta: activos, costos fijos, tiempo de trabajo, insumos, servicios y gastos.

La cadena es esta. Lo que se desgasta un activo cada mes se suma a los costos fijos. Ese total se reparte entre los minutos que de verdad se trabajan y sale cuánto cuesta un minuto. Ese minuto por la duración del servicio, más los insumos de su receta, es el costo. Al costo se le suma un recargo, se le quita el descuento, y queda el precio que paga el paciente.

## Qué se hizo

Se usó la aplicación como la usaría la doctora, en teléfono, tableta y laptop, con los cinco roles, en español y en inglés, en claro y en oscuro. Cada error se reprodujo antes de tocar nada. Si era una cuenta o una ruta, primero se escribió la prueba que fallaba y después el arreglo. Al final de cada arreglo se volvió a usar la pantalla.

Quedaron corregidos 62 errores, agrupados abajo por pantalla. Los nombres, precios y clínicas de los ejemplos son inventados.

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

Los errores que corrigió el resto del equipo en esta parte se agregan al cerrar. Por ahora están en los mensajes de los commits.

## Activos, costos fijos y tiempo

Los errores que corrigió el resto del equipo en esta parte se agregan al cerrar. Por ahora están en los mensajes de los commits.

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

Los errores que corrigió el resto del equipo en esta parte se agregan al cerrar. Por ahora están en los mensajes de los commits.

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

## Código sin uso que se encontró

No se borró, porque nadie lo pidió: `components/expenses/**`, `components/pricing/TariffDrawer.tsx`, `hooks/use-tariffs.ts`, `app/tariffs/components/**` y `app/tariffs/page.tsx.deprecated`. La dirección `/tariffs` ya manda a Servicios.
