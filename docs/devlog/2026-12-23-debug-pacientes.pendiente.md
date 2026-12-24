# Lo que falta en la zona de pacientes

Archivo de trabajo para que otra sesión pueda continuar desde esta rama. Se borra al entregar. Lo corregido hasta la segunda
búsqueda está explicado en `2026-12-23-debug-pacientes.md`, en esta misma carpeta.

Las rutas de archivo salen de `apps/dental/`. Las líneas son las del código en el commit `a92feb5`. Los nombres y las cantidades de
los ejemplos son inventados.

## Cómo está

- Se hicieron tres búsquedas usando la app con la clínica inventada. La primera dejó 461 errores confirmados en toda la app. La
  segunda encontró 96 más en esta zona y 29 en otras. La tercera encontró 54 en esta zona y 13 en otras.
- Los de las dos primeras búsquedas que caen en esta zona y tienen un arreglo claro ya están corregidos. Lo que quedó abierto está en
  "Límites" y en "Decisiones".
- De los 54 de la tercera, 31 están corregidos, 19 siguen abiertos y son los de la lista de abajo, y 4 son de los recordatorios, que
  Ismael dejó fuera.
- Ningún arreglo de la tercera búsqueda se ha visto todavía en la app compilada. Se comprobaron con sus pruebas. La última
  compilación que se usó es la del commit `0e5817f`.
- Con el código de `a92feb5`: pasan las 933 pruebas de la zona, en 85 archivos. Tipos: 173 errores, ninguno en esta zona (`main` trae
  187). Las pruebas completas no se han corrido.
- La revisión de otro agente terminó en `a92feb5`. Pidió once cambios, los once están hechos y no dejó nada pendiente. Lo que se
  cambie de aquí en adelante en datos, cobros o permisos sí necesita la suya.

## Qué falta

- [ ] Corregir los errores de "Errores de esta zona por corregir".
- [ ] Volver a compilar la app y usar en ella lo de "Corregido en la tercera búsqueda" y lo de "Comprobaciones que faltan".
- [ ] Repetir los cinco usos reales.
- [ ] Cuarta búsqueda, y las que hagan falta hasta dos seguidas sin errores nuevos. Hasta hoy ninguna salió limpia.
- [ ] Pruebas de Cypress de la zona: 01 a 06, 09, 14, 16, 17, 20, 22, 26 a 30, 33, 36 y 37.
- [ ] Pasar a `2026-12-23-debug-pacientes.md` lo de "Corregido en la tercera búsqueda" y las decisiones.
- [ ] Pruebas completas una sola vez: `npm run test:dental`, `npm run typecheck:dental`, `npm run i18n:check:dental`. Comparar con
      `main`, que ya trae 10 pruebas rotas y 187 errores de tipos.
- [ ] Borrar este archivo, dejar el árbol limpio y mandar el informe final.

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

- **Dónde:** `app/api/public/book/route.ts:627-651`, `678` y `758-775`, `app/api/public/book/form-tries.ts:33-51` (`keepLastTry`) y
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
  nuevo, porque el orden de creación decide quién pidió antes, y `book-route.test.ts:91-275` ya cubre estos casos.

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

## Límites que quedan

- Dos personas que cobran el mismo tratamiento, o dan de alta al mismo paciente, en la misma décima de segundo todavía se pueden
  pisar. Cerrarlo pide una función nueva en Convex y tocar `lib/convex/server.ts`, que es de otra zona.
- El número de receta no se repite porque `convex/migration.ts:111` lee la tabla entera y eso obliga a guardar una después de la
  otra. Quien quite esa lectura tiene que mover el número de receta a un solo paso de Convex en el mismo cambio.
- Google Calendar y los avisos de reservas no funcionan sobre Convex. Los avisos quedaron fuera por orden de Ismael.
- La lista de Recetas recuerda filtros y búsqueda, y no la página. `components/ui/DataTable.tsx` apaga el orden por columna cuando se
  le lleva la página desde fuera, y en Recetas ese orden sirve.

