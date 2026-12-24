# Pacientes abre más rápido (0.9.0)

- Tarea: TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-6oywhl`, que sale de `debug/union-2026-12-23` y ya trae la rama de cobros
- Estado: medido, con los cambios elegidos. Todavía no se cambia nada de la app: se construye sobre la versión final de cobros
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
4. **La tabla compartida empieza con la forma que toca** cuando los datos ya están en memoria. En `components/ui/DataTable.tsx`. Entrar y volver a
   Tratamientos, Servicios, Gastos e Insumos quedó igual o un poco mejor.

El cálculo de lo que cada quien hizo y debe no se mueve de lugar ni se repite, y sigue sin salir para quien no puede ver tratamientos. No hace falta
desplegar nada en Convex.

Comprobado en la copia, con años de datos, como dueña y como asistente: las 2,530 filas dicen lo mismo y van en el mismo orden, y el texto de las páginas
1 y 2 es idéntico.

## Lo que se midió y no se hará

- **Mandar primero las 50 filas que se ven y después el resto.** Quita otros 0.2 s en la medida oficial y nada en la parecida a producción. Con años de datos
  sí quitaría entre 0.4 y 0.8 s de los de producción, pero son dos peticiones, el servidor lee toda la historia dos veces y hay un rato en que buscar no
  encuentra a todos.
- **Comprimir la respuesta desde la app.** Bajaría la medida oficial dos segundos y a una persona no le cambiaría nada, porque Vercel ya comprime.

## Falta

1. Juntar la versión final de cobros y construir los cambios con sus pruebas.
2. Volver a medir, también las demás pantallas en frío.
3. Los cinco usos reales y la comparación de los filtros en las listas completas.
