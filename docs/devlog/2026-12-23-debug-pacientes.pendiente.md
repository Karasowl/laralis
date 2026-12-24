# Lo que falta en la zona de pacientes

Archivo de trabajo para que otra sesión pueda continuar desde esta rama. Se borra al entregar. Lo corregido hasta la segunda
búsqueda está explicado en `2026-12-23-debug-pacientes.md`, en esta misma carpeta.

Las rutas de archivo salen de `apps/dental/`. Las líneas son las del código en el commit `a92feb5`. Los nombres y las cantidades de
los ejemplos son inventados. Los hallazgos de seguridad no se escriben aquí porque el repositorio es público: van en la
respuesta final de la sesión que los encontró.

## Cómo está

- Se hicieron tres búsquedas usando la app con la clínica inventada. La primera dejó 461 errores confirmados en toda la app. La
  segunda encontró 96 más en esta zona y 29 en otras. La tercera encontró 54 en esta zona y 13 en otras.
- Los de las dos primeras búsquedas que caen en esta zona y tienen un arreglo claro ya están corregidos. Lo que quedó abierto está en
  "Límites" y en "Decisiones".
- De los 54 de la tercera, 31 están corregidos, 19 siguen abiertos y 4 son de los recordatorios, que Ismael dejó fuera. En la lista de
  abajo algunos van juntos en una misma entrada, y se suman cuatro que salieron por otros caminos (12, 17, 18 y 19).
- Ningún arreglo de la tercera búsqueda se ha visto todavía en la app compilada. Se comprobaron con sus pruebas. La última
  compilación que se usó es la del commit `0e5817f`.
- Con el código de `a92feb5`: pasan las 933 pruebas de la zona, en 85 archivos. Tipos: 173 errores, ninguno en esta zona (`main` trae
  187). Las pruebas completas no se han corrido.
- Los guiones con los que se encontraron los errores no se guardaron en el repositorio. Los pasos para repetirlos están escritos en cada
  punto.
- La revisión de otro agente terminó en `a92feb5`. Pidió once cambios, los once están hechos y no dejó nada pendiente. Lo que se
  cambie de aquí en adelante en datos, cobros o permisos sí necesita la suya.

## Qué falta

- [ ] Corregir los errores de "Errores de esta zona por corregir".
- [ ] Volver a compilar la app y usar en ella lo de "Corregido en la tercera búsqueda y sin ver en la app" y lo de "Comprobaciones que
      faltan".
- [ ] Repetir los cinco usos reales.
- [ ] Cuarta búsqueda, y las que hagan falta hasta dos seguidas sin errores nuevos. Hasta hoy ninguna salió limpia.
- [ ] Pruebas de Cypress de la zona: 01 a 06, 09, 14, 16, 17, 20, 22, 26 a 30, 33, 36 y 37.
- [ ] Pasar a `2026-12-23-debug-pacientes.md` lo de "Corregido en la tercera búsqueda y sin ver en la app" y las decisiones.
- [ ] Pruebas completas una sola vez: `npm run test:dental`, `npm run typecheck:dental`, `npm run i18n:check:dental`. Comparar con
      `main`, que ya trae 10 pruebas rotas y 187 errores de tipos.
- [ ] Borrar este archivo, dejar el árbol limpio y mandar el informe final.

## Cómo imitar lo que hace falta para reproducir

- **App con datos inventados:** `npm run dev:cloud` levanta Convex local en el puerto 3210 y la app en el 3000. Las cuentas son
  `qa-owner`, `qa-admin`, `qa-doctor`, `qa-assistant`, `qa-receptionist` y `qa-viewer`, todas en `@laralis.test`, con la contraseña de
  `DEFAULT_PASSWORD` en `scripts/qa-stage-seed.mjs`.
- **Página traducida por el navegador:** `translatePage()` de `lib/patients/translated-page.ts` cambia cada texto suelto por un `<font>`,
  que es lo que hace Traducir en Chrome. Sirve en las pruebas y también pegada en la página.