## Commits que llevan revisión

Datos, cobros o permisos: `7d0de91`, `4de00c6`, `fa6cc9b`, `3d46413`, `a380ea8`, `2b7c544`, `d955d68`, `bfb8311`, `9c15dab`,
`5d1b8ee`, `7b60d20`, `024f3ba`, `f3b0fb6`, `ed1a47e`, `861ec8a`, `50c2ce4`, `0522318`, `4304761`, `2372624`, `4972f99`,
`267edca`, `999712d`, `3817a62`, `41ddbc7`, `933e57d`, `ebd89bb`, `18d014f`, `043ce0e`, `937de3f`, `ddfafff`, `56e76e1`,
`95d0242`, `3384b5e`, `0515eec`, `10d17ce`, `f8250f2`, `f928b72`, `69e70b1`, `1d33bc7`, `33cb2f8`, `2163c12`, `87289db`,
`53d63b7`, `00265d6`, `8e44a70`, `ea22d41`, `4a580e3`, `7ebd5cb`, `39b23f0`, `c2323ad` y `c5bf705`. El `493e9e0` solo esconde
botones.

## Hay que desplegar Convex

Es opcional. `convex/treatmentList.ts` cambió y funciona con la versión publicada y con la nueva.

## Decisiones para Ismael

1. **Solicitudes de la página pública.** No hay pantalla para atenderlas. La hora queda apartada para otras reservas, el calendario
   la enseña libre, y al agendar ahí sale un aviso y el equipo decide. Además, quien puede confirmar no puede rechazar.
   Recomiendo enseñarlas en el calendario con Confirmar y Rechazar.
2. **Cita a futuro sin saldo marcado.** Hoy nace pagada completa. Ejemplo: se agenda para marzo una resina de $2,500, nadie marca
   saldo y queda como cobrada. La misma cita nace debiendo $2,500 si viene de una reserva. Recomiendo que las dos nazcan debiendo.
3. **Lo pagado cuando se cancela.** Un tratamiento de $1,000 ya cobrado se cancela sin preguntar nada y el dinero sale de los
   ingresos. Recomiendo preguntar si se devolvió.
4. **Reembolsar algo que nadie pagó.** Hoy se permite si está completado. Recomiendo pedir que haya algo cobrado.
5. **Subir el precio de algo pagado completo.** De $1,000 a $1,200, hoy lo pagado sube solo a $1,200. Recomiendo que quede debiendo
   $200, que es lo que ya pasa cuando quien edita no puede cobrar.
6. **La deuda del paciente** incluye el saldo de citas que todavía no se hacen. Recomiendo separar "por hacer" de "vencido".
7. **La asistente** no puede cambiar el estado ni cobrar, pero puede crear un tratamiento ya pagado. Recomiendo decidir si cobra.
8. **Dos pacientes con el mismo nombre.** Hoy se prohíbe. Recomiendo avisar y dejar guardar.
9. **Completado con fecha futura.** Hoy se acepta. Recomiendo avisar.
10. **Consulta de $0.** Se puede completar. Recomiendo dejarlo.
11. **Margen entre citas y cada cuánto se ofrece una hora** en la reserva pública.
12. **Pedir al menos un contacto al reservar.** Hoy se puede no dejar ninguno. Recomiendo pedir teléfono o correo.
13. **Mensaje de confirmación** que la dueña escribe en Ajustes: ahora sí se enseña. Conviene revisar lo que tenga escrito.
14. **Receta vencida.** Sigue como Activa. Recomiendo que se lea como Expirada, sin tocar lo guardado. El estado Dispensada no lo
    pone nadie.
