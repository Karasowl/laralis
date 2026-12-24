# Pacientes abre más rápido (0.9.0)

- Tarea: TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-6oywhl`, sobre la unión `2b41c747` de `debug/union-2026-12-23`, que ya trae cobros,
  costos, panel y reservas
- Estado: los cuatro cambios están construidos, medidos y probados. Falta juntar la rama
- Bitácora anterior: [usar la app como la clínica](2026-12-24-debug-uso-clinica.md), de donde sale la medida de 8.9 segundos

## Contexto

En un teléfono lento, Pacientes tardaba 8.9 segundos en enseñar sus datos. Antes tardaba 7.5, y el promedio de las demás pantallas es 6.3. Había que
bajarla al menos a 7.5, y acercarla a 6.3, sin que cambiara lo que se ve ni lo que encuentra.

**Quedó en 6.4 segundos.** Sin estos cambios, la misma versión tarda 9.1.

## Cómo se midió

**La medida oficial** es la misma de los 8.9 segundos, con sus mismas funciones: teléfono de 360 px, procesador cuatro veces más lento, 1.6 Mbps y 562 ms
de red, 70 ms entre el servidor y la base, la app compilada y diez veces los datos de muestra (300 pacientes y 320 tratamientos). El tiempo es el del
último texto que se pinta. Las versiones van alternadas y se anota la mediana. La versión de los 8.9 volvió a dar 8.97 con las mismas 6,649 letras.

**Como en producción** es igual, pero con HTTP/2 y los datos comprimidos. `next start` no comprime lo que contesta ninguna ruta de `/api`, porque a su
compresor le llega el tipo de contenido como una lista y lo descarta, y además baja los archivos de seis en seis. Vercel comprime y los baja todos a la
vez. Esta segunda medida dice cuánto de la mejora es real para una persona.

**Con años de datos** son 2,530 pacientes y 12,032 tratamientos inventados. El programa que los creó para la medida de 10.1 segundos ya no existe y no se
sabe qué tan llenas iban sus fichas. Estos se inventaron otra vez con las mismas cantidades, así que se compara hoy contra después, y no contra los 10.1.

## Causa raíz: a dónde se iban los segundos

Una apertura en frío de la versión de los 8.9:

| Qué pasa | Desde | Hasta |
|---|---|---|
| Baja la página, con los textos de toda la app | 0 | 1.1 s |
| Bajan 40 archivos de código | 0.6 | 5.6 s |
| Arranca la app | 5.6 | 5.9 s |
| **Se pide la lista y se espera la respuesta** | 5.8 | 6.3 s |
| **Baja la lista, 379 KB** | 6.3 | 8.7 s |
| Se dibujan 50 pacientes | 8.7 | 9.0 s |

- La lista se pedía hasta que llegaba y arrancaba todo el código.
- La mitad de su peso, 196 de 383 KB, era la ficha completa del origen y de la campaña repetida en cada fila. Otros 63 KB eran campos que la pantalla no usa.
- De los 40 archivos de código, varios eran de ventanas que nadie ha abierto todavía: agregar, editar, ver la ficha y borrar.
- El servidor tarda 0.19 s con los datos de la medida oficial, y 0.73 con años de datos. No era el problema.

Lo que se sospechaba de la tabla compartida era cierto a medias. **En frío no se dibujaba dos veces.** Al volver a la pantalla sí: armaba completa la de
computadora (51 filas y 400 celdas), la tiraba y armaba la de teléfono antes de que se viera nada. Pasaba igual en Tratamientos y Servicios.

Antes de construir, cada idea se probó en una copia aparte. Medida oficial, con los datos de siempre:

| Versión | Segundos | Vueltas |
|---|---|---|
| Con cobros, sin ningún cambio | 8.94 | 5 |
| Solo pedir la lista junto con la página | 7.62 | 2 |
| Solo filas más ligeras, con un primer recorte a 172 KB | 7.79 | 2 |
| Solo las ventanas después de la lista (la de hoy dio 9.33 en esa tanda) | 8.55 | 3 |
| Lista junto con la página y ventanas después | 7.09 | 3 |

## Qué cambió

### Cambio 1: la lista se pide junto con la página (`f9189b99` y `a654e9e2`)

- **Causa:** la lista la pide la pantalla, y la pantalla no existe hasta que llega y arranca todo su código.
- **Qué cambió:** la página le dice al navegador, en su cabecera `Link`, que vaya trayendo la lista de la clínica que está en la cookie. Es la misma
  dirección que usa la pantalla, así que cuando ella la pide recibe la que ya viene en camino. La sesión ya se adelantaba de esta forma.
- **Archivos:** `next.config.mjs` y su prueba, `next.config.test.tsx`.
- **Cómo se comprobó:** la prueba arma la pantalla de verdad y compara la dirección que pide con la que adelanta la página, con dos clínicas. En la app
  compilada, un contador delante del servidor anotó cada pedido que llega. Se repitió con la unión `42a4262a` junta, que ya trae la rama de cuenta:

| Caso | Qué llega al servidor |
|---|---|
| Abrir, recargar, volver con Atrás desde otra página o abrir con una búsqueda en la dirección | Una lista, la de la clínica de la cookie |
| Entrar desde otra pantalla de la app | No se adelanta nada. Una lista, como antes |
| Cambiar de clínica desde el encabezado, y regresar | Una lista, la de la clínica nueva. Ninguna de la anterior |
| Sin sesión | Lleva a iniciar sesión y la lista no se pide. Al entrar, una lista |
| Sin clínica en la cookie, o con una que no se entiende | No se adelanta nada. La pantalla la pide como antes |
| Quien no puede ver pacientes | El servidor la niega una vez, sin datos, igual que antes |
| La cookie trae una clínica a la que la persona ya no puede entrar | El servidor la niega una vez, sin datos, y la pantalla pide la suya. Antes no había ese pedido de más |
| Se borra la clínica mientras su lista está abierta | La página abre de nuevo en otra que sí es suya, y pide una sola lista |

La página no se guarda en el navegador (`no-store`), así que nunca repite el adelanto de una clínica anterior. Si al abrirla se renueva la entrada a la
cuenta, la lista ya lleva la renovada.

**En iPhone este cambio no entra, a propósito.** Se probó con WebKit 2.52, el motor de Safari, y ahí la lista bajaba dos veces: Safari no le da a la pantalla lo
que la página adelantó. Por eso se adelanta solo en Chrome y los navegadores hechos con él (Samsung, Edge). En los demás la pantalla la pide como antes. El
porqué se probó con una página mínima, combinación por combinación:

| Cómo se adelanta | Cómo la pide la pantalla | Chromium | WebKit |
|---|---|---|---|
| `crossorigin=use-credentials` | `credentials: 'include'`, lo que hace la app | Una vez | **Dos veces** |
| Sin `crossorigin` | `credentials: 'include'`, lo que hace la app | Dos veces | Dos veces |
| Sin `crossorigin` | además con `mode: 'no-cors'` | Una vez | Una vez, pero con lo guardado |

La última tampoco sirve. Al abrir Pacientes por segunda vez, WebKit entregó la lista de la primera sin preguntar al servidor, aunque la respuesta dijera
`no-store`. En Chrome se comprobó que cada apertura la trae del servidor, también al recargar y con Atrás, y con la cabecera que agrega Vercel.

### Cambio 2: filas más ligeras (`2e8dbcab`, `200b0997` y `f7a8f09f`)

- **Causa:** cada fila traía la ficha completa del paciente, y dentro la ficha completa de su campaña, de su plataforma y de su origen.
- **Qué cambió:** en la respuesta de esta pantalla, cada fila trae lo que se enseña, se busca, se filtra y se edita, y de la campaña y la plataforma solo el
  nombre. Pasa de 383 a 142 KB. Los campos salen del propio formulario (`emptyPatientForm`), así que uno nuevo entra solo.
- **Lo que reciben las demás no cambió.** Tratamientos, Recetas y el alta rápida usan la misma ruta sin `include_activity`, y su respuesta es idéntica letra
  por letra.
- **El cálculo de lo que cada quien hizo y debe no se movió ni se repitió.** Sigue en `lib/patients/patient-activity.ts`, con lo que cobros agregó
  (`booked_cents`), y sigue sin salir para quien no puede ver tratamientos.
- **Para que no se rompa después:** `ListedPatient`, en `hooks/use-patients.ts`, dice uno por uno los campos que viajan. Usar otro en una columna, un filtro o la
  ficha falla al revisar los tipos, en vez de enseñar un hueco.
- **Archivos:** `lib/patients/listed-patient.ts` (nuevo) y su prueba, `app/api/patients/route.ts`, `hooks/use-patients.ts`, y solo los tipos en
  `patient-form-values.ts`, `ContactLinks`, `PatientDialog`, `PatientFormUnified`, `PatientOriginBadge` y `PatientOriginFields`.
- **Cómo se comprobó:** 45 pruebas comparan la fila ligera con la completa en la tabla, las tarjetas, la ficha, el formulario y nueve búsquedas y filtros. Con la
  app compilada, la comparación de listas completas de más abajo.

### Cambio 3: las ventanas bajan cuando la lista ya se ve (`acde19d9` y `13072892`)

- **Causa:** el código de agregar, editar, ver la ficha y borrar viajaba con la página, así que la lista esperaba por algo que nadie había pedido.
- **Qué cambió:** ese código baja en cuanto se ve la lista. La página pasa de 40 archivos y 371 KB a 33 y 300 KB. Si alguien toca antes de que llegue, se pide
  en ese momento y la ventana se abre sola. Si tarda más de tres décimas dice "Cargando...", y si no puede bajar lo avisa y al volver a tocar lo intenta otra
  vez.
- **Por qué no con `next/dynamic`:** cuando una pieza no puede bajar por falta de internet, tira la app entera. Se importa a mano, como ya hacen las piezas del
  Panel y Lara.
- **Por qué van en su propia pieza:** la primera versión guardaba ese código en la pantalla. Al llegar, la lista entera se dibujaba otra vez, y volver a Pacientes
  tardaba más que antes, 0.76 segundos contra 0.49. En `LateWindows` solo se dibujan las ventanas, y una prueba cuenta los dibujos de la lista.
- **Archivos:** `app/patients/page.tsx` y su prueba. Nuevos, `app/patients/use-late-windows.ts` y su prueba, y en `app/patients/components`
  `LateWindows.tsx`, `DetailsWindow.tsx` y `list-windows.ts`. Usa textos que ya existían, `common.loading` y `common.couldNotLoad`.
- **Cómo se comprobó:** agregar, ver la ficha, editar, cerrar sin guardar, borrar y nombre repetido dicen el mismo texto, traen los mismos valores y se ven
  igual punto por punto que antes, en teléfono, tableta y laptop, en claro y en oscuro. Al cerrarlas el cursor vuelve al mismo botón. Además:

| Caso | Qué pasa |
|---|---|
| Tocar Agregar o una opción del menú antes de que llegue el código | Dice "Cargando..." y se abre esa ventana, con ese paciente |
| Tocar dos veces | Una sola ventana y un solo aviso |
| Sin internet | Lo dice y la lista sigue. Al volver la conexión, tocar otra vez la abre |
| Irse a otra pantalla antes de que llegue | El aviso se va y no se abre nada |
| Escape y Atrás | Cierran la ventana sin salir de la pantalla |
| Abrir la ficha desde una dirección con `view_id` | Se abre |

### Cambio 4: la tabla compartida empieza con la forma que toca (`a28db6f8`)

- **Causa:** la tabla sabía el ancho de la pantalla después de dibujarse la primera vez. En un teléfono, al volver a una lista que ya estaba en memoria,
  armaba completa la de computadora, la tiraba y armaba las tarjetas.
- **Qué cambió:** lo sabe antes de ese primer dibujo. Al girar el aparato sigue cambiando.
- **Archivos:** `components/ui/DataTable.tsx` y su prueba.
- **Cómo se comprobó:** antes y después dicen el mismo texto y se ven igual punto por punto Pacientes, Tratamientos, Servicios, Gastos, Insumos, Costos fijos y
  Recetas, en teléfono, tableta y laptop, en claro y en oscuro, al abrirlas y al volver. Al girar el teléfono y la tableta se conservan la búsqueda y la
  lista. En un teléfono ya no se arman de más, al volver, 51 filas y 400 celdas en Pacientes, 51 y 500 en Tratamientos, 51 y 450 en Insumos, 51 y 250 en Costos
  fijos, 31 y 240 en Servicios y 31 y 210 en Gastos.
- **Cuánto da en las demás, al volver:** se midió en dos tandas. Servicios pasó de 1.13 a 0.74 segundos en una y de 0.86 a 0.74 en la otra. Insumos,
  Tratamientos y Gastos quedan igual, con diferencias de menos de una décima.

## Antes y después

"Antes" es la unión `2b41c747` sin estos cambios. Las dos versiones van en turnos dentro de la misma tanda.

| Pacientes, en segundos | Antes | Después | Vueltas |
|---|---|---|---|
| **Abrir en frío, medida oficial** | **9.09** | **6.40** | 10 |
| Abrir en frío, como en producción | 5.76 | 4.75 | 5 |
| Abrir en frío en un iPhone, medida oficial | 9.02 | 7.03 | 4 |
| Abrir en frío en un iPhone, como en producción | 5.26 | 4.99 | 5 |
| Entrar desde otra pantalla, medida oficial | 5.74 | 3.38 | 5 |
| Entrar desde otra pantalla, como en producción | 3.03 | 2.67 | 5 |
| Volver desde otra pantalla | 0.58 | 0.44 | 12 |
| Al volver, sin responder al dedo | 0.26 | 0.17 | 12 |
| Con años de datos, medida oficial | 20.93 | 11.01 | 5 |
| Con años de datos, como en producción | 7.00 | 4.67 | 5 |
| Con años de datos, volver desde otra pantalla | 0.58 | 0.50 | 8 |

**Cuánto es real para una persona** lo dicen las filas "como en producción". Al abrir la página en Chrome, uno de los 2.7 segundos que baja la medida oficial. El
resto solo existe donde los datos viajan sin comprimir. Con años de datos baja 2.3 segundos. Al entrar desde otra pantalla y en un iPhone, unas tres décimas.

- Las filas del iPhone se midieron con Chrome presentándose como un iPhone. Ahí no entra el cambio 1, y es lo que comprueban. No se probó en un aparato real.
- Al volver con años de datos, las dos versiones quedan casi iguales. La nueva ganó en cuatro de ocho vueltas.

Escribir en la búsqueda no cambia: cada letra se pinta en 0.02 segundos antes y después, y la lista contesta en 0.44 y 0.46. Con años de datos,
contesta en 0.59 y 0.58.

Las demás pantallas en frío, medida oficial:

| Pantalla | Antes | Después | Pantalla | Antes | Después |
|---|---|---|---|---|---|
| Panel | 8.03 | 7.98 | Tiempo | 6.01 | 6.04 |
| Tratamientos | 8.01 | 8.04 | Equilibrio | 5.95 | 5.95 |
| Servicios | 7.46 | 7.28 | Mercadotecnia | 5.92 | 6.00 |
| Costos fijos | 6.71 | 6.60 | Equipo | 5.87 | 5.85 |
| Gastos | 6.62 | 6.59 | Calendario | 5.42 | 5.54 |
| Insumos | 6.61 | 6.52 | Bandeja | 5.28 | 5.18 |
| Activos | 6.56 | 6.64 | Ajustes | 4.63 | 4.66 |
| Recetas | 6.34 | 6.19 | **Promedio de las 15** | **6.36** | **6.34** |

Ninguna empeora. La mayor diferencia es de 0.18 segundos y entre dos vueltas de la misma versión hay hasta 0.5. Son cinco vueltas en Tratamientos, Servicios,
Gastos e Insumos, que comparten la tabla, y tres en las demás. Todas pintan el mismo número de letras que antes.

## Las listas completas y los filtros

Se guardó la lista entera que recibe la pantalla en las dos versiones, y sobre las dos se corrieron los filtros con el código de la app: vía de llegada, sexo,
edad, primera visita, deuda pendiente y búsqueda, combinados entre sí. La búsqueda incluye sin acentos, apellido primero y teléfonos pegados con espacios,
paréntesis y lada.

| Datos | Pacientes | Filas distintas o en otro orden | Combinaciones | Encuentran a alguien | Con otro resultado | Con deuda pendiente, antes y después |
|---|---|---|---|---|---|---|
| Los de la medida | 300 | 0 | 15,360 | 132 | 0 | 10 y 10 |
| Con años de datos | 2,530 | 0 | 2,304 | 1,115 | 0 | 967 y 967 |
| Fichas raras | 50 | 0 | 15,360 | 200 | 0 | 10 y 10 |

- Las fichas raras tienen fechas que no existen, campañas borradas, dos orígenes a la vez, nombres con espacios de más, correos mal escritos y tratamientos sin
  montos.
- Se comparó como dueña, administradora, doctor, asistente, recepción y solo lectura, y en las dos clínicas. A quien no puede entrar o no puede ver pacientes el
  servidor le contesta lo mismo que antes.
- En pantalla se recorrieron 128 páginas, con la lista completa y 18 filtros, en teléfono y laptop. Todas dicen lo mismo, letra por letra.
- El formulario de editar abre con los mismos valores para cada paciente de las tres muestras.

## Los cinco usos reales, con la app compilada

| Uso | Qué se vio |
|---|---|
| Abrir Pacientes en frío a 360 px y comparar las dos primeras páginas | 100 pacientes, ninguno distinto en nombre, monto ni deuda, y las dos imágenes iguales punto por punto |
| Buscar "maria", "perez maria" y un teléfono pegado, filtrar por deuda, ir a la página 2, abrir una ficha y volver | 156, 7 y 1 encontrados de 2,530. Al cerrar la ficha, y al ir a sus tratamientos y volver con Atrás, sigue en la misma página y a la misma altura |
| Crear, corregir el teléfono y borrar, con red lenta y doble toque | Un solo envío de cada cosa. Aparece, cambia y desaparece sin recargar, y el total queda como empezó |
| Cobrar 500.25 de 1,250.00, cancelar uno pagado de 900.00 y pagar el resto con ese saldo | Al volver, la deuda dice 749.75 y después ya no hay. La ficha dice 900.00 a favor y luego 150.25. Corregir las notas no mueve ningún monto |
| Entrar como asistente, doctor y solo lectura, y cambiar de clínica con la lista abierta | Cada quien ve lo mismo y puede lo mismo que antes. Quien no ve tratamientos no recibe montos, tampoco llamando directo. Al cambiar no queda nada de la clínica anterior |

También la ventana de nombre repetido, al crear y al corregir: pregunta, Volver conserva lo escrito y "Es otra persona" guarda. Corregir solo las notas cambia
solo las notas, de los 14 datos guardados.

## Cómo probarlo

1. En `apps/dental`, `npx vitest run --coverage.enabled=false next.config.test.tsx components/ui/DataTable.test.tsx app/patients app/api/patients lib/patients hooks/use-patients.test.tsx`.
2. En Chrome, con las herramientas de desarrollo abiertas en Red, abrir Pacientes: hay un solo pedido a `/api/patients` y empieza antes de que termine de
   bajar el código.
3. En un teléfono, agregar un paciente apenas se vea la lista, corregirlo y borrarlo.
4. En un teléfono, ir a otra pantalla y volver a Pacientes, a Tratamientos y a Gastos.

## Riesgos y cómo regresar

- Cada cambio se quita por separado, revirtiendo sus commits. Ninguno guarda nada, cambia datos ni toca Convex.
- Si la pantalla cambia la dirección con que pide su lista, el adelanto deja de servir y la lista bajaría dos veces. La prueba falla en ese caso.
- Una columna, un filtro o la ficha pueden necesitar después un campo que no está en el formulario. Se agrega a `FIELDS`, en `lib/patients/listed-patient.ts`, y a
  `ListedPatient`. Mientras falte en el tipo, la revisión de tipos lo señala.
- Si se va el internet justo entre que se ve la lista y que bajan las ventanas, tocar Agregar avisa que no se pudo. Antes ese código ya estaba en la página.

## Lo que se midió y no se hizo

- **Mandar primero las 50 filas que se ven y después el resto.** Quita otros 0.2 s en la medida oficial y nada en la parecida a producción. Con años de datos
  sí quitaría entre 0.4 y 0.8 s de los de producción, pero son dos peticiones, el servidor lee toda la historia dos veces y hay un rato en que buscar no
  encuentra a todos.
- **Comprimir la respuesta desde la app.** Bajaría la medida oficial dos segundos y a una persona no le cambiaría nada, porque Vercel ya comprime.

## Pendiente, fuera de esta parte

- **(Hecho al juntar) Dos pestañas en clínicas distintas, con la unión `42a4262a`.** Al recargar la de atrás, por un momento enseña el nombre de la otra clínica y pide su
  lista, y después se queda en la suya. Pasa también sin estos cambios. Con ellos, además, alcanza a verse esa lista un cuarto de segundo, bajo su nombre
  correcto. Se arregla en `hooks/use-swr-crud.ts`, línea 91, con `tabClinicId() ?? storedClinicId()`, y en `components/layouts/ContextIndicator.tsx`, donde lee
  `selectedClinicName`, usándolo solo si `(tabClinicId() ?? storedClinicId()) === storedClinicId()`. Probado en una copia: enseña solo la suya, y su lista llega
  antes, a los 3.9 segundos en vez de 4.8.
- **Que el iPhone también gane lo del cambio 1.** Con esta técnica no se puede. Tendría que pedirla la propia página antes de que llegue el código.
