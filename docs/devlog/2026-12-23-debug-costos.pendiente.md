# Pendientes de la zona de costos

Guardado el 24 de diciembre de 2026 para que el trabajo siga en otra cuenta, desde esta misma rama. Las rutas parten de `apps/dental`.

- Lo ya corregido está en `2026-12-23-debug-costos.md`, con su causa y cómo se comprobó. Ahí también están las 30 decisiones para Ismael (de la 19 a la 30 son nuevas), los límites conocidos, los commits que tocan datos, lo que hay que desplegar en Convex, los cuatro campos nuevos del esquema y cómo unir esta rama con las otras siete.
- Lo que toca seguridad se entrega aparte, en el mensaje final de la sesión, porque este repositorio es público.
- Este archivo se borra al entregar. Antes, la parte "Encontrado en archivos de otra zona" pasa al devlog.

## Por dónde seguir

1. Arreglar lo que dejó roto el último commit: dos pruebas y un error de tipos. Está en "Código a medias".
2. Corregir lo que quedó abierto en "Encontrado en esta zona y sin corregir".
3. Hacer una versión de producción nueva y ver ahí lo que está en "Corregido y subido, falta verlo".
4. Correr el informe de rapidez, que nunca se corrió. Va solo, con nadie más usando la máquina.
5. Repetir las pasadas de búsqueda hasta que dos seguidas no encuentren nada nuevo. La primera terminó, menos rapidez. La segunda no empezó.
6. Con el código final, los cinco usos reales, la unión de prueba con las otras siete ramas y las pruebas completas, una sola vez.

## El encargo en corto

- Depurar la zona de costos usando la aplicación, no solo leyendo código: activos, costos fijos, tiempo, insumos, servicios y gastos. Es una de 8 zonas a la vez, y otra sesión junta las 8 ramas.
- Se editan solo los archivos de la zona: `app/{assets,fixed-costs,time,supplies,services,tariffs,expenses}`, `components/{services,pricing,expenses}`, sus rutas en `app/api` más `categories`, `settings/time` y `cron/recurring-expenses`, `convex/recurringExpenses.ts`, `lib/types/expenses.ts`, `lib/requirements`, los textos de gastos y tarifas, y los hooks `use-fixed-costs`, `use-supplies`, `use-services`, `use-tariffs`, `use-time-settings`, `use-expenses` y `use-categories`. Aparte se puede agregar o corregir lo propio en `messages/{en,es}.json`, `lib/zod.ts`, `lib/schemas.ts`, `lib/validation*` y `lib/types.ts`.
- No se tocan `package.json`, `tasks/**`, `CLAUDE.md`, `.claude/**`, `VersionBadge.tsx`, `messages/version.*`, ni archivos de otra zona. Lo que esté mal ahí se anota.
- Ni pull request, ni merge, ni `main`, ni publicar. Sin dependencias ni funciones nuevas. Sin reescribir datos guardados. Convex solo se agrega, no se renombra ni se quita.
- Lo que tiene dos formas defendibles se anota como decisión para Ismael y no se cambia.
- Los commits que tocan datos, cobros, acceso o permisos van aparte y llevan una sola revisión.
- Termina cuando dos pasadas completas seguidas no encuentran errores nuevos.
- Entrega: rama subida con el árbol limpio, el devlog, y un mensaje final en español cuya última línea es `CHECKPOINT_READY <sha>`.

## Código a medias: commit `767e1de5`

Son cuatro arreglos escritos que nadie ha visto en la aplicación. La última vez que se corrieron las pruebas de `app/services` y `components/services` pasaron 231 y fallaron 2.

### Qué corrige

