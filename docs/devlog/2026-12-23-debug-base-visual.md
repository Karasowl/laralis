# Depuración de la base visual de Laralis

- Fecha: 2026-12-23
- Zona: `base-visual` (piezas que comparten todas las pantallas, menú, entrada a la cuenta, primer arranque, ayuda y textos)
- PR: ninguno. Los cambios quedan en la rama para revisión
- Tarea relacionada: ninguna abierta para esta zona

## Contexto

El encargo fue recorrer todas las pantallas en todos los tamaños y arreglar lo que comparten: ventanas, campos, selectores,
calendarios, tablas, filtros, avisos, menú, colores y textos. También la entrada, el registro, la contraseña olvidada y el
primer arranque de una clínica nueva. Todos los ejemplos son inventados o salen de las clínicas ficticias del entorno de
pruebas. Las rutas de archivo parten de `apps/dental`.

## Cómo se trabajó

1. **Antes de tocar nada** se guardaron capturas y medidas de cada pantalla en claro y oscuro, en diez tamaños: 320, 360, 390,
   430, 768, 844x390, 1024, 1280, 1440 y 1920.
2. **Uso de la app.** Un navegador real abrió cada ventana, llenó, guardó, canceló a la mitad, volvió atrás, recargó, abrió dos
   pestañas, cortó la conexión, puso el teclado del teléfono, la letra al 200% y un procesador lento.
3. **Reproducir primero.** Un hallazgo que no se repitió no se tocó. Si era lógica, primero se escribió una prueba que fallaba.
4. **Volver a mirar** la misma pantalla después de cada arreglo.
5. **Leer a las otras zonas.** Varias anotaron errores en estos archivos. Los que seguían vivos se reprodujeron y se arreglaron.

## Errores corregidos

### Lo que se guardaba mal o se podía perder

**1. Guardar una ventana pequeña guardaba también el formulario de atrás.**
Se veía: con un servicio a medio llenar, crear una categoría desde su selector guardaba también el servicio.
Causa: React avisa del envío a todos los formularios que contienen a la ventana.
Cambió: `components/ui/form-modal.tsx` corta el aviso y acepta un solo envío a la vez. Prueba: `form-modal.test.tsx`.
Commit c6b8b440.

**2. Un texto se guardaba como "[object Object]".**
Se veía: al editar la dirección de una clínica, la dirección quedaba escrita así.
Causa: unos formularios leen el texto y otros el evento del campo, y el campo solo entregaba el evento.
Cambió: `components/ui/form-field.tsx` sirve a los dos. Prueba: `form-field.test.tsx`. Commit 701a88fa.

**3. Los números se descomponían mientras se escribían.**
Se veía: escribir 24 encima de un 8 dejaba 124, y 12.50 dejaba 012.50. En otros campos, guardar con Enter mandaba el número
anterior.
Causa: cada tecla convertía el texto en número y lo volvía a pintar bajo el cursor.
Cambió: el campo enseña lo que la persona escribe y entrega el número. Commit 701a88fa.

**4. La rueda del ratón cambiaba los precios.**
Se veía: con el cursor en un precio de $100.00, bajar la página lo dejaba en $99.99.
Cambió: `components/providers/number-wheel-guard.tsx` lo evita en toda la app, también en los campos que no usan la pieza
compartida. La página se sigue moviendo. Commit 45d1da60.

**5. Un año escrito con dos cifras se guardaba como el año 90.**
Se veía: 15/03/90 quedaba como 15 de marzo del año 90, y ese registro ya no salía en ningún periodo.
Cambió: los campos de fecha aceptan de 1900 a 2100, y el navegador dice qué corregir. También con "Guardar y agregar otro", que se
saltaba esa revisión. Pruebas: `form-field.test.tsx`, `form-modal.test.tsx`. Commits b0c52d66, 2755e7f3 y e8d9bfbc.

**6. Borrar los datos de una clínica no exigía la palabra.**
Se veía: la ventana pedía escribir la palabra y el botón funcionaba sin escribirla.
Cambió: `components/ui/ConfirmDialog.tsx` puede tener el botón apagado. Prueba: `ConfirmDialog.test.tsx`. Commit e1161e65.