- **Respuesta perdida:** dejar que la petición llegue al servidor y cortar la respuesta en el navegador. El dato queda guardado y la
  pantalla cree que falló.
- **Dos personas a la vez:** dos navegadores con dos cuentas. Para separar por milésimas, dos peticiones directas a la ruta.
- **Datos viejos:** Convex no pone valores por defecto, así que un campo que la app no escribe llega sin valor. Muchos de los errores
  de estas búsquedas salieron de ahí.

## Errores de esta zona por corregir

Van del más grave al más leve.

### 1. Con la página traducida por el navegador, el formulario de tratamiento tumba la pantalla (alta)

- **Dónde:** `components/ui/select.tsx:133`. `SelectItem` pone el texto suelto dentro del botón, y al abrir la lista o al quitar el
  campo React ya no lo encuentra. En esta zona se usa en `app/treatments/components/TreatmentForm.tsx:152` (campo
  `treatment-status`, por medio de `SelectField`) y en `app/prescriptions/components/PrescriptionFilters.tsx:45-55`.
- **Se reproduce:** con la página traducida (Chrome en el teléfono lo hace solo), en Tratamientos pulsar Agregar y cerrar con Escape
  sin escribir nada. También al tocar Estado con el formulario lleno, al abrir una cita desde el calendario y cerrarla, y en Recetas
  al tocar el filtro Estado. Toda la pantalla se cambia por "Application error: a client-side exception has occurred" y lo escrito se
  pierde. En una prueba se imita con `translatePage()`, de `lib/patients/translated-page.ts`.
- **Cambio:** la raíz es una línea del componente compartido, que es de otra zona:
  `<SelectPrimitive.ItemText><span>{children}</span></SelectPrimitive.ItemText>`. Se probó y lo arregla en toda la app. Si ese archivo
  no se puede tocar, en esta zona hay que poner el `<span>` dentro de cada `SelectItem` de `PrescriptionFilters.tsx`, y en
  `TreatmentForm.tsx` usar `Select` directo con `<span>`, conservando id, etiqueta, error, altura, ayuda y el estado apagado. Con
  prueba. Pulsar Guardar también cae, por `components/ui/form-modal.tsx`, que está en la lista de otras zonas.

### 2. Con Cantidad mayor que 1, el saldo escrito se le pone completo a cada tratamiento (media, dinero)

- **Dónde:** `app/api/treatments/route.ts:285-328` guarda en cada copia el precio y el saldo completos.
  `app/treatments/components/PricingFields.tsx:96` y `155` son las ayudas que no dicen que el monto es por cada uno.
- **Se reproduce:** Agregar tratamiento, Resina, Cantidad 3, precio 850.75. El paciente deja $2,000 y queda a deber $552.25. Marcar
  Tiene saldo pendiente, escribir 552.25 y guardar. Quedan tres tratamientos con $552.25 de saldo cada uno, así que el paciente
  aparece debiendo $1,656.75 en Pacientes y en Cuentas por Cobrar.
- **Cambio:** decirlo antes de guardar. Una función `sumOfCopies(quantity, amount)` en `app/treatments/treatment-form-values.ts` con
  su prueba, leer `quantity` con `useWatch`, y con más de uno cambiar `treatments.sale_price_helper` por "Es el precio de cada uno. Los
  3 suman $2,552.25." y `treatments.pendingBalance.helperText` por "Es lo que debe de cada uno. Por los 3 debe $1,656.75.", en los dos
  idiomas. Si conviene escribir el total y que la app lo reparta es la decisión 35.

### 3. Una alergia recién escrita no aparece en la ficha que otra persona ya tenía abierta (media)

- **Dónde:** `app/patients/[id]/page.tsx:41-48`. Los datos del paciente se piden una sola vez con `useApi`. Los tratamientos vienen de
  `useTreatments`, que sí se repite al volver a la app.
