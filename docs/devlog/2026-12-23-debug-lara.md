# Depurar a Lara, la asistente de la clínica

**Tareas que cierra**: ninguna abierta en `tasks/`. Las sube quien junta las ocho ramas
**Versión**: la sube quien junta las ocho ramas

## Contexto

Ismael pidió depurar toda la app con ocho sesiones a la vez. Esta es la de Lara, que tiene dos ventanas: Consultas, donde
se le pregunta por la clínica y propone cambios, y Entradas, donde se crean registros hablando o escribiendo. Tenía dos
obligaciones: contestar con los mismos números que enseñan las pantallas y no guardar nunca algo que la persona no confirmó.

## Cómo se buscó

- Usando la app con un navegador de verdad y la clínica inventada, con cada tipo de usuario, en los tamaños del encargo, en
  claro y oscuro, en español e inglés, con el teclado abierto, sin internet y con el procesador cuatro veces más lento.
- Con respuestas simuladas del modelo para todo lo que se repite, y unas 60 preguntas reales para comprobar lo que Lara
  contesta de verdad. La voz se probó con el servicio real, de ida y de vuelta.
- Cada número se comparó con una cuenta hecha a mano sobre los registros y con el panel.
- Antes de la última ronda se juntaron las ocho ramas en una copia desechable, para comprobar que Lara y el panel dan lo mismo.
- Los cinco usos reales del encargo se repitieron con el código final.

En cada error se cuenta qué veía la persona, la causa, qué cambió y cómo se comprobó.

## Números

### Los totales sumaban citas canceladas y reembolsadas
- **Se veía:** Lara decía que los ingresos de los últimos 30 días eran más del triple de los reales, y contaba como pacientes
  nuevos a todos los que se habían capturado, aunque nunca hubieran venido.
- **Causa:** `ClinicSnapshotService` sumaba el precio de todos los tratamientos y contaba la fecha de captura.
- **Cambio:** los totales salen de funciones puras en `lib/ai/snapshot/`, que usan las de `lib/calc`. El ingreso es lo cobrado
  de los tratamientos completados y no reembolsados. Una persona es nueva el día de su primera cita, cuando ese día llega.
- **Comprobado:** 21 pruebas, la cuenta a mano y el panel con todas las ramas juntas. Coinciden ingresos, gastos, ganancia,
  utilidad bruta, atendidos, nuevos, utilidad por servicio y punto de equilibrio.

### Los números se quedaban viejos media hora
- **Se veía:** después de registrar un gasto, Lara seguía contestando con el total anterior.
- **Causa:** guardaba una copia de la clínica durante 30 minutos.
- **Cambio:** cada pregunta lee los registros en ese momento. La respuesta tarda lo mismo porque la copia era de 45 KB y ahora
  se manda la tercera parte.

### Confundía ganancia sobre el costo con margen
- **Se veía:** "margen de 580%" sin decir sobre qué, y servicios con precio que aparecían como sin precio.
- **Causa:** leía columnas viejas y usaba un solo nombre para dos medidas.
- **Cambio:** calcula el costo de hoy de cada servicio y siempre dice cuál de las dos medidas da.

### "Hoy" era el día de Londres
- **Se veía:** desde las seis de la tarde, "hoy" era mañana, al preguntar y al registrar.
- **Cambio:** el día sale de la hora de la Ciudad de México, igual que en el resto de la app.

## Cambios que Lara propone

Estos cambios tocan cómo se guardan los datos y llevan la revisión de otro agente.

### La tarjeta no enseñaba lo que se iba a guardar
- **Se veía:** precio actual en $0.00, nombres en inglés, y nada en los gastos, el horario o los cambios de varios precios.
- **Causa:** la tarjeta y el guardado hacían cuentas distintas, cada uno por su lado.
- **Cambio:** un solo plan calcula los valores de antes y de después. La tarjeta los enseña y al confirmar se guardan esos. Si
  los datos cambiaron mientras tanto, no se guarda nada y se avisa.

### Precios a medias
- **Se veía:** al cambiar un precio quedaban el precio de lista, la promoción y la ganancia de antes. Un aumento de varios
  precios guardaba fracciones de centavo, y uno de menos 150% dejaba todo en cero.
- **Cambio:** un precio nuevo es lo que paga el paciente y termina la promoción, y la tarjeta lo dice. Un aumento de varios
  precios conserva las promociones, redondea a centavos y rechaza los que quedarían en cero.
- **Comprobado:** proponer, rechazar, volver a pedir y confirmar con doble toque sobre un servicio con promoción. Rechazar no
  mueve nada y confirmar guarda una sola vez.