**7. Dos toques seguidos lo hacían dos veces.**
Se veía: en el primer arranque, dos toques en "Siguiente" creaban dos espacios de trabajo. En las confirmaciones, el segundo
toque caía mientras la ventana se cerraba.
Cambió: solo cuenta el primero. Commits 7b80fd8e y b1984795.

**8. Lo escrito se perdía al cerrar sin querer.**
Se veía: un toque fuera de la ventana, Escape, la X, arrastrarla o el botón Atrás del teléfono borraban un formulario a medias.
Cambió: si hay algo distinto de como se abrió, pregunta antes. Si no hay nada que perder, cierra directo. Atrás cierra la
ventana y no saca de la pantalla. Commits b1984795 y a7d47584.

### Entrar, salir y permisos

**9. Con red lenta, el correo y la contraseña podían quedar en la dirección del navegador.**
Causa: el formulario se podía mandar antes de que la página despertara.
Cambió: hasta entonces el botón espera, y lo que ya se había escrito se conserva. Prueba: `app/auth/login/page.test.tsx`.
Commit fecf6b9f.

**10. Cerrar sesión no siempre cerraba, y en el teléfono no había dónde.**
Causa: el navegador ignoraba la orden de borrar la sesión, y el menú del teléfono no traía el menú de la persona.
Cambió: se comprueba con el servidor que de verdad cerró, y si no, se avisa. El menú del teléfono ya trae la cuenta y la
salida. Pruebas: `use-auth.test.tsx`, `app/auth/logout/route.test.ts`. Commits a810c491 y c42117e4.

**11. Los errores al entrar no ayudaban.**
Se veía: textos en inglés o "Server Error" para una contraseña equivocada, y ningún aviso sin conexión. Un correo con mayúsculas
no entraba.
Cambió: cada paso tiene un mensaje que es cierto sea cual sea la causa, porque en producción el servidor no la dice. Prueba:
`auth-errors.test.ts`. Commit a810c491.

**12. Nadie explicaba el código que no llega.**
Se veía: la pantalla pedía un código y no decía de dónde sale ni qué hacer si no aparece.
Cambió: confirmar el correo y cambiar la contraseña dicen a qué correo se mandó, que puede tardar, que se revise la carpeta de
no deseados, cómo pedir otro y a quién escribir. El código se puede pegar con espacios. Commits a810c491 y
d4d4a9e5.

**13. Después de entrar no se volvía a la página que se quería abrir.**
Cambió: se vuelve, y solo si la página es de Laralis. Prueba: `safe-redirect.test.ts`. Commit a810c491.

**14. La invitación a un equipo salía vacía.**
Se veía: "Has sido invitado a unirte a" y nada más, el rol decía `invite.roles.undefined`, y una invitación vencida parecía
buena.
Causa: la pantalla nunca pedía los datos.
Cambió: enseña quién invita, a qué y con qué rol. Dice si venció, si ya se aceptó, si es para otro correo, o si falló la
conexión. Prueba: `InvitePageClient.test.tsx`. Commit 850558bd.

**15. "Acceso Denegado" cuando lo que falló era la conexión.**
Se veía: con una sola petición fallida, la dueña leía que no tenía permiso y perdía medio menú.
Cambió: dice que no se pudo comprobar y ofrece reintentar. Mientras comprueba hay un esqueleto, no una pantalla vacía. Prueba:
`PermissionGate.test.tsx`. Commits f548c9e7, be1e6c64 y 2f90b071.

**16. El menú ofrecía pantallas que no se pueden abrir.**
Se veía: recepción encontraba Insumos, y quien solo consulta, Mercadotecnia y Bandeja de entrada. Todas contestaban que no. Quien
administra podía cambiar el horario y no veía Tiempo.
Cambió: cada enlace sigue el permiso de su pantalla. Prueba: `NavigationConfig.test.ts`. Commits f548c9e7 y 2f90b071.

**17. Doctora, asistente, recepción y consulta entraban a un "Acceso Denegado".**
Causa: todos entran por el panel, y ellos no lo tienen.
Cambió: empiezan en la primera pantalla de su menú, por ejemplo Tratamientos. Commit 124d3c14.