- **Se reproduce:** la doctora deja abierta la ficha en su tableta. Recepción, en otro aparato, agrega en las notas "Alergia a la
  penicilina" y corrige el teléfono. La doctora bloquea la tableta y vuelve. Los tratamientos se ponen al día y las notas y el
  teléfono siguen siendo los viejos hasta recargar. Como lo demás cambió, parece que todo está al día.
- **Cambio:** pedir al paciente con `hooks/use-swr-api.ts`, que se repite al volver. Si la segunda lectura falla, conservar lo que
  había. Si contesta que ya no existe, decirlo. Conservar los `data-testid` que usa la prueba 09 de Cypress.

### 4. Un paciente recién registrado no aparece en la receta que ya se estaba escribiendo (media)

- **Dónde:** `lib/patients/use-choices.ts:23` (`revalidateOnFocus: false`). La lista solo se pide al abrir la ventana.
- **Se reproduce:** Nueva Receta, escribir los medicamentos y buscar al paciente, que no está. Registrarlo en Pacientes desde otra
  pestaña u otra computadora, volver a la receta y buscarlo. Dice "Sin resultados" siempre. La única salida es cerrar sin guardar y
  perder los medicamentos.
- **Cambio:** quitar esa opción y volver a pedir la lista al abrir el selector de paciente. Las opciones que ya están siguen a la vista
  mientras llega la nueva.

### 5. Buscar o filtrar recetas desde la página 2 abre los resultados por el final (media)

- **Dónde:** `app/prescriptions/components/PrescriptionTable.tsx:65` y `132-135`. La página vive dentro de
  `components/ui/DataTable.tsx:75` y no se entera de que cambió la búsqueda.
- **Se reproduce:** con más de 50 recetas, pasar a la página 2 y escribir algo en la búsqueda o elegir Estado Activa. Queda en "51-83 /
  83, 2 / 2" y las 50 más recientes, que casi siempre son las que se buscan, quedan en la página anterior.
- **Cambio:** sin tocar `DataTable`, pasarle una lista vacía durante un repintado cuando cambian la búsqueda o los filtros (un estado
  `shownKey`, `useLayoutEffect(() => setShownKey(listKey), [listKey])` y `data={shownKey === listKey ? found : []}`). La otra forma es
  que `DataTable` reciba una propiedad como `resetPageKey` y vuelva a la primera página cuando cambie. Usar `key` es más corto, pero
  borra el orden que la persona eligió por columna.

### 6. Buscar un pedazo de teléfono que empieza con +52 no encuentra a nadie (media)

- **Dónde:** `lib/patients/patient-lookup.ts:27`. Se queda con los últimos 10 dígitos, y con un número a medias la lada del país sigue
  ahí.
- **Se reproduce:** un paciente con el teléfono "55 7000 0001". En Pacientes, buscar "+52 55 7000", que es lo que se copia de WhatsApp.
  Da 0, y "55 7000" sí lo encuentra. Quien teclea el número completo ve "0 pacientes" hasta el último dígito y puede registrar otra
  vez a alguien que ya existe.
- **Cambio:** si lo buscado empieza con `+52`, quitar `/^521?/` antes de cortar a 10 dígitos. Con "52 722 555 01", sin el signo, probar
  las dos formas. Pruebas: "+52 55 7000", "+52 1 722 555 01" y "52 722 555 01".

### 7. Dos intentos de la misma reserva que llegan a la vez pueden dejar guardado el teléfono viejo (baja, dato mal)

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

### 8. El alta rápida de paciente puede dejar dos fichas de la misma persona (baja, dato mal)

- **Dónde:** `app/treatments/components/TreatmentDialog.tsx:234-241`. `quickPatient` estrena identificador en cuanto cambia un dato.
- **Se reproduce:** Tratamientos, Agregar, Paciente, Agregar Paciente. Escribir "Rosita Mal" y pulsar Crear con una conexión que se
  corta después de que el servidor guardó. Sale "Vuelve a intentarlo, no se va a repetir". Corregir el apellido a "Bien" y pulsar Crear
  otra vez. Quedan "Rosita Mal" y "Rosita Bien". Si lo que se corrige es el teléfono, contesta que ya existe y queda el teléfono malo.