15. **Notas adicionales de la receta.** Ahora se imprimen también al volver a descargar recetas viejas.
16. **Firma de la receta** solo en la última hoja. Con 14 medicamentos son 3 hojas en lugar de 4.
17. **Corregir el paciente de una receta.** Se permite y suelta el tratamiento que tenía ligado.
18. **Cancelar una receta** pide el permiso de borrar.
19. **Enter en un campo** guarda la receta.
20. **Media hora ocupada del calendario.** Tocarla abre el alta. Recomiendo dejarlo.
21. **Pago parcial en los ingresos del mes.** Ya estaba abierta en `tasks/`.
22. **Consulta gratis.** El formulario no deja guardarla Completada en $0 y el menú de estado sí. Recomiendo permitirlo en los dos.
23. **Reserva de quien solo coincide en parte del nombre** y trae el mismo teléfono. Hoy se une a esa ficha.
24. **Precio de una reserva** si el servicio cambió antes de confirmarla. Hoy se cobra el del día en que se confirma.
25. **Confirmar una reserva sin costos configurados.** Hoy se guarda con costo cero, y a mano no deja.
26. **Quien no puede cobrar** puede bajar lo pagado marcando saldo.
27. **Primera visita con fecha futura.** Hoy se acepta.
28. **Lo recién creado que no entra en la búsqueda o el filtro puesto** no se ve.
29. **Cambiar el paciente de un tratamiento** deja su receta en el expediente del otro.
30. **Nombre repetido escrito sin acentos.** No avisa y crea dos fichas.
31. **Ingresos y ganancia en Tratamientos.** Los ve quien en el Dashboard no tiene permiso.
32. **Pestaña Citas.** Empieza por la más lejana. Recomiendo que empiece por la más cercana.
33. **Fecha de una receta** en el futuro o de hace años. Hoy se acepta sin avisar.

## Ideas

Ordenar la lista de pacientes, filtrar por reembolsados, volver solo al calendario después de agendar desde ahí, catálogo de
medicamentos en la receta, notas para farmacia, filtros de recetas más compactos en el teléfono, repartir el abono entre varios
tratamientos iguales.

## Errores en archivos de otra zona

Hay además hallazgos de seguridad en archivos de otra zona. No se escriben aquí porque el repositorio es público. Van en el
informe final de esta sesión.

- `components/ui/form-field.tsx:128-138`: los campos numéricos registrados entregan el valor y no el evento. El número viejo se
  guarda al pulsar Enter. Afecta a `ServiceForm`, `SingleDiscountModal`, `BulkDiscountModal`, `DiscountModal` y
  `GlobalDiscountModal`. En `147-148` conviene poner por defecto fechas de 1900 a 2100, y falta `aria-invalid`.
- `components/services/ServiceQuickWizard.tsx:49` y `113`: enseña $0.00 si no se tocan los 30 minutos, y guarda el servicio con
  precio 0. En `289-292` enseña el error crudo del servidor.
- `lib/requirements/validators.ts:7`, `53` y `63`: cuenta un 403 como requisito faltante.
- `components/layouts/MobileHeader.tsx:27-33`: el menú queda fuera de la pantalla por debajo de 414. Arreglo probado:
  `min-w-0 flex-1 overflow-hidden` en el bloque del logo y `shrink-0` en los botones.
- `components/layouts/AppLayout.tsx:91-93`: devuelve vacío al empezar, 3.7 segundos en blanco con red lenta. En `96` y `196`,
  `overflow-x-hidden` impide fijar encabezados.
- `components/ui/form-modal.tsx`: `72-73` no detiene el envío y guarda el formulario de atrás, `104` deja Guardar fuera de la
  pantalla en alturas chicas. `components/ui/select-with-create.tsx:115` no encuentra sin acento y trae `console.log`.
- `components/ui/mobile-modal.tsx:87-94`: el foco se queda detrás de la ventana. `106` y `108`: X chica y en inglés. El botón
  Atrás del teléfono saca de la pantalla y borra lo escrito.