### Ajustar la ganancia nunca funcionaba
- **Se veía:** siempre contestaba que el servicio no tenía costo.
- **Causa:** leía el costo de columnas que ya nadie llena.

### Gastos con fechas imposibles
- **Se veía:** aceptaba "ayer" o el día 45 del mes 13, y después la pantalla de Gastos ya no abría.
- **Cambio:** valida fecha, monto y categoría de la propia clínica antes de enseñar la tarjeta.

### Doble toque y guardados a medias
- **Cambio:** cada tarjeta lleva un número, así que confirmarla dos veces da un solo registro. Si falla uno de varios precios,
  todos vuelven a como estaban y el aviso lo dice. Al deshacer solo se toca lo que escribió ese intento, nunca lo que guardó un
  reintento u otra persona.

### Decía "no se cambió nada" sin saberlo
- **Se veía:** si se perdía la conexión justo después de guardar, cerrar la tarjeta dejaba escrito que no había cambiado nada. La
  persona lo volvía a registrar.
- **Causa:** la tarjeta no distinguía un rechazo de una respuesta perdida, y su resultado se escribía en la conversación que
  estuviera a la vista, que podía ser otra.
- **Cambio:** el estado de cada tarjeta vive en su conversación. Si nadie sabe si se guardó, se dice, y se puede reintentar sin
  repetirlo.
- **Comprobado:** cortando la respuesta en el navegador después de guardar, y cambiando de conversación a la mitad.

## Permisos

También llevan la revisión de otro agente.

### Lara contaba lo que la persona no podía ver
- **Se veía:** un doctor sin permiso de finanzas recibía ingresos, gastos y punto de equilibrio.
- **Causa:** el resumen se armaba completo para cualquiera.
- **Cambio:** cada parte del resumen, cada tabla que Lara busca, cada acción y cada formulario piden su permiso. Al navegador ya
  solo llega la respuesta, y las respuestas no cargan imágenes de internet.

### Contestaba con los datos de otra clínica
- **Se veía:** al pedir una clínica a la que no se tiene acceso, contestaba con otra sin avisar.
- **Causa:** la función común cambia a una clínica permitida en lugar de negar.
- **Cambio:** `lib/ai/access.ts` niega.

### El botón aparecía a quien no podía usarlo
- **Cambio:** el botón y cada ventana salen solo con su permiso, y en Entradas cada quien ve los registros que puede crear.

## Conversación

### Se perdían partes de la respuesta
- **Se veía:** "Este mes ingresaste y gastaste $6,100.50", sin el primer monto. Y así se guardaba. Con internet lento la tarjeta
  de confirmar no aparecía nunca.
- **Causa:** la respuesta llega en pedazos y el lector tiraba los que venían cortados a la mitad.
- **Cambio:** un lector que junta los pedazos. Si la respuesta se corta, se dice, se conserva lo que llegó y se puede reintentar.
- **Comprobado:** 9 pruebas que cortan los mensajes en cualquier punto, incluso a la mitad de una letra con acento.

### Preguntas y respuestas en la conversación equivocada
- **Se veía:** la primera pregunta creaba dos conversaciones. Cambiar de conversación mientras contestaba ponía la respuesta
  en la otra. Preguntar antes de que terminara de abrirse la anterior borraba la pregunta.
- **Cambio:** cada respuesta pertenece a la conversación donde se preguntó y sigue ahí aunque la ventana se cierre. Una pregunta
  hecha mientras carga espera a lo que ya se había dicho y va después.

### Conversaciones de otro día que no abrían
- **Se veía:** error 404 al abrir una sesión guardada, y conversaciones vacías en la lista.
- **Causa:** la ruta buscaba en Supabase, que ya no existe.
- **Cambio:** lee de Convex. La conversación se crea con la primera pregunta, y al borrarla se borran sus mensajes. Los mensajes
  nuevos llevan su clínica y se leen por índice, sin recorrer la tabla completa. Las conversaciones de antes siguen abriendo.

### El título se cambiaba solo
- **Se veía:** si la persona renombraba una conversación recién creada, el título automático podía pisar el suyo.
- **Cambio:** el que escribió la persona se queda.

### Errores mudos o con detalles internos
- **Se veía:** burbujas vacías, o el texto en inglés del proveedor con el estado de su cuenta.
- **Cambio:** un mensaje claro para cada caso: sin internet, respuesta cortada, mucha demanda, sin permiso o sesión terminada.
  Detener y reintentar funcionan y no repiten la pregunta.