- **Cambio:** un identificador por cada vez que se abre esa ventana. Lo limpio es que `components/ui/select-with-create.tsx:121` lo cree
  al abrir y lo pase como segundo dato a `onCreateSubmit`. Desde esta zona, conservarlo mientras el nodo del último
  `[role="dialog"]` siga en la página. Guardar solo el último identificador no sirve, porque otra alta en el mismo tratamiento pisaría a
  la primera persona.

### 9. A un paciente viejo con un espacio en blanco de apellido no se le puede corregir el teléfono (baja)

- **Dónde:** `app/patients/patient-form-values.ts:37`.
- **Se reproduce:** un paciente guardado con apellido " ", que la app original aceptaba. Editar, cambiar el teléfono y Guardar. Dice
  "Escribe el apellido" y no guarda. Pasa lo mismo con una fecha de nacimiento vieja guardada en 2085.
- **Cambio:** `needsLastName = !patient || Boolean(patient.last_name?.trim())`. Lo que cubre todos los casos es que `PatientDialog` quite
  los errores de los campos que nadie tocó, como ya hace `TreatmentDialog`.

### 10. Los tratamientos de un solo paciente parecen los de toda la clínica (baja)

- **Dónde:** `app/treatments/page.tsx:98-100` (`knowsPatient`).
- **Se reproduce:** desde la ficha de un paciente, Ver Tratamientos, con `/api/patients` contestando 500 una vez. Las tarjetas y la
  tabla son las de ese paciente, y no sale "Mostrando tratamientos de" ni Quitar filtro. La dueña puede leer esos ingresos como el
  total de la clínica. Con red lenta y un paciente que otra persona acaba de registrar pasa lo contrario: dice que no está en esta
  clínica hasta que llega la lista nueva.
- **Cambio:** sacar el nombre también de las filas, que ya lo traen:
  `patients.find(...) ?? treatments.find((row) => row.patient?.id === patientFilter)?.patient`. Si no hay filas ni lista, enseñar el
  aviso sin nombre con Quitar filtro. Que `useChoices` diga si hay una lectura en camino, y esperarla antes de decir que no está.

### 11. El detalle abierto de una receta sigue enseñando la dosis vieja (baja)

- **Dónde:** `app/prescriptions/page.tsx:27` y `118`. `viewTarget` guarda una copia de la fila.
- **Se reproduce:** abrir Ver de una receta en el teléfono. Desde otra computadora cambiar la dosis de 1 cápsula a 2. Volver al
  teléfono: la lista de atrás se actualiza y el detalle sigue en 1 cápsula. Editar desde ahí termina siempre en "Esta receta cambió
  después de que la abriste".
- **Cambio:** `const viewed = viewTarget && (prescriptions.find(({ id }) => id === viewTarget.id) ?? viewTarget)`, y poner en su propio
  elemento los textos sueltos de `app/prescriptions/components/PrescriptionView.tsx` que ahora van a cambiar en pantalla.

### 12. La cita que tarda en abrir se pone encima de la ventana de cobrar a otro paciente (baja)

- **Dónde:** `app/treatments/components/use-dialog-from-address.ts:39`. Solo mira si hay otro formulario de tratamiento abierto.
- **Se reproduce:** con internet lento, tocar Editar en una cita del calendario. Mientras dice "Cargando..." abrir Registrar Pago de
  otro paciente y teclear 12. Llega la cita, se abre encima y se lleva el teclado. No se cobra ni se cambia nada solo.
- **Cambio:** no abrirla si hay otra ventana abierta (`paymentTarget`, `refundTarget` o `deleteTarget` de `app/treatments/page.tsx:112-114`,
  leídos desde una referencia para que valgan cuando llega la respuesta).

### 13. Con teclado, el cursor se pierde en tres casos (baja)

- **Dónde:** `app/treatments/components/window-helpers.ts` (`useWindowFocus` y `findRowMenus`) y
  `app/prescriptions/components/PrescriptionFilters.tsx:33-38`.