**18. Tres páginas que solo sirven para programar estaban abiertas.**
Cambió: en producción contestan como una página que no existe. Commit e5ff91ba.

### Primer arranque

**19. Los errores salían lejos del campo, Enter no hacía nada y la X dejaba sin salida.** Ahora el mensaje sale junto a su campo,
Enter avanza, los espacios de más se quitan, y la salida es "Cerrar sesión". "Clínica Ñandú" ya no se convierte en `cl-nica-and`
en su dirección. Commit 7b80fd8e.

**20. La lista de configuración no dejaba volver a un paso ni salir al panel.** Los pasos terminados se abren para ajustar, y con
los cinco listos el botón al panel está siempre a la vista. Commits f8008d0d y c23272c5.

**21. Activos y costos fijos recién guardados salían como faltantes.** Causa: los registros nuevos no traen la marca de activo.
Prueba: `app/api/setup/status/route.test.ts`. Commit c78021db.

**22. Retomar y cancelar la configuración enseñaba códigos internos.** Ahora dice en qué quedó, y cancelar devuelve a la clínica
que ya funcionaba o cierra la sesión. Commits f8008d0d y a810c491.

### Ventanas y formularios

**23. Botones de guardar fuera de la pantalla.** Pasaba con el teléfono acostado, con el teclado abierto y en laptops bajas. Ahora
la ventana cabe siempre, solo se mueve el contenido, y en pantallas bajas los botones van después del último campo. El campo que
se está llenando se ve entero, con su etiqueta. Commits b1984795, c23272c5 y 3bd51b3a.

**24. "Guardar" parecía no hacer nada.** En pacientes, tratamientos y gastos, si faltaba un dato que quedaba arriba, en el teléfono
no se veía ningún aviso. Ahora la ventana va al primer campo con problema. Prueba: `form-modal.test.tsx`. Commit 45d1da60.

**25. Muchos avisos nunca salían.** Once piezas mandaban sus mensajes a un sistema que no estaba puesto. Ahora todos salen por el
mismo lugar, una sola vez, y con palabras para la persona: "No pudimos cargar todo" en lugar de "Internal server error". Prueba:
`use-toast.test.ts`. Commits b1984795 y 35dd2e94.

**26. El foco se quedaba detrás de la ventana.** Con teclado o lector de pantalla se seguía recorriendo la página de atrás. Ahora
entra a la ventana, y al cerrar vuelve al botón que la abrió. Las etiquetas, las ayudas y los errores se leen junto con su
campo. Commits b1984795 y 750a434d.

**27. Los selectores no se podían usar en el teléfono.** El buscador y "Agregar" quedaban fuera de la pantalla, y "pena" no
encontraba a Peña. Ahora la lista cede el espacio y se busca sin acentos. Si un registro tiene un valor que ya no está en la
lista, se enseña en vez de parecer vacío. Commit 750a434d.

**28. Los signos de ayuda no se abrían con el dedo.** Ahora un toque abre y otro cierra, y tienen nombre para el lector de
pantalla. Commit a7d47584.

**29. La app se caía si el navegador traducía la página.** Al entrar o al guardar salía la pantalla de error, y un monto cambiado
podía seguir enseñando el anterior. Laralis tiene sus propios idiomas, así que ahora pide al navegador que no la traduzca.
Commit b93668c4.

### Listas, filtros y fechas

**30. En el teléfono no se podía editar ni borrar en varias listas.** Las tarjetas no traían los tres puntos. Prueba:
`crud-page-layout.test.tsx`. Commit 31257a31.

**31. Buscar y ordenar fallaba con los acentos.** Ahora "maria pena" encuentra a María Peña, las palabras van en cualquier orden, y
Álvaro sale junto a Alberto. Las columnas se ordenan con el teclado. Pruebas: `DataTable.test.tsx`, `lib/utils.test.ts`.
Commit 31257a31.

**32. "Todo el tiempo" y "Este año" dejaban registros fuera.** Terminaban hoy, así que faltaban las citas agendadas y lo muy
antiguo. Ahora uno no tiene límites y el otro llega a diciembre. Los días se cuentan con la hora de aquí. Prueba:
`filter-data.test.ts`. Commit 324d84e0.