- **El aviso de la falla anterior se quedaba después de corregir el campo.** `components/services/QuickSupplyForm.tsx`, `components/services/ScheduleStep.tsx`, `app/services/components/CategoryModal.tsx` y `app/services/components/CategoryItem.tsx`. Se reproduce en Tratamientos, Nuevo tratamiento, Agregar Servicio: en la receta se escribe un insumo que ya existe, sale "Ya existe un insumo con ese nombre", se cambia el nombre y el aviso sigue ahí. Siguiente no avanza y nada dice que falta tocar Agregar. Pasa igual con "No hay conexión" y con "Escribe un nombre".
- **Al volver de otra aplicación, la siguiente tecla borraba lo que estaba a medio escribir.** `app/services/components/FocusedContent.tsx`. Se reproduce en Tiempo, Ajustar Configuración: se escribe "7." en las horas, se cambia de pestaña, se regresa y se escribe "5". Quedan 5 horas en lugar de 7.5, y el minuto sale en $7.47 en lugar de $4.98. En Costos fijos, "Renta del", ir y volver, " consultorio" deja solo " consultorio". El arreglo cubre las ventanas de esta zona. La causa está en dos archivos de base-visual, anotados más abajo.
- **Con teclado se perdía de vista el lugar en la receta.** `components/services/SupplyRow.tsx` deja que se marque el renglón que tiene el teclado. `app/services/components/SupplyMultiSelector.tsx` lleva a la vista el botón que abrió la ventana: después de agregar varios insumos a 1366 x 768 quedaba entre 703 y 751, y la parte visible terminaba en 644. A 1280 x 800, entre 729 y 777, y terminaba en 674.
- **El aviso del servicio que se creó después de cerrar el asistente dice cómo elegirlo.** `services.wizard.created_after_closing`, en `messages/es.json:1858` y `messages/en.json:1842`. Solo cambia el texto. El arreglo de fondo es el punto 1 de la lista que sigue.

### Qué quedó roto

1. `components/services/ServiceQuickWizard.test.tsx:274` espera el texto anterior del aviso. Cambio: agregar al final "Para elegirlo, vuelve a entrar a Tratamientos."
2. `app/services/components/SupplyMultiSelector.test.tsx:107` pide que solo el botón se haya llevado a la vista, y otras piezas también usan `scrollIntoView`. Cambio: mirar la última llamada, `expect(vi.mocked(opener.scrollIntoView).mock.contexts.at(-1)).toBe(opener)`.
3. `app/services/components/FocusedContent.test.tsx:29` da el error de tipos TS2322, porque `InputField` no acepta `defaultValue`. Cambio: `value="7"`.

## Encontrado en esta zona y sin corregir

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

## Encontrado en archivos de otra zona y sin corregir

Se tomaron 122 notas mientras se trabajaba en costos, y el 24 de diciembre se compararon con las otras siete ramas. Ahí ya estaban corregidas 87. Aquí van las que siguen abiertas y las que salieron después. Las líneas son las que tenía la rama de cada zona el 24 de diciembre a las 07:00 UTC. Para ver un archivo ahí: `git show origin/claude/ismael-cloud-rules-<rama>:apps/dental/<archivo>`, con `uwxg9z` para base-visual, `7y679h` velocidad, `v3snbf` pacientes, `vtuwvb` calculo, `yz1zlb` panel, `d7zzqp` configuracion y `31rhmu` lara.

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
- **La notificación de existencias bajas está solo en español.** `lib/notifications/product-push.ts:13,31,32`. Además dice unidades cuando se cuentan porciones, y sin mínimo guardado compara contra 0. Propuesta: el texto en el idioma de la persona, "porciones" y 10 como mínimo.
- **Una ruta llama existencias bajas a que la caja traiga menos de 10 porciones.** `app/api/analytics/inventory/alerts/route.ts:63,162`. Solo la llaman dos pruebas de Cypress. Propuesta: borrarla con esas pruebas, o comparar las existencias con el mínimo.
- **Un gasto de la próxima semana cuenta en "Este año" y no en "Todo el tiempo".** `hooks/use-date-filter.ts:137-143`. El código dice que es a propósito. Propuesta: decidir si se queda así.

### velocidad