- **Se reproduce:** en Tratamientos con el filtro Pendiente, Editar una fila, ponerla en Completado y guardar con Enter: la fila sale de
  la lista y el cursor queda en ninguna parte. Lo mismo al cambiar el estado de una fila cuya vecina de abajo está reembolsada. En
  Recetas, al pulsar Limpiar con Enter, porque el botón desaparece.
- **Cambio:** que `useWindowFocus` guarde `[opener, ...findRowMenus(opener)]` al abrir, y al cerrar enfoque el primero que siga en la
  página y llame a `keepCursor`, igual que `useReturnFocus`. Que `findRowMenus` use el menú de Acciones cuando la fila vecina no tiene
  menú de estado. En Recetas, enfocar `prescriptions-status` después de limpiar.

### 14. El filtro Paciente de Tratamientos trae a todos sin orden alfabético (baja)

- **Dónde:** `app/treatments/page.tsx:168`.
- **Se reproduce:** con 600 pacientes, abrir el filtro Paciente. Salen del más nuevo al más viejo, cinco a la vez y sin buscador.
- **Cambio:** ordenar las opciones por nombre con `localeCompare`. El buscador dentro de la lista es de `components/ui/smart-filters.tsx`,
  de otra zona.

### 15. Los dos botones de "¿Cerrar sin guardar?" salen partidos en dos renglones (baja)

- **Dónde:** `app/treatments/components/DiscardDialog.tsx:57`.
- **Se reproduce:** a 820, 1280 o 1920 de ancho, Agregar Paciente, escribir algo y pulsar Escape. Se lee "Seguir / editando" y "Cerrar
  sin / guardar". En inglés también.
- **Cambio:** `maxWidth="sm"` por `maxWidth="md"`.

### 16. Con la página traducida, unos números se quedan con el valor viejo (baja)

- **Dónde:** textos sueltos junto a otro elemento, que React cambia cuando el navegador ya los sustituyó:
  `app/treatments/page.tsx:224` (Pagos pendientes), `app/treatments/components/treatment-columns.tsx:100` y `140`,
  `app/patients/components/patient-columns.tsx:83`, `139` y `162`, `app/patients/[id]/page.tsx:242`,
  `app/treatments/calendar/components/TodayAppointments.tsx:72` y `80`, `WeekView.tsx:99` y `MonthView.tsx:129` de esa misma carpeta,
  `app/treatments/components/ListControls.tsx:80`, `app/prescriptions/components/MedicationFields.tsx:57`, y Total y Pagado en
  `app/treatments/components/PaymentDialog.tsx:145` (una prueba busca `paid: $75.00`).
- **Se reproduce:** con Tratamientos traducido, registrar el pago completo de uno con saldo. La tarjeta Cuentas por Cobrar baja a 360 y
  el botón Pagos pendientes sigue diciendo 361.
- **Cambio:** meter cada texto en su `<span>`, o armarlo con una sola plantilla de texto.

### 17. El alta de tratamientos no atrapa sus propias fallas (baja, leído en el código)

- **Dónde:** `app/api/treatments/route.ts:568`. Devuelve `createTreatmentsInConvex(...)` sin `await` dentro del `try`, así que el `catch`
  de la línea 1022 no ve sus errores.
- **Se reproduce:** no se logró a propósito. Con la base muy cargada, dos altas contestaron 500 sin contenido, y en otra corrida pasó con
  otras dos. Al repetir no se duplicó nada.
- **Cambio:** `return await createTreatmentsInConvex(`.

### 18. Borrar un tratamiento deja ligadas su receta y su solicitud de reserva (baja)

- **Dónde:** `app/api/treatments/[id]/route.ts:534`, en la rama de Convex.
- **Se reproduce:** crear una receta ligada a un tratamiento y borrar el tratamiento. La receta se abre bien, y su `treatment_id` apunta
  a algo que ya no existe. Con una cita que salió de una reserva, la solicitud se queda confirmada con el id de la cita borrada.