**33. Los filtros engañaban.** Un máximo de $19.99 dejaba fuera lo que cuesta $19.99, un filtro apagado contaba como puesto, los
minutos se enseñaban con signo de pesos, y cada tecla volvía a pedir la lista. Prueba: `smart-filters.test.tsx`. Commit 324d84e0.

**34. El periodo cambiaba de nombre.** El día 30, "Este mes" decía "Últimos 30 días", y un domingo "Esta semana" decía "Últimos 7
días". Un rango entre dos años dice los dos años. Prueba: `date-range.test.ts`. Commits 2f90b071 y 324d84e0.

**35. Con el teléfono acostado no se veían los días del calendario.** Ahora ahí sale la versión de teléfono. Commit 1612ae19.

### Menú, encabezado y pantallas sueltas

**36. El botón del menú quedaba fuera de la pantalla a 320 y 360 de ancho.** Sin él no hay otra forma de moverse. Los nombres largos
ceden el espacio. Con la letra al 200% también cabe. Commits c42117e4 y deed6f05.

**37. Cuatro segundos de pantalla vacía en un teléfono lento.** El menú, el encabezado y un esqueleto llegan con la primera
respuesta, y ya no parpadean al cambiar de pantalla. Commit c42117e4.

**38. Montos cortados y títulos aplastados.** En una laptop de 1024, una tarjeta de Gastos decía "-$37,40...". En Servicios los
botones dejaban 48 puntos para el título. Ahora un monto nunca pierde cifras y los botones bajan si no caben. Commit 2f90b071.

**39. Faltaban las pantallas de error.** Una dirección equivocada o una falla enseñaban texto en inglés del sistema. Ahora explican
qué pasó y cómo seguir. Cada pestaña del navegador dice en qué pantalla está. Commits b1984795, 7bb39838 y 4595c972.

**40. Ayuda, Facturación, Términos y Privacidad.** Perdían el menú, prometían atajos y un chat que no existen, enseñaban códigos, y
la fecha de los textos legales era siempre la de hoy. Commit 9613638c.

### Colores, letras y zonas para el dedo

**41. En oscuro casi no se veían los campos.** Bordes sin contraste, interruptores apagados invisibles, botones de color que se
volvían grises al pasar el ratón, y rojos y azules difíciles de leer. Commit 85641d2e.

**42. En claro, los números de color eran muy pálidos.** Verdes, ámbar, naranja y rojo en letra pequeña usan ahora el tono
siguiente. Commit a7d47584.

**43. Las etiquetas de color se volvían azules al pasar el ratón** y dejaban de leerse. En el teléfono, lo que se tocaba se quedaba
pintado. Commit 2f90b071.

**44. Controles chicos para el dedo.** Botones, casillas, interruptores, pestañas y tres puntos responden en 44 por 44 sin cambiar
su tamaño a la vista. Los iPhone ya no acercan la página al tocar un campo. Quien pide menos movimiento ya no ve animaciones.
Commits 85641d2e, 324d84e0 y a7d47584.

### Textos e idiomas

**45. Códigos en lugar de textos.** Aparecían 436 veces en el recorrido de antes. Se agregaron las claves que faltaban en los dos
idiomas y se quitaron los textos de relleno. Commits ecf4a279, b63817b8 y 99d72140.

**46. La primera visita salía en inglés.** También para quien reserva con un teléfono en español. Ahora se usa el idioma del
teléfono. Si la persona ya está escribiendo no se cambia en ese momento, para no borrarle nada. Prueba: `first-language.test.ts`.
Commit b93668c4.

**47. Los formularios regañaban en inglés.** "Name is required" y otros. Hay una sola traducción para todos, y quien quiera su
propio texto lo pone. Un número enorme dice que es demasiado grande. Prueba: `zod-messages.test.ts`. Commits 7bb39838, 45d1da60 y
72e870ef.

**48. "Paciente creado" y "Clínica creado".** Los avisos ya no dependen del género: "Clínica: se creó correctamente". Commit
31257a31.