- **Después de guardar, la ventana espera a que se lea la lista otra vez.** `hooks/use-swr-crud.ts:128-133,149-150,199`. Pasa en Activos, Insumos, Costos fijos y Servicios. Se reproduce demorando la lectura de la lista: el aviso de que se guardó sale pronto y la ventana sigue abierta hasta que la lista llega. En esa rama el tope es de 30 segundos, leído en el código. Si la lectura falla y la lista ya estaba en pantalla, nadie lo dice, y quien no ve lo que creó lo vuelve a crear. Propuesta: poner en la lista el renglón que devuelve la ruta, cerrar en seguida y decir cuando la lista no se pudo actualizar, como quedó en Gastos (`66ba4825`).
- **La lectura de recetas es más lenta de lo necesario.** `lib/convex/reads.ts:22-64`. El servidor lee las de todas las clínicas y se queda con las propias, porque no hay un índice por servicio ni por insumo. Propuesta: agregarlos a `service_supplies` en `convex/schema.ts:44-51`, como ya tiene `clinic_users`. Mientras no se despliegue `convex/lib/reads.ts`, el tope es de 8,192 renglones.

### Otras piezas

- `convex/lib/recurringDates.ts:66` y `lib/calc/recurringDates.test.ts:49-84`. `advanceNextDue` ya no la usa nadie, y su prueba exige el error viejo, que el día 31 se quede en 28. Propuesta: borrar las dos.
- `hooks/use-campaigns.ts:27`. Con las ramas juntas nadie usa la función, solo el tipo `Campaign`. Propuesta: borrar la función y dejar el tipo.

### Al juntar las ramas

- La depreciación se suma en dos lugares, `summarizeAssets` de `app/api/assets/asset-record.ts` aquí y `calculateTotalMonthlyDepreciation` de `lib/calc/depreciacion.ts` en la rama de cálculo. Dan el mismo número si antes se leen los nombres antiguos. Conviene dejar una sola.
- Los ocho puntos que la zona de cálculo anotó sobre archivos de costos ya se repitieron en la aplicación. Siete salían bien, uno se corrigió (`bed3c42`), y el de las quincenas es la decisión 15 del devlog.
- Estos se arreglan solos al unir base-visual y configuracion: el primer toque en Configurar activos de una clínica nueva, que manda a `/setup/resume`, el botón de terminar la guía a cuatro toques, "Estado: draft" en esa pantalla, y el segundo clic de un doble clic en Siguiente, que en la laptop cae fuera del asistente y lo cierra.

## Corregido y subido, falta verlo

Pasan sus pruebas, pero no se vieron en la aplicación.

- `4b2f2e8d`, doble toque. A 360 de ancho y con 100 ms entre toques, repetir los cinco casos que fallaban: "Agregar 1 insumo" dejaba el insumo dos veces en la receta y su costo dos veces, el bote de basura quitaba dos insumos, "Agregar Uno" dos veces no dejaba ningún renglón nuevo, y una categoría y un insumo se eliminaban sin leer la pregunta. La protección dura 500 ms y solo mira toques. Una prueba automática tiene que esperar 600 ms antes de tocar algo que acaba de aparecer.
- `dd64a680`, el mensaje de un campo mal llenado. A 360 x 640, "Escribe un día entre 1 y 31" quedaba entre 507 y 527, y la parte visible terminaba en 503. Medirlo a 360 x 640, 360 x 740 y 1366 x 650.
- `1030d04e`, Costos fijos con internet lento. La tarjeta del desglose empujaba la lista 411 puntos a 360 de ancho y 519 a 768 y a 1023. Ver también que la lista vacía ocupe todo el ancho a 1280.
- `f7b76f07`, el singular al quitar un solo descuento, y `79456fdc`, la dirección `/tariffs`: que atrás desde Servicios no regrese a ella, a 360, 844 y 1280.
- `a41c3eec`, el nombre del menú de un gasto sin descripción, y `951b5de8`, el texto cuando se pierde el permiso de un tipo de categorías.
- Los cuatro arreglos de `767e1de5`.

## Falta por comprobar