- **Cambio:** al borrar, poner `treatment_id` en nulo en esas filas de `prescriptions` y de `public_bookings`.

### 19. Un tratamiento con el estado `no_show` enseña una clave interna (baja)

- **Dónde:** `app/treatments/components/StatusMenu.tsx:36` y `59`. La ruta acepta ese estado
  (`app/api/treatments/[id]/route.ts:37`) y no existe el texto `treatments.states.no_show`.
- **Se reproduce:** solo mandando ese estado por la API. Ninguna pantalla lo pone, así que importa si hay datos viejos con él.
- **Cambio:** enseñarlo como Cancelado, que es lo que hace el calendario, o agregar el texto "No asistió" en los dos idiomas.

### Sospechas de esta zona sin comprobar

- En la lista de Tratamientos, el globo de Saldo pendiente abierto con teclado no dejaba salir con Tab, había que pulsar Escape. Se vio
  una sola vez.
- Con el teclado del teléfono abierto (400 de alto), la parte visible del formulario de tratamiento queda en 84 a 110 píxeles.
- Borrar a un paciente que tiene una solicitud de reserva pendiente. Nadie lo probó.
- Dos pacientes viejos con el mismo nombre y el mismo teléfono, en los selectores. Nadie lo probó.
- Un tratamiento con fracciones de centavo en el precio no se podría reembolsar, contestaría 400. En la base local no hay ninguno, y en
  la de producción no se pudo revisar.

## Corregido en la tercera búsqueda y sin ver en la app

Son 30 commits. Cada uno tiene sus pruebas y pasó por la revisión. Falta verlos en la app compilada y contarlos en
`2026-12-23-debug-pacientes.md`.

**Reserva en línea**

- `c529659`: con un apellido repetido (López López), la cita y la deuda de la hija quedaban en la ficha de la mamá. Ver: reservar a nombre
  de la hija con el teléfono de la mamá y confirmar. Deben quedar dos fichas.
- `de374b6`: el iPhone escribe D’Acosta con otro apóstrofo, y eso abría una segunda ficha. Ver: reservar con ese apóstrofo teniendo ya la
  ficha con el sencillo.
- `3f7d975`: confirmar otra vez una solicitud a medias regresaba los datos ya corregidos, dos citas podían quedar en la misma hora y cada
  reserva de una hija con el correo de su mamá abría una ficha nueva.
- `913c1bb`: con padre e hijo del mismo nombre, la app elegía a uno. Ahora no elige a ninguno y abre ficha nueva.
- `4fe1c9d`: el nombre decide también cuando la solicitud ya venía ligada a una ficha.
- `de4aeee`: un envío que se quedó colgado llegaba después y borraba la hora ya enviada o regresaba el teléfono equivocado, y recargar la
  página tras perder la respuesta dejaba dos solicitudes. Ver: cortar la respuesta, corregir el teléfono, reenviar y recargar.
- `01118b1`: con dos reservas hechas, volver con Atrás a la primera confirmación enseñaba los datos de la segunda. Agendar otra cita abría
  la lista de servicios a la mitad.
- `801cc97`: abrir la confirmación otro día no decía de qué clínica era. Ver: copiar la dirección y abrirla en otra pestaña.
- `4aa3ea5`: un servicio dado de alta en la app salía en la página y nadie lo podía reservar. Ver: crear un servicio, publicarlo y
  reservarlo.
- `bc321cc`: volver a mandar una solicitud rechazada decía que se había enviado y a la clínica no le llegaba nada.

**Cobros y reembolsos**

- `ff3dc01`: dejar apretado Enter al cobrar abría el cobro del siguiente paciente, y otro Enter se lo cobraba. Ver con la cuenta de
  recepción.
- `b10786d`: escribir el monto detrás del saldo (850.75300) cobraba todo. Ahora el primer toque selecciona el monto y no se aceptan más de
  dos decimales.