- `components/ui/smart-filters.tsx:64-83` y `106-108`: cuenta un filtro apagado como activo. `81`, `190-203`, `219`, `292`, `527`:
  controles de menos de 44 píxeles y fechas.
- `components/ui/DataTable.tsx:162-168`, `178-196`, `334-346`, `422`, `431-443`: flechas que no ordenan bien, sin `aria-sort`, y
  botones de página chicos y en inglés para el lector de pantalla.
- `components/ui/summary-cards.tsx:119-125`: corta importes grandes con cinco tarjetas en fila.
- `components/ui/ConfirmDialog.tsx:56-57` y `121`, `components/ui/sheet.tsx:69-71`, `components/ui/dialog.tsx:70-72`: textos fijos en
  español o inglés.
- `components/ui/error-state.tsx`: usa `common.retry`, que no existe.
- `hooks/use-swr-crud.ts:142-151`, `187-227`, `307`: avisos en inglés, doble aviso, y `loading` que borra la lista al filtrar.
- `hooks/use-permissions.ts:35` y `hooks/use-current-clinic.ts:17-20`: cada pieza repite la petición. El inicio pide `/api/clinics`
  unas diez veces.
- `hooks/use-toast.ts:139`: `toast()` no enseña nada en las pantallas con sonner.
- `hooks/use-dashboard.ts:290`: baja todos los tratamientos.
- `app/styles/base.css:24`, `81`, `94-96` y `174`, `app/globals.css:7`, `32-34` y `74-76`: rojo con contraste de 3.7, bordes casi
  blancos en oscuro, botones de color que se ponen grises al pasar el ratón, icono de fecha invisible en oscuro.
- `messages/es-overrides.json` y `messages/en-overrides.json`: pisan textos ya corregidos. En inglés sale "Completado", y en
  español salen "View", "Duracion", "NoPhone" y "DefaultUser".
- `app/settings/booking/BookingSettingsClient.tsx:131` y `193`: "Usar todos los servicios" deja la página pública sin ninguno.
  `135-138` y `247-253`: gira para siempre si no carga.
- `app/api/settings/booking/route.ts:98-106`: la dirección pública pierde las letras con acento.
- `app/api/expenses/[id]/route.ts:27-55` y `246-248`: editar un gasto que se repite vuelve a crear los meses pasados.
- `app/api/expenses/route.ts:40-66`: un gasto mensual del día 29 al 31 se salta meses cortos. `182-194` y `513-525`: un activo creado
  desde un gasto queda sin precio y la suma de Activos da NaN.
- `app/api/expenses/[id]/route.ts:222-231` y `ExpenseForm.tsx:299` y `312`: quitar insumo, costo fijo o campaña no se guarda.
- `app/api/team/custom-roles/route.ts:95-136`: crear un rol propio siempre da error.
- `lib/snapshots/storage.ts:482-503`: la copia de seguridad dice que se creó aunque falle.
- `app/api/reset/route.ts`: Reiniciar no funciona.
- `app/api/services/route.ts:140`: tope de 5000 en los insumos de servicios, y el costo por minuto no se redondea igual que en
  tratamientos.
- `convex/migration.ts:87-113` y `288-300`: buscar por número lee la tabla entera, y los medicamentos recetados se cortan en los
  10,000 más viejos.
- `lib/convex/server.ts:253-272` y `lib/clinic.ts:188`, `291-303`: una sesión vencida contesta 500 en lugar de 401.
- `middleware.ts:383-405`: cuando la sesión ya no se puede renovar, abrir cualquier pantalla da una página en blanco. La librería de
  entrada (`@convex-dev/auth/dist/nextjs/server/index.js:110-115`) envuelve la redirección con `NextResponse.next` y le quita el 307,
  así que el navegador recibe un 200 vacío con la dirección de entrar en la cabecera. Al recargar sí sale la pantalla de entrar. Pasa
  a los 30 días de haber entrado, o si se pierde la respuesta que renovaba la sesión. Propuesta: en `middleware()`, si la respuesta
  trae `location` y su estado no es una redirección, contestar `NextResponse.redirect` con las mismas cookies.