### El razonamiento salía en inglés
- **Cambio:** se pide en el idioma de la persona y, si llega en otro, no se muestra.

## Ventana

### No se podía cerrar en tableta
- **Se veía:** entre 640 y 768 de ancho el botón de cerrar quedaba fuera de la pantalla. Escape no cerraba.
- **Cambio:** ventana nueva con el mismo diseño, que cabe en la parte visible, cierra con Escape y regresa el foco al botón.

### Con el teclado abierto no se veía la conversación
- **Se veía:** quedaban entre 32 y 52 puntos para leer. En horizontal, 48.
- **Cambio:** en pantallas bajas el micrófono va junto al campo y el encabezado se reduce. Quedan 194 con el teclado abierto y
  284 en horizontal.
- **Comprobado:** medido en doce tamaños, sin desplazamiento horizontal y con controles de 44 puntos.

### La app entera se quedaba en blanco
- **Se veía:** al tocar a Lara por primera vez justo cuando se caía el internet, desaparecía toda la pantalla.
- **Causa:** la ventana se descarga al abrirla, y si fallaba nadie atrapaba el error.
- **Cambio:** avisa y se puede volver a tocar. Además empieza a descargarse mientras la persona elige.

### Lo demás
- Tablas, código y direcciones largas ya no se cortan ni mueven la pantalla de lado.
- Renombrar y borrar se ven en el teléfono, donde no existe pasar el ratón.
- Los textos fijos en español o en inglés pasaron a las traducciones.

## Voz

### Escuchar y dictar no funcionaban nunca
- **Se veía:** "Escuchar" no hacía nada y dictar terminaba en error.
- **Causa:** tres fallas a la vez. La política de seguridad de la app no deja sonar archivos generados, el nombre de la voz ya no
  existe en el servicio, y la grabación se mandaba en un formato que el servicio no lee.
- **Cambio:** el audio suena por otra vía que la política sí permite, se usan las voces vigentes en cada idioma y la grabación
  viaja tal cual.
- **Comprobado:** con el servicio real, dictando con una voz grabada dentro del navegador y escuchando una respuesta.

### La voz decía dólares
- **Cambio:** los montos se leen en pesos. Las respuestas largas se leen por partes y la primera es corta, para que empiece pronto.

### El micrófono quedaba encendido
- **Se veía:** al cerrar a Lara mientras grababa, seguía grabando.
- **Cambio:** se apaga al cerrar. Cada problema tiene su aviso: sin permiso, sin micrófono, ocupado, grabación corta o silencio.

## Modo Entradas

Toca cómo se guardan los datos y lleva la revisión de otro agente.

### Se guardaba algo distinto de lo que la persona decía
- **Se veía:** un servicio de $900 quedaba en $1,170. Un insumo de $500 podía quedar en $50,000. Un tratamiento quedaba en cero.
- **Causa:** se sumaba la ganancia encima del precio, se le pedían centavos al modelo en campos que guardan pesos, y el
  tratamiento no llevaba el precio del servicio.
- **Cambio:** una definición por formulario, que comparten el navegador y el servidor, y un guardado que manda lo mismo que cada
  pantalla. Un costo anual se guarda por mes y la vista previa lo dice.

### Un gasto podía quedar en otra clínica
- **Se veía:** con dos pestañas en clínicas distintas, un gasto, un activo o un costo fijo dictado en una se guardaba en la otra.
- **Causa:** esas tres rutas no leen la clínica del registro. Usan la de la dirección, o la última que abrió el navegador.
- **Cambio:** la clínica de la ventana va en la dirección de todos los registros.
- **Comprobado:** repetido antes del arreglo con dos pestañas, y otra vez después.

### Había registros que nunca se podían guardar
- **Se veía:** pedía "Patient Id" y "Service Id". Plataforma, categoría y clínica siempre fallaban. "Femenino" o "Anual" no se
  aceptaban.
- **Cambio:** se escoge por nombre al paciente, el servicio, la plataforma y la categoría, y "la luz" encuentra Electricidad. El
  espacio de trabajo se quitó de la lista porque necesita su configuración inicial.
- **Comprobado:** los trece tipos de registro, creados en la app con todas las ramas juntas.

### Se perdía lo escrito
- **Se veía:** si fallaba el guardado había que empezar de cero.
- **Cambio:** cerrar la ventana, un error o quedarse sin internet conservan las respuestas. Cancelar pregunta antes. Un doble
  toque guarda una vez, y si se pierde la respuesta del servidor se avisa que puede haberse guardado.