- `3ee38c9`: quien no puede cobrar escribía 100 en lugar de 1000, y al corregirlo el paciente quedaba debiendo 900 ya pagados. Usa el campo
  nuevo `treatments.paid_before_lower_price_cents`.
- `319778a`: lo recordado del precio se olvida cuando quien lo baja sí puede cobrar, para no perdonar una deuda después.
- `657f8a5`: cobrar un tratamiento viejo que no traía anotado lo pagado perdía lo que el paciente ya había dado.
- `ba8a3bc`: un cambio de dinero guardado cuya respuesta se perdió contestaba que el saldo había cambiado. Era su propio cambio.
- `22c15d2`: si alguien cobraba con la ventana de Reembolsar abierta, la ventana seguía con la cantidad vieja.
- `2e82d22`: reembolsar algo que otra persona acababa de borrar dejaba la ventana abierta sin salida.

**Formularios de pacientes, tratamientos y recetas**

- `254cb58`: con la página traducida, cambiar el origen del paciente tumbaba la pantalla.
- `6fb501f`: dos personas con el mismo formulario abierto se borraban las notas o los medicamentos. Ahora sale "Esto cambió" con el texto de
  las dos. Ver también en teléfono, en claro y en oscuro.
- `07150ac`: tras perder la respuesta, regresar el dato a como estaba y guardar cerraba la ventana y dejaba lo equivocado. Tampoco se
  guarda nunca en la receta de otro paciente.
- `3186dd6`: lo mismo con los medicamentos nuevos de una receta.
- `d1a5135`: guardar otra vez conserva el paciente corregido y el abono que otra persona registró mientras tanto.
- `ea5f8f2`: un signo que el PDF no imprime juntaba cifras ("①500 mg" salía "1500 mg") y las viñetas de Word salían como interrogación.
  Ver: descargar el PDF de una receta con esos signos.
- `498a303` y `a8b8d57`: el formulario avisaba que la cita chocaba consigo misma.
- `f23cef8`: cuando falta configurar algo, los enlaces quedaban escondidos arriba del formulario. Ver en un teléfono lento.
- `d2eb744` y `afc7d97`: un error seguía en rojo después de corregirlo desde otro campo, y un tratamiento nuevo se abría con los errores
  del anterior.
- `a92feb5`: un paciente de alta rápida se quedaba con una primera visita que no ocurrió cuando se corregía su tratamiento de hoy.

## Comprobaciones que faltan

En la app compilada:

- Los cinco usos reales y el de copiar y pegar, repetidos con todo lo anterior.
- Que la cuenta de doctor cambie un precio con deuda y no pueda bajar el saldo.
- El aviso "Esto cambió" con texto y con paciente, en teléfono, en claro y en oscuro.
- La ficha a 768 y 1024. Ficha, Pacientes y Tratamientos en claro a 390, 430, 844x390 y de 1280 a 1920. Calendario y Recetas en inglés.
  Las ventanas a 390, 820, 1024 y 1440. Nombres completos en el calendario a 320, 360 y 1280.
- Borrar a un paciente con una solicitud pendiente.
- Confirmar y rechazar la misma solicitud a la vez. Dos personas que cambian a la vez la vigencia, el médico o la cédula de una receta.
- Una cita que tarda en abrir mientras se escribe otra.
- Identificadores que no son texto, que deben contestar 400.

No se pudo comprobar desde aquí: iPhone, Safari, Firefox y lector de pantalla reales, el traductor real de Chrome, la impresión en papel,
los envíos, la IA de Lara y más de 2,000 tratamientos reales.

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
- Los datos cortos de un formulario se guardan completos y gana la última persona que guarda. Las notas y los medicamentos sí avisan.
- Mandando datos a mano a las rutas, fuera de la app, una hora que no es de las ofrecidas se acepta, un precio enorme contesta 500 en
  lugar de 400, y un primer envío del alta de paciente que llegue después de la corrección la pisa.

## Commits que llevan revisión

