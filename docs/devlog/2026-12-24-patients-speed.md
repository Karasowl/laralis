# Pacientes abre más rápido (0.9.0)

- Tarea: TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-6oywhl`, que sale de `debug/union-2026-12-23` y ya trae la rama de cobros
- Estado: los cambios 1 y 4 ya están en la rama. El 2 y el 3 se construyen sobre la versión final de cobros
- Bitácora anterior: [usar la app como la clínica](2026-12-24-debug-uso-clinica.md), de donde sale la medida de 8.9 segundos

## Contexto

En un teléfono lento, Pacientes tardaba 8.9 segundos en enseñar sus datos. Antes tardaba 7.5, y el promedio de las demás pantallas es 6.3. Hay que
bajarla al menos a 7.5, y acercarla a 6.3, sin que cambie lo que se ve ni lo que encuentra.

## Cómo se midió

**La medida oficial** es la misma de los 8.9 segundos, con sus mismas funciones: teléfono de 360 px, procesador cuatro veces más lento, 1.6 Mbps y 562 ms
de red, 70 ms entre el servidor y la base, la app compilada y diez veces los datos de muestra (300 pacientes y 320 tratamientos). El tiempo es el del
último texto que se pinta. Las versiones van alternadas y se anota la mediana. La versión de los 8.9 volvió a dar 8.88 con las mismas 6,649 letras.

**Como en producción** es igual, pero con HTTP/2 y los datos comprimidos. `next start` no comprime lo que contesta ninguna ruta de `/api`, porque a su
compresor le llega el tipo de contenido como una lista y lo descarta, y además baja los archivos de seis en seis. Vercel comprime y los baja todos a la
vez. Esta segunda medida dice cuánto de la mejora es real para una persona.

**Con años de datos** son 2,530 pacientes y 12,032 tratamientos inventados. El programa que los creó para la medida de 10.1 segundos ya no existe y no se
sabe qué tan llenas iban sus fichas. Estos se inventaron otra vez con las mismas cantidades, así que se compara hoy contra después, y no contra los 10.1.

## A dónde se van los segundos

Una apertura en frío de la versión de los 8.9:

| Qué pasa | Desde | Hasta |
|---|---|---|
| Baja la página, con los textos de toda la app | 0 | 1.1 s |
| Bajan 40 archivos de código | 0.6 | 5.6 s |
| Arranca la app | 5.6 | 5.9 s |
| **Se pide la lista y se espera la respuesta** | 5.8 | 6.3 s |
| **Baja la lista, 379 KB** | 6.3 | 8.7 s |
| Se dibujan 50 pacientes | 8.7 | 9.0 s |

- La lista se pide hasta que llegó y arrancó todo el código.
- La mitad de su peso, 196 de 383 KB, es la ficha completa del origen y de la campaña repetida en cada fila. Otros 63 KB son campos que la pantalla no usa.
- De los 40 archivos de código, 7 son de ventanas que nadie ha abierto todavía: editar, ver la ficha y borrar.
- El servidor tarda 0.19 s con los datos de la medida oficial, y 0.73 con años de datos.

Lo que se sospechaba de la tabla compartida es cierto a medias. **En frío no se dibuja dos veces.** Al volver a la pantalla sí: arma completa la de
computadora (51 filas y 400 celdas), la tira y arma la de teléfono antes de que se vea nada. Pasa igual en Tratamientos y Servicios.

## Lo que da cada cambio

Cada idea se probó en una copia aparte, sin tocar la app. Medida oficial, con los datos de siempre:

| Versión | Segundos | Vueltas |
|---|---|---|
| Antes (la de los 8.9) | 8.88 | 5 |
| Con cobros, sin ningún cambio | 8.94 | 5 |
| Solo pedir la lista junto con la página | 7.62 | 2 |
| Solo filas más ligeras, con un primer recorte a 172 KB | 7.79 | 2 |
| Solo las ventanas después de la lista (la de hoy dio 9.33 en esa tanda) | 8.55 | 3 |
| Lista junto con la página y ventanas después | 7.09 | 3 |
| **Los cuatro cambios, con el recorte definitivo a 142 KB** | **6.12** | 5 |

Y en los demás casos:

| Caso | Hoy | Con los cambios | Vueltas |
|---|---|---|---|
| Abrir en frío, como en producción | 5.20 | 4.35 | 5 |
| Con años de datos, medida oficial | 21.12 | 10.99 | 3 y 5 |
| Con años de datos, como en producción | 6.89 | 4.72 | 5 |
| Entrar desde otra pantalla | 5.29 | 3.25 | 1 |
| Volver desde otra pantalla | 0.56 a 0.68 | 0.44 | 5 |
| Al volver, tiempo sin responder al dedo | 0.26 a 0.35 | 0.13 | 5 |

De los 2.8 segundos que baja la medida oficial, **unos 0.85 son reales para una persona** con ese teléfono y esa red. El resto solo existe donde los datos
viajan sin comprimir.

## Los cuatro cambios elegidos

1. **La lista se pide junto con la página**, y no cuando ya llegó el código. Es la misma cabecera que hoy adelanta la sesión, con la clínica de la cookie
   que ya usa la pantalla. En `next.config.mjs`.
2. **Cada fila trae lo que la pantalla enseña, busca, filtra y edita.** De la campaña y la plataforma, solo el nombre. Se aplica nada más a la respuesta
   de esta pantalla. La que reciben Tratamientos, Recetas y el alta rápida queda igual, letra por letra. En `app/api/patients/route.ts`.
3. **Las ventanas de editar, ver la ficha y borrar bajan en cuanto se ve la lista**, y no antes. En `app/patients`.
4. **La tabla compartida empieza con la forma que toca** cuando los datos ya están en memoria. En `components/ui/DataTable.tsx`.

El cálculo de lo que cada quien hizo y debe no se mueve de lugar ni se repite, y sigue sin salir para quien no puede ver tratamientos. No hace falta
desplegar nada en Convex.

Comprobado en la copia, con años de datos, como dueña y como asistente: las 2,530 filas dicen lo mismo y van en el mismo orden, y el texto de las páginas
1 y 2 es idéntico.

## Lo que ya está en la rama

Va sobre la unión `e034960b`, que ya trae costos y panel.

### Cambio 1: la lista se pide junto con la página (`f9189b99` y `a654e9e2`)

- **Causa:** la lista la pide la pantalla, y la pantalla no existe hasta que llega y arranca todo su código.
- **Qué cambió:** la página le dice al navegador, en su cabecera `Link`, que vaya trayendo la lista de la clínica que está en la cookie. Es la misma
  dirección que usa la pantalla, así que cuando ella la pide recibe la que ya viene en camino. La sesión ya se adelantaba de esta forma.
- **Archivos:** `next.config.mjs` y su prueba, `next.config.test.tsx`.
- **Cómo se comprobó:** la prueba arma la pantalla de verdad y compara la dirección que pide con la que adelanta la página, con dos clínicas. En la app
  compilada, un contador delante del servidor anotó cada pedido que llega:

| Caso | Qué llega al servidor |
|---|---|
| Abrir, recargar, volver con Atrás desde otra página o abrir con una búsqueda en la dirección | Una lista, la de la clínica de la cookie |
| Entrar desde otra pantalla de la app | No se adelanta nada. Una lista, como antes |
| Cambiar de clínica desde el encabezado, y regresar (con la rama de cuenta junta) | Una lista, la de la clínica nueva. Ninguna de la anterior |
| Sin sesión | Lleva a iniciar sesión y la lista no se pide. Al entrar, una lista |
| Sin clínica en la cookie, o con una que no se entiende | No se adelanta nada. La pantalla la pide como antes |
| Quien no puede ver pacientes | El servidor la niega una vez, sin datos, igual que antes |
| La cookie trae una clínica a la que la persona ya no puede entrar | El servidor la niega una vez, sin datos, y la pantalla pide la suya. Antes no había ese pedido de más |

La página no se guarda en el navegador (`no-store`), así que nunca repite el adelanto de una clínica anterior. Si al abrirla se renueva la entrada a la
cuenta, la lista ya lleva la renovada.

**En iPhone no cambia nada, a propósito.** Se probó con WebKit 2.52, el motor de Safari, y ahí la lista bajaba dos veces, 383 KB cada una: Safari no le
da a la pantalla lo que la página adelantó. Por eso se adelanta solo en Chrome y los navegadores hechos con él (Samsung, Edge). En los demás la pantalla la
pide como antes. El porqué se probó con una página mínima, combinación por combinación:

| Cómo se adelanta | Cómo la pide la pantalla | Chromium | WebKit |
|---|---|---|---|
| `crossorigin=use-credentials` | `credentials: 'include'`, lo que hace la app | Una vez | **Dos veces** |
| Sin `crossorigin` | `credentials: 'include'`, lo que hace la app | Dos veces | Dos veces |
| Sin `crossorigin` | además con `mode: 'no-cors'` | Una vez | Una vez, pero con lo guardado |

La última tampoco sirve. Al abrir Pacientes por segunda vez, WebKit entregó la lista de la primera sin preguntar al servidor, aunque la respuesta dijera
`no-store`. En Chrome se comprobó que cada apertura la trae del servidor, también al recargar y con Atrás, y con la cabecera que agrega Vercel.

### Cambio 4: la tabla compartida empieza con la forma que toca (`a28db6f8`)

- **Causa:** la tabla sabía el ancho de la pantalla después de dibujarse la primera vez. En un teléfono, al volver a una lista que ya estaba en memoria,
  armaba completa la de computadora, la tiraba y armaba las tarjetas.
- **Qué cambió:** lo sabe antes de ese primer dibujo. Al girar el aparato sigue cambiando.
- **Archivos:** `components/ui/DataTable.tsx` y su prueba.
- **Cómo se comprobó:** antes y después dicen el mismo texto y se ven igual punto por punto Pacientes, Tratamientos, Servicios, Gastos, Insumos, Costos fijos y
  Recetas, en teléfono, tableta y laptop, en claro y en oscuro, al abrirlas y al volver. También la ficha de una persona y las campañas de Mercadotecnia, al
  abrirlas. Al girar el teléfono y la tableta se conservan la búsqueda y la lista. Ningún aviso en la consola. Lo que se armaba de más al volver en un
  teléfono, y ya no:

| Pantalla | Filas | Celdas |
|---|---|---|
| Tratamientos | 33 | 320 |
| Pacientes | 31 | 240 |
| Insumos, también al abrirla | 6 | 45 |
| Costos fijos | 6 | 25 |
| Servicios | 4 | 24 |
| Gastos | 4 | 21 |

### Cuánto dieron estos dos

Medida oficial, con las dos versiones en turnos dentro de la misma tanda. "Sin ellos" es la unión con cobros:

| En segundos | Sin ellos | Con ellos | Vueltas |
|---|---|---|---|
| **Abrir Pacientes en frío** | **9.27** | **7.72** | 5 |
| Volver a Pacientes | 0.68 | 0.57 | 9 |
| Al volver a Pacientes, sin responder al dedo | 0.30 | 0.21 | 9 |
| Volver a Servicios | 1.13 | 0.74 | 6 |
| Volver a Insumos | 0.72 | 0.64 | 6 |
| Volver a Tratamientos | 1.29 | 1.25 | 6 |
| Volver a Gastos | 0.86 | 0.89 | 6 |

Abrir en frío mejora por el cambio 1, y volver por el 4. En Tratamientos y Gastos la diferencia es menor que la variación entre una vuelta y otra, así que
quedan igual. Los regresos de esas cuatro se midieron de dos en dos pantallas a la vez, por eso salen más altos que los de arriba.

Las demás pantallas en frío, dos vueltas de cada una: Tratamientos 8.35 y 8.09, Servicios 7.23 y 7.29, Gastos 6.69 y 6.73, Insumos 6.74 y 6.64. Quedan
igual. Pacientes, otra vez en esa tanda, 9.03 y 7.58.

### Cómo probarlo

1. `npx vitest run next.config.test.tsx components/ui/DataTable.test.tsx` en `apps/dental`.
2. En Chrome, con las herramientas de desarrollo abiertas en Red, abrir Pacientes: hay un solo pedido a `/api/patients` y empieza antes de que termine de
   bajar el código.
3. En un teléfono, ir a otra pantalla y volver a Pacientes, a Tratamientos y a Gastos.

### Riesgos y cómo regresar

- Cada cambio se quita por separado, revirtiendo sus commits. Ninguno guarda nada ni toca Convex.
- Si la pantalla cambia la dirección con que pide su lista, el adelanto deja de servir y la lista bajaría dos veces. La prueba falla en ese caso.

## Lo que se midió y no se hará

- **Mandar primero las 50 filas que se ven y después el resto.** Quita otros 0.2 s en la medida oficial y nada en la parecida a producción. Con años de datos
  sí quitaría entre 0.4 y 0.8 s de los de producción, pero son dos peticiones, el servidor lee toda la historia dos veces y hay un rato en que buscar no
  encuentra a todos.
- **Comprimir la respuesta desde la app.** Bajaría la medida oficial dos segundos y a una persona no le cambiaría nada, porque Vercel ya comprime.

## Falta

1. Juntar la versión final de cobros y construir los cambios 2 y 3 con sus pruebas.
2. Volver a medir todo, también con años de datos.
3. Los cinco usos reales y la comparación de los filtros en las listas completas.

Como idea, aparte: que el iPhone también gane lo del cambio 1. Con esta técnica no se puede, tendría que pedirla la propia página antes de que llegue el código.