### Gastaba una consulta en cada dato
- **Cambio:** montos, fechas, teléfonos, correos y nombres claros se leen sin el modelo, también como los escribe la voz: "1250
  pesos con 50 centavos", "5 de mayo de 1990", "ana arroba ejemplo punto com".

## Lo que reportó la zona de cálculo sobre Lara

Se repitió cada caso contra el código de esta rama y ninguno sigue: un activo sin vida útil cuesta cero al mes, los días de trabajo
se leen de la columna que usa Tiempo, las citas canceladas, futuras y reembolsadas no suman, el punto de equilibrio sale de la regla
común y comparar periodos cuenta a los pacientes de cada uno. Los archivos que citaba ya no existen o se reescribieron.

Las reglas de `lib/ai/snapshot/` son las mismas que esa zona puso en `lib/calc`: `firstTreatmentDateByPatient`,
`treatmentCostCents` y `calculateVariableCostShare`. Cuando las ramas estén juntas se pueden usar esas y borrar las de aquí.

## Archivos principales

- `lib/ai/snapshot/`, `lib/ai/data-tools/`: números y búsquedas.
- `lib/ai/actions/`, `app/api/actions/`: plan, tarjeta y guardado de cada cambio.
- `lib/ai/entry/`, `lib/ai/contexts/EntityContextBuilder.ts`: formularios del modo Entradas.
- `lib/ai/access.ts`, `lib/ai/chat-store.ts`, `app/api/ai/`: permisos y conversaciones.
- `components/ai-assistant/`, `components/ui/action-confirm-card.tsx`: ventanas, voz y tarjeta.

## Cómo probarlo

1. `npm run dev:cloud` y entrar como dueña.
2. Preguntar "¿Cómo va el mes?" y comparar cada monto con el panel.
3. Pedir un precio nuevo para un servicio con promoción. Rechazar, volver a pedirlo y confirmar.
4. En Entradas, registrar un gasto "de ayer" por "la luz" y revisarlo en Gastos.
5. Repetir la primera pregunta con `qa-doctor@laralis.test`: no debe aparecer ningún monto de la clínica.

## Riesgos y cómo regresar

- No hay cambios en `convex/` ni migraciones. Regresar es revertir los commits de esta rama.
- La prueba de Cypress `42-lara-entry-mode` esperaba los nombres internos en inglés y los montos sin formato. Hay que
  actualizarla con el atributo `data-field`, que lleva el nombre del campo.
- Las conversaciones guardadas antes de este cambio llevan una copia completa de la clínica en cada respuesta. Ya no se manda
  al navegador, pero sigue ocupando espacio.

## Lo que queda para otras zonas

- `middleware.ts`: quien abre la app con la sesión terminada recibe una página en blanco y tiene que recargar. La respuesta lleva la
  dirección de la entrada pero con código 200. La biblioteca de sesiones pierde el código al renovar o borrar las cookies
  (`@convex-dev/auth/dist/nextjs/server/index.js`, línea 112). Propuesta: si la respuesta trae `location` y código 200, devolver
  una redirección con las mismas cookies. Repetido en la app local, sin comprobar en Vercel.
- `app/api/settings/time/route.ts`: guardar el horario borra los días de la semana elegidos, desde Tiempo y desde Lara. La rama de
  costos ya lo corrige.
- `app/api/categories/route.ts`: al crear una categoría usa la última clínica que abrió el navegador, aunque Lara mande la de su
  ventana. La rama de costos ya lo corrige.
- Repetir un guardado después de perder la respuesta solo queda protegido con los cambios de las ramas de pacientes y de costos,
  que reconocen el número que Lara ya manda.
- `next.config.mjs`: falta permitir audio generado en la política de seguridad. Lara ya no lo necesita, pero lo evita con un rodeo.
- `hooks/use-api.ts`: las pantallas que lo usan no se enteran de lo que Lara guarda hasta que se recargan. La rama de velocidad ya lo
  resuelve, porque comparte la misma memoria que Lara refresca al guardar.
- `convex/migration.ts`: abrir una conversación de antes de este cambio lee la tabla completa de mensajes, y cada respuesta vieja
  lleva una copia de la clínica. Con muchas puede pasar el límite de lectura de Convex. Propuesta: una consulta por sesión con su
  índice, que se agrega sin quitar nada. Las conversaciones nuevas ya no dependen de esto.
- Al juntar con la rama visual, agregar `<CloseOnBack />` dentro de `components/ai-assistant/AssistantDialog.tsx`, para que el botón
  Atrás del teléfono cierre a Lara. Probado en la copia con todas las ramas.