Datos, cobros o permisos: `7d0de91`, `4de00c6`, `fa6cc9b`, `3d46413`, `a380ea8`, `2b7c544`, `d955d68`, `bfb8311`, `9c15dab`,
`5d1b8ee`, `7b60d20`, `024f3ba`, `f3b0fb6`, `ed1a47e`, `861ec8a`, `50c2ce4`, `0522318`, `4304761`, `2372624`, `4972f99`,
`267edca`, `999712d`, `3817a62`, `41ddbc7`, `933e57d`, `ebd89bb`, `18d014f`, `043ce0e`, `937de3f`, `ddfafff`, `56e76e1`,
`95d0242`, `3384b5e`, `0515eec`, `10d17ce`, `f8250f2`, `f928b72`, `69e70b1`, `1d33bc7`, `33cb2f8`, `2163c12`, `87289db`,
`53d63b7`, `00265d6`, `8e44a70`, `ea22d41`, `4a580e3`, `7ebd5cb`, `39b23f0`, `c2323ad`, `c5bf705`, `c0c4d35`, `c529659`,
`ff3dc01`, `3ee38c9`, `de374b6`, `3f7d975`, `319778a`, `913c1bb`, `de4aeee`, `b10786d`, `657f8a5`, `ba8a3bc`, `4aa3ea5`,
`bc321cc`, `4fe1c9d`, `22c15d2`, `6fb501f`, `07150ac`, `3186dd6`, `d1a5135`, `ea5f8f2` y `a92feb5`. El `493e9e0` solo esconde
botones.

La revisión tuvo dos vueltas. La primera cubrió hasta `56e76e1` y pidió ocho cambios. La segunda cubrió el resto hasta `a92feb5`, que es
el último commit de código, y pidió once. Los diecinueve están hechos. La segunda usó las rutas y las ventanas reales en una copia, con
1,600 familias inventadas, 19,568 cambios de dinero al azar, 3,200 citas vencidas con cortes, 1,271 lecturas de recetas con cortes y
200,000 textos al azar en el PDF. No encontró fichas equivocadas, pagos ni deudas inventadas, ni recetas mezcladas.

## Hay que desplegar Convex

Es opcional. Cambió `convex/treatmentList.ts` y funciona con la versión publicada y con la nueva. Hasta que se despliegue, en
Tratamientos no se encuentra un apellido con apóstrofo si se busca escrito sin él.

`convex/bookingAvailability.ts` tiene `checkSlotAvailable`, que esta rama ya no llama. La versión publicada de la app sí la llama, así que
no hay que quitarla hasta que esta rama esté publicada.

Campos nuevos que escriben las rutas y que Convex acepta sin migración: `prescriptions.item_ids`,
`treatments.paid_before_lower_price_cents` y `public_bookings.request_attempt`.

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
- **Recomiendo A ahora,** que es el error 2 de la lista de arriba, y B después.

## Ideas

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
  guardar un paciente, una cita o un gasto. Sale "Application error". El paciente sí se guardó y parece que no. La causa es un texto suelto
  junto a un icono que aparece y desaparece. Cambio en cada lugar: un `<span>` alrededor del texto. Protección general, ya probada, en
  `app/layout.tsx` antes de cargar la app: que `Node.prototype.removeChild` devuelva el nodo sin error si ya no es hijo de ese elemento, y
  que `insertBefore` lo ponga al final si la referencia ya no está. El mismo patrón sigue en estos lugares:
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
- **Detalles del selector** (baja). `components/ui/select-with-create.tsx`: en `188` un nombre largo se encima con el campo de abajo
  (`<span className="truncate">`, probado), dibuja todas las opciones de golpe y con 386 pacientes en un teléfono lento se detiene 801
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
  dibuja. Se reproduce guardando con la API contestando 500, y también cuando sale bien. Cambio, probado: que `toast()` llame a sonner con un id propio.
  A la vez, dejar `showErrorToast` apagado por defecto en `hooks/use-api.ts:44` y `hooks/use-swr-api.ts:173`, o saldrán avisos dobles.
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