- `app/styles/base.css:88`: en oscuro `--input` vale `0 0% 14%` y la caja de casi todos los campos tiene un contraste de 1.03 a 1.06
  contra el fondo. No se ve dónde empieza un campo. Propuesta: `0 0% 28%`, como `--border`.
- `lib/format.ts:77-91`: una fecha mal guardada tumba la pantalla.
- `components/BusinessSwitcher.tsx:64`: al cambiar de clínica no avisa al contexto. Falta confirmarlo.
- `app/api/settings/preferences/route.ts:92-99`: entrar a Preferencias quita el modo oscuro.
- `i18n/request.ts:20`: sin idioma elegido la app sale en inglés.
- `app/layout.tsx:15` y `35`: sin título, y el chat de ayuda se monta también en la reserva pública, que además pide datos de sesión
  y recibe 401.
- `cypress/visual-baselines/public-booking-mobile-light.png` y `treatments-calendar-desktop-light`: hay que volver a tomarlas.
- `hooks/use-current-clinic.ts:13-37`: la app regresa sola a la primera clínica.
- `components/HeaderChrome.tsx:114` y `components/layouts/ContextIndicator.tsx:69-106`: quien tiene dos clínicas no encuentra cómo
  pasar a la otra.
- `components/ui/form-modal.tsx:138-152` y `components/auth/AuthForm.tsx:66-73`: con la página traducida por el navegador, entrar o
  guardar cualquier formulario tumba la pantalla. El mismo patrón está en 43 lugares.
- `lib/export/importer.ts:668`, `720` y `1352`: restaurar un respaldo pierde las notas de los pacientes, lo que pagaron y el folio de
  las recetas. En `248-275`, quien importa no recibe permisos y no puede abrir nada.
- `lib/calc/metrics.ts:113`: el Dashboard suma como ingreso el dinero reembolsado.
- `components/ai-assistant/MessageContent.tsx`: en un iPhone con iOS anterior a 16.4 no abre ninguna página.
- `app/`: faltan `error.tsx`, `global-error.tsx` y `not-found.tsx`. Sale una pantalla blanca en inglés.
- `components/ui/select-with-create.tsx:192` y `209`: en el teléfono el campo Buscar queda fuera de la pantalla.
- `components/ai-assistant/EntryMode/GenericEntryFlow.tsx`: registrar un tratamiento con Lara nunca guarda (`149-190`), habla en inglés
  (`65`, `183`, `253`, `328`) y en teléfonos de 360 no se ve el botón de enviar (`365-392`).
- `app/expenses/page.tsx:291`: enseña la clave `expenses.expenses.title`. `lib/types/expenses.ts:122-134`: errores en español con la
  app en inglés.
- `app/api/marketing/campaigns/route.ts:262-275`: se puede crear dos veces la misma campaña.
- `app/api/services/[id]/route.ts:500-503`: borrar un servicio con solicitudes pendientes no avisa.
- `app/services/page.tsx:105`: lo que se teclea en Duración después de corregir el nombre se pierde (`mode: 'onBlur'`), y el aviso en
  inglés sale de `lib/schemas.ts:110`.
- `app/auth/login/page.tsx:130`: Recordarme no está conectado a nada. Al cerrar el navegador hay que entrar otra vez.
- `hooks/use-auth.ts:90` y `app/page.tsx`: al entrar, doctora, asistente, recepción y consulta caen en un Dashboard que les dice
  Acceso Denegado. Propuesta: abrirles la primera pantalla de su menú.
- `components/ui/select-with-create.tsx`: buscar por teléfono dentro del selector de paciente dice Sin resultados cuando el nombre no
  se repite, porque solo mira la etiqueta.