- [ ] **Una versión de producción nueva.** La última que se usó es la de `831eaa03`. Aquí se levantó así: `npm run dev:cloud` una vez, para que queden los datos de prueba y `.env.local`, y cerrarlo. Después el Convex local con esos datos (el programa queda en `~/.cache/laralis` y la base en `.convex/cloud/qa`), `npx next build` y `npx next start -p 3000`, con las mismas variables que pone `scripts/cloud-dev.mjs`. Una de ellas carga `scripts/cloud/message-guard.mjs`, que impide mandar correos y mensajes de verdad, y va siempre.
- [ ] Quien pruebe esta rama sola con varias clínicas verá que al recargar regresa a la primera de la lista. Es de `hooks/use-current-clinic.ts` y ya está corregido en la rama de velocidad.
- [ ] **El informe de rapidez.** 150 insumos, 150 servicios con 4 renglones de receta, 600 gastos en 14 meses, 60 activos y 40 costos fijos, a 390 x 844 con el procesador 4 veces más lento y red lenta, y otra vez sin frenos. Cuenta como error más de un segundo de espera que se pueda evitar, más de 100 ms por tecla, saltos a la vista, o la misma petición dos veces en una carga.
- [ ] **Las pasadas de búsqueda**, con nueve formas de mirar: la cadena de costos contra cuentas hechas a mano, precios con recargo y descuento, insumos con existencias y categorías, gastos con recurrentes, los seis roles, tamaños de 320 a 1920 y el teléfono acostado, idioma con modo oscuro y teclado, rapidez, y fallas de red con dos pestañas. Terminan cuando dos seguidas no encuentran nada nuevo.
- [ ] En la segunda pasada conviene mirar con más cuidado lo que cambió después de la primera. Cadena de costos: `e5a6603d`, `78c4792f`, `c8d44e0c`, `d8d8bbe3`, `e49b2c58` y `65239c23`. Precios: `eb8b296a`, `3cb3261a`, `b569cf61`, `b36c1f00` y `aa262e38`. Insumos: `dbbe5cb1`, `cfb7230d`, `6f21a7e1` y `8e3465d5`. Gastos: `47f415b8`, `5eea0f6e`, `45a9c9dd`, `20456d1e` y sobre todo `66ba4825`, que pone el gasto en la lista sin esperar a leerla: que el renglón, los totales, la gráfica, el orden y la página queden bien al crear, corregir y borrar, también con un filtro puesto. Fallas de red: `b24ea59e`, `f96ba176`, `1e728a30`, `37b66d9d`, `d5a4deff`, `de0a7e29` y `da9996c6`.
- [ ] **Los cinco usos reales** con el código final. Se hicieron sobre una versión de producción el 24 de diciembre a las 02:25 UTC y salieron bien.
- [ ] **La unión de prueba** con las otras siete ramas. A las 04:20 UTC no había errores de tipos nuevos. Todas se movieron después.
- [ ] **Las pruebas completas**, una sola vez al final: `npm run test:dental` (ya venían 10 rotas en `tests/api/multitenancy.test.ts` y `tests/api/integration/complete-flow.test.ts`), `npm run typecheck:dental` (ya venían 187 errores) y `npm run i18n:check:dental`. Cypress no se corrió.
- [ ] Que todos los archivos cambiados sean de la zona. Al 24 de diciembre a las 07:00 UTC lo son.
- [x] Los 68 pasos que solo se habían visto con pruebas se repitieron en la versión de producción de `831eaa03`. Salieron bien 65. De los otros tres, uno se corrigió en `1030d04e`, otro es la idea 10 de arriba y el último pide un lector de pantalla real.
- [x] El revisor de datos dio tres vueltas. La última terminó a las 05:16 UTC del 24 de diciembre sin pedir cambios. Lo que vino después son pantallas y textos, y no cambia cómo se guardan los datos.
- [x] Dos pestañas con clínicas distintas, en producción local. Cada una pide y guarda solo en la suya.

### Nunca se probó

Un teléfono de verdad, Safari, el teclado en pantalla, un lector de pantalla, la página ampliada o con letra grande, roles hechos a la medida, una persona con acceso solo a la segunda clínica de un espacio, más de 60 gastos en la lista, gastos que llegan de un respaldo, una clínica sin horario en el servidor real, y el trabajo diario para todas las clínicas a la vez como corre en producción.