**49. De la lista de la zona de cálculo.** Se reprodujeron los cuatro puntos que caían en estos archivos. El rango sin año de inicio
y el texto que faltaba en Tiempo ya estaban corregidos. En Punto de Equilibrio, "Gastos fijos mensuales" suma $46,800.00 de
costos y $2,000.00 de depreciación, y ahora dice "Fijos mensuales con depreciación". En inglés salía "Servicios" y "Ingresos", y
tres textos viejos tapaban los corregidos por otras zonas. Commit 030e85bc.

## Antes y después

Las mismas 51 pantallas en los diez tamaños, en claro y en oscuro. Son 888 vistas, medidas igual las dos veces:

| Qué se contó | Antes | Después |
| --- | --- | --- |
| Códigos en lugar de textos | 436 | 0 |
| Pantallas sin nombre en la pestaña | 165 | 0 |
| Pantallas que se mueven de lado | 12 | 2 |
| Controles de menos de 44 en teléfono y tableta | 1498 | 124 |
| Textos con poco contraste | 570 | 152 |
| Controles sin nombre para el lector de pantalla | 2448 | 984 |
| Textos cortados | 940 | 360 |
| Primera imagen en un teléfono lento | 4.0 s | 0.9 s |

Lo que queda está en pantallas que tienen su propia zona: notificaciones, reservas en línea, equipo, calendario y panel. El tiempo
hasta ver los datos no cambió, porque depende de las peticiones de cada pantalla. El teléfono lento es un procesador cuatro veces
más lento con 4G lenta.

## Usos reales probados

Con el código final, en un navegador de verdad y con datos ficticios recién sembrados:

1. **Entrar y recorrer las diez pantallas principales a 360 de ancho.** Correo, contraseña y menú del teléfono hasta Panel,
   Tratamientos, Pacientes, Gastos, Recetas, Servicios, Insumos, Mercadotecnia, Punto de Equilibrio y Configuración. Ninguna se
   mueve de lado, ninguna enseña códigos, y al llegar al final el botón de Lara no tapa nada.
2. **El formulario más largo con el teclado abierto.** Crear paciente a 360x400. Los ocho campos se ven enteros mientras se
   escriben. El botón Atrás pregunta antes de cerrar, y con "Seguir editando" los ocho siguen ahí, con acentos y eñes.
3. **Un formulario completo solo con teclado en laptop.** Agregar un insumo sin tocar el ratón: abrir, elegir la categoría, llenar,
   guardar. El orden de los campos es el que se ve, y al terminar el foco vuelve al botón "Agregar Insumo".
4. **De español a inglés y de claro a oscuro con la lista de tratamientos en pantalla, y de regreso.** Se conserva al recargar. Al volver,
   la pantalla quedó idéntica a la del principio.
5. **El primer arranque de una clínica nueva hasta el panel.** Cuenta nueva, espacio de trabajo, clínica, un activo, un costo fijo,
   el horario, un insumo y un servicio con su receta. Cada paso quedó marcado y el botón llevó al panel de esa clínica.

## Revisión

Una sola, de otro agente, y solo sobre los commits que tocan datos, acceso y permisos. Pidió un cambio en el orden de los permisos
que lee el menú, que está en `app/api/permissions/my` y ya viene resuelto en la rama de cuentas (ea08fc1f). También encontró que
"Guardar y agregar otro" no revisaba la fecha. Al corregirlo se revisó solo ese pedazo.

## Errores encontrados en archivos de otra zona

Casi todo lo anotado ya está resuelto en la rama de su zona: el precio de $0.00 del asistente rápido de servicios, la clínica
equivocada al guardar activos, las categorías mezcladas en costos fijos, la invitación de quien aún no tiene clínica, los pasos
de la configuración que rebotaban, el día de hoy invisible en el calendario y los textos de notificaciones y reservas. Quedan:

- `i18n/request.ts:20`. Sin idioma elegido el servidor contesta en inglés. La primera imagen sale así un momento, hasta que la
  página despierta. Cambio propuesto: leer `accept-language` y, si no dice nada, usar español.
- `hooks/use-categories.ts:37`. "Category created successfully" en inglés. Cambio propuesto: usar `common.createSuccess`.
- `cypress/support/commands.ts:117` y `:127` buscan el botón de idioma por un nombre en inglés, `Language:`. Por eso no se tradujo
  en `components/LanguageSwitcher.tsx`. Cambio propuesto: buscarlo por `data-testid`.

## Decisiones para Ismael

La app se quedó como estaba. Los ejemplos son inventados.

1. **¿Qué hace "Recordarme" al entrar?** Hoy nada. Ana la marca en su teléfono, cierra el navegador y al día siguiente tiene que
   entrar otra vez, igual que si no la hubiera marcado.
   - Opción A: que funcione. Marcada, la sesión dura 30 días. Sin marcar, termina al cerrar el navegador, que es lo correcto en la
     computadora de recepción.
   - Opción B: quitar la casilla.
   - Recomiendo A. Toca la entrada a la cuenta, así que lleva su revisión.
2. **¿Cómo se cambia de clínica?** El encabezado dice en qué clínica estás y no deja cambiarla. Luis tiene Centro y Norte. Para
   apuntar un gasto de $500 en Norte tiene que ir a Configuración, y si se le olvida, el gasto queda en Centro.
   - Opción A: tocar el nombre de la clínica abre la lista y se elige ahí.
   - Opción B: dejarlo solo en Configuración.
   - Recomiendo A.
3. **La política de privacidad nombra a otro proveedor.** Dice que los datos se guardan en Supabase, y hoy se guardan en Convex.
   - Opción A: corregir el nombre y la fecha del texto.
   - Opción B: decir "proveedores de nube" sin nombres, y no tener que cambiarlo otra vez.
   - Recomiendo A, porque un paciente puede preguntar dónde están sus datos. Al ser un texto legal, lo confirmas tú.
4. **¿Qué correos de contacto existen?** Los textos ofrecen soporte@, support@ y privacy@ de laralis.com. Si alguno no existe, quien
   escriba ahí no recibe respuesta. Recomiendo dejar uno solo que alguien lea.

## Para después

- En inglés, las categorías que vienen con Laralis siguen en español dentro del selector.
- Buscar a un paciente por teléfono dentro del selector. Hoy solo mira el nombre.
- Ordenar por columna cuando la página de la lista la lleva la pantalla, como en Recetas.
- Quitar piezas que ya nadie usa: `MobileBottomNav`, `HeaderChrome`, `NavigationClient`, `BusinessSwitcher`, `error-boundary`,
  `error-state`, y los pasos 3 a 5 del primer arranque, a los que no se llega.
- Mandar a cada pantalla solo sus textos. Hoy viajan todos en cada carga, unos 60 KB comprimidos.

## Textos nuevos

Son 160 claves nuevas en español y 122 en inglés. Las que más se ven: `common.discardChanges`, `common.errorPage`,
`common.notFoundPage`, `common.couldNotLoad`, `common.moreInfo`, `auth.errors`, `auth.resetPassword.notReceived`, `invite.otherEmail`,
`invite.notLoaded`, `permissions.unknown` y `validation.tooLarge`. De `es.json` salieron 262 que nadie usaba.

También se corrigieron `messages/es-overrides.json`, `messages/en-overrides.json` y `messages/tariffs.*.json`, porque sus textos tapan
a los demás, y se agregó `messages/global-error.json`.

## Convex, riesgos y cómo regresar

- No cambió nada en `convex/`. **No hay que desplegar Convex.**
- Ningún dato guardado se tocó.
- El navegador ya no ofrece traducir Laralis a otros idiomas. Quien necesite uno que no sea español o inglés no lo tendrá.
- Una fecha guardada antes con un año imposible pide corregirse al editar ese registro.
- Se borró `components/ui/toast.tsx`, que nadie usaba.
- Cada arreglo está en su commit, así que se puede revertir uno sin perder los demás. Los de datos, acceso y permisos van
  separados: c6b8b440, e1161e65, 701a88fa, 45d1da60, b0c52d66, 2755e7f3, e8d9bfbc, a810c491, 7b80fd8e, e5ff91ba, f548c9e7, be1e6c64,
  850558bd, fecf6b9f y 124d3c14.
