# Depuración de la velocidad, la sesión y el cambio de clínica

- Fecha: 2026-12-23
- Zona: `velocidad` (cómo se piden y se guardan los datos, sesión, permisos, clínica activa y contextos compartidos)
- PR: ninguno. Los cambios quedan en la rama para juntarlos con las otras zonas
- Tarea relacionada: TASK-20261223-convex-only-gaps

## Contexto

El encargo fue que Laralis vaya rápido en un teléfono Android corriente con señal lenta y con años de datos, sin que eso
cueste un dato viejo en pantalla ni un permiso de más. Los ejemplos de este documento son inventados o salen de las
clínicas ficticias del entorno de pruebas. De la copia de producción solo se anotaron tiempos y cantidades de filas.

## Cómo se trabajó

1. **Medir antes.** El código de partida y el nuevo se compilaron por separado, como en producción, y se midieron con el
   mismo programa, la misma máquina, el mismo usuario y la misma clínica.
2. **Arreglar.** Cada error se reprodujo primero en la app o en una prueba que fallaba.
3. **Medir después** y quitar lo que no mejoraba nada.
4. **Usar la app** como una persona, con los cinco usos que están más abajo.
5. **Revisión aparte**, solo de lo que toca datos guardados, sesión, acceso y permisos. El revisor comparó las rutas de
   antes y de ahora con siete personas distintas, 13,328 lecturas y 19,488 escrituras. Pidió cambios pequeños, se
   hicieron, y los aprobó.

## Errores corregidos

### Datos que no se veían, o que quedaban en otro lado

**1. En una clínica con historia, lo más nuevo no aparecía.**
Se veía: desde el paciente 501, los nuevos no salían en la lista ni en el buscador. La lista de tratamientos se detenía en
2,000.
Causa: cada ruta pedía "todos" con un número tope, y la base entregaba primero lo más antiguo.
Cambió: las listas se leen por páginas hasta el final. Pruebas: `convex/lib/reads.test.ts`, `lib/convex/reads.test.ts`.
Commit 359964ed.

**2. Con más de 8,192 tratamientos, el panel y los reportes dejaban de abrir.**
Se veía: error en el panel, los reportes y el punto de equilibrio de esa clínica. Eran 13 rutas.
Causa: Convex rechaza una respuesta con tantas filas, y nadie la partía.
Cambió: es el mismo arreglo del punto 1. Con 12,032 tratamientos inventados, las 13 rutas contestan. Commit 359964ed.

**3. Después del registro inicial, cambiar de clínica no cambiaba dónde se guardaba.**
Se veía: el encabezado decía "Clínica Sur" y lo que se guardaba quedaba en "Clínica Norte".
Causa: el servidor recuerda la clínica en una cookie que el registro inicial dejaba cerrada al navegador.
Cambió: si el navegador no puede cambiarla, la cambia el servidor antes de cargar nada. Prueba:
`contexts/workspace-context.test.tsx`. Commit f603b546.

**4. Dos cambios de clínica seguidos, o dos pestañas, podían dejar cada cosa en una clínica.**
Se veía: con dos pestañas en dos clínicas, la que se abrió al final decidía por las dos.
Causa: las pestañas comparten la cookie, y una respuesta lenta podía devolverla a la clínica anterior.
Cambió: manda la pestaña que se está usando, los cambios van en fila, el servidor no repite la clínica que el navegador ya
cambió, y lo que esperaba a que se renovara la sesión no se reenvía si la clínica ya es otra. Pruebas:
`contexts/workspace-context.test.tsx`, `lib/clinic.test.ts`, `lib/api/browser.test.ts`. Commits f603b546, 82e059a9,
a44550dc.

**5. Al cambiar de clínica se alcanzaban a ver datos de la anterior.**
Se veía: por un momento, la lista de una clínica debajo del nombre de la otra, y sus botones.
Causa: el nombre, los datos y los permisos averiguaban la clínica por separado.
Cambió: los tres salen de la misma respuesta. Se revisó cuadro por cuadro en teléfono y en escritorio, sin mezclas.
Commits f603b546, 29cb5f4d.

**6. Lo que no cargó se veía como si no hubiera nada.**
Se veía: con mala señal, una lista vacía o un cero, sin ningún aviso.
Causa: los ayudantes compartidos convertían un fallo en una lista vacía.
Cambió: el fallo se dice, con un botón para reintentar, se vuelve a pedir solo, y lo que ya estaba en pantalla se queda.
Pruebas: `hooks/use-swr-crud.test.tsx`, `hooks/use-api.test.tsx`. Commits 205835fc, 29cb5f4d, 3eb7aab9, 4b4a294c.

**7. Una respuesta atrasada reemplazaba a la buena.**
Se veía: al escribir rápido en el buscador, a veces quedaba el resultado de una palabra anterior.
Causa: cada letra mandaba una petición, y ganaba la última en llegar.
Cambió: se busca la palabra completa y cada respuesta sabe a qué pregunta pertenece. Commits 205835fc, 29cb5f4d.

### Sesión y acceso

**8. Volver a la app después de una hora y guardar daba error.**
Se veía: la pestaña abierta desde la mañana respondía con un error al guardar, y había que recargar.
Causa: la sesión dura una hora y solo se renovaba al abrir una pantalla.
Cambió: se renueva sola, y lo que se estaba guardando se manda otra vez, una sola vez. Prueba: `lib/api/browser.test.ts`.
Commit 205835fc.

**9. Sin internet, la app se salía o hablaba en inglés.**
Se veía: "Failed to fetch", una búsqueda que mostraba la lista completa como si fuera el resultado, y el menú de la dueña
sin panel ni finanzas.
Causa: un corte de señal se trataba como una respuesta.
Cambió: avisa "No hay conexión. Lo que falta se cargará solo en cuanto vuelva.", conserva lo escrito en el formulario, y
carga lo pendiente al volver la señal. Commits 205835fc, 29cb5f4d.

**10. Un tropiezo al arrancar mandaba a la dueña al registro inicial.**
Se veía: con el servidor lento, la pantalla de crear un espacio de trabajo, como si fuera nueva.
Causa: no poder leer los espacios se tomaba como no tener ninguno.
Cambió: solo va al registro quien de verdad no tiene un espacio. Commit f603b546.

**11. Recargar un paso del registro inicial sacaba a la persona de ahí.** Commit f603b546.

**12. Quien estaba invitado a una sola clínica podía leer otra del mismo espacio.**
Se veía: nada en pantalla, pero la ruta contestaba. Además, pedir una clínica sin permiso la dejaba como activa.
Causa: una parte de las rutas solo miraba si la persona pertenecía al espacio de trabajo.
Cambió: una clínica sin permiso responde 403 y no mueve la activa. Si a alguien le quitan la clínica que tiene en
pantalla, lo que guarde se rechaza, y la pantalla pasa a una permitida. Las reglas por rol son las mismas de antes,
comparadas en 28,800 casos al azar. Pruebas: `convex/lib/access.test.ts`, `lib/auth/request-access.test.ts`,
`lib/clinic.test.ts`, con dueña, asistente, persona sin permiso y persona de otra clínica. Commits 13f08772, 82e059a9,
a44550dc.

**13. Había botones que siempre fallaban, y otros que faltaban.**
Se veía: un permiso dado o quitado a mano a una persona no se reflejaba en sus botones.
Causa: la pantalla y el servidor usaban reglas con distinto orden.
Cambió: las dos salen de la misma función. Prueba: `lib/permissions/effective.test.ts`. Commit ea08fc1f.

**14. La invitación no abría sin cuenta, y los términos no abrían con sesión.**
Se veía: la persona invitada terminaba en la pantalla de entrar, y quien ya tenía sesión terminaba en el panel.
Cambió: las dos páginas abren siempre. Prueba: `lib/auth/route-access.test.ts`. Commit bfcfad70.

**15. Volver de conectar Google Calendar cerraba la sesión.**
Causa: Google regresa con `?code=` en la dirección, y la biblioteca de acceso lo tomaba por un código suyo.
Commit bfcfad70.

**16. "Cerrar sesión" en el registro inicial no la cerraba.**
Se veía: el botón no hacía nada, o la sesión seguía viva al volver a abrir la app.
Causa: llamaba a Supabase, que ya no se usa. Y fuera de una computadora de desarrollo, las cookies de la sesión solo se
borran con los mismos atributos con los que se crearon.
Cambió: pasa por la biblioteca de acceso, que también cierra la sesión en Convex. Comprobado con Chrome en un dominio de
prueba, con las cookies tal como son en producción. Pruebas: `lib/supabase/client.test.ts`,
`contexts/workspace-context.test.tsx`. Commits be3bd332, 1b9d341c.

**17. Si otra persona entraba desde otra pestaña, la primera guardaba lo que ya había cargado.**
Cambió: la pestaña se carga de nuevo. Prueba: `contexts/workspace-context.test.tsx`. Commit 1b9d341c.

**18. Guardar el perfil decía que sí sin guardar nada.**
Causa: el reemplazo de Supabase contestaba que todo iba bien sin hacer nada.
Cambió: lo que no puede hacer responde con un error. Guardar el perfil de verdad es de otra zona. Commit be3bd332.

### Lentitud

**19. Guardar una fila leía la tabla completa, de todas las clínicas.**
Causa: para saber si ya existía, se recorría la tabla, y además chocaba con cualquier otro guardado de esa tabla.
Cambió: la encuentra por índice. Prueba: `convex/migration.test.ts`. Commit c60567ef.

**20. Cada petición preguntaba tres veces o más quién era la persona.**
Causa: sesión, clínica y permisos eran consultas seguidas, varias sobre tablas completas.
Cambió: una sola consulta con índices. La respuesta vive lo que dura esa petición y no se comparte con nadie. Commit
13f08772.

**21. La app hacía cuatro peticiones en fila antes de enseñar algo.**
Cambió: es una, y viaja al mismo tiempo que el código de la pantalla. Commits ea08fc1f, f603b546.

**22. La misma lista se pedía hasta tres veces por pantalla.**
Cambió: lo que piden varios componentes viaja una vez. Commits 205835fc, 29cb5f4d.

**23. Volver a una pantalla empezaba de cero.**
Cambió: se enseña lo que ya estaba y se comprueba por detrás. Después de cualquier cambio se pide otra vez, así que nunca
se enseña un número viejo. Commits 205835fc, a3a56535.

**24. El teléfono dibujaba la pantalla completa por cada respuesta.**
Se veía: los datos ya habían llegado, y el texto tardaba hasta un segundo más en aparecer.
Causa: una pantalla pide de seis a diez cosas a la vez, y cada respuesta la dibujaba de nuevo.
Cambió: las que llegan juntas se entregan juntas. Prueba: `lib/api/browser.test.ts`. Commit 5bdbf877.

**25. Cada pantalla descargaba 45 KB de Supabase que nadie usa.** Commit be3bd332.

### Detalles

**26. "Garcia" no encontraba a "García"** en la lista de tratamientos. Commit de504c0d.

**27. Avisos con el nombre en inglés**, como "Supply creado exitosamente". Commit 29cb5f4d.

**28. El panel, abierto todo el día, enseñaba un aviso rojo** si una de sus recargas fallaba, aunque lo que estaba en
pantalla seguía siendo cierto. Commit 3eb7aab9.

## Medidas

Teléfono de 360 px, procesador cuatro veces más lento, 4G lento (1.6 Mbps y 562 ms de espera) y 70 ms entre el servidor y
la base. Los tiempos son de cuadros pintados, o sea lo que ve la persona. Las dos versiones se midieron en vueltas
alternadas y se anota la mediana.

### Pantallas, abriéndolas en frío

Clínica ficticia con diez veces los datos de ejemplo.

| Pantalla | Texto completo, antes | Ahora | Peticiones |
|---|---|---|---|
| Panel | 10.9 s | 8.3 s | 46 a 28 |
| Pacientes | 11.1 s | 7.5 s | 19 a 10 |
| Activos | 8.1 s | 5.6 s | 12 a 3 |
| Gastos | 7.8 s | 6.2 s | 20 a 10 |
| Insumos | 7.8 s | 6.1 s | 11 a 4 |
| Punto de equilibrio | 7.8 s | 5.7 s | 13 a 7 |
| Tratamientos | 7.7 s | 7.1 s | 12 a 6 |
| Servicios | 7.6 s | 8.1 s | 16 a 8 |
| Equipo | 7.6 s | 5.5 s | 20 a 3 |
| Costos fijos | 7.5 s | 5.8 s | 14 a 4 |
| Bandeja | 7.3 s | 5.3 s | 7 a 2 |
| Recetas | 7.1 s | 6.0 s | 13 a 7 |
| Mercadotecnia | 7.0 s | 5.3 s | 12 a 3 |
| Tiempo | 5.7 s | 5.7 s | 9 a 5 |
| Calendario | 5.7 s | 5.1 s | 7 a 3 |
| Ajustes | 4.7 s | 4.7 s | 6 a 2 |
| **Promedio** | **7.6 s** | **6.1 s (19 % menos)** | **15 a 7** |

- El tiempo en que el teléfono no responde al dedo baja 57 %, de 1.8 a 0.8 s.
- En Servicios el texto depende del azar de cada vuelta, pero responde al dedo a los 9.8 s y antes a los 13.6.
- El primer dibujo sigue igual, en 5.2 s. Depende del marco de la app, que es de otra zona. En la unión de prueba de las
  ocho ramas, medida en cuatro pantallas, baja a 3.1 s.

Con la copia de producción, en una clínica con 270 pacientes y 726 tratamientos:

| Pantalla | Antes | Ahora |
|---|---|---|
| Panel | 11.2 s | 8.3 s |
| Pacientes | 11.3 s | 7.6 s |
| Tratamientos | 7.8 s | 7.0 s |
| Calendario | 5.6 s | 5.5 s |

Al moverse por la app con el mismo teléfono:

| | Antes | Ahora |
|---|---|---|
| Entrar a una pantalla nueva | 3.7 s | 2.6 s |
| Volver a una ya vista | 3.1 s | 1.7 s |
| Volver después de 35 segundos | 2.7 s | 1.2 s |

### Rutas, con la copia de producción

| Ruta | Antes | Ahora | Consultas a la base |
|---|---|---|---|
| Permisos | 310 ms | 80 ms | 7 a 1 |
| Gastos | 388 ms | 162 ms | 7 a 4 |
| Costos fijos | 381 ms | 156 ms | 5 a 2 |
| Resumen de activos | 386 ms | 154 ms | 5 a 2 |
| Resumen de reportes | 489 ms | 265 ms | 7 a 4 |
| Tratamientos | 356 ms | 194 ms | 6 a 4 |
| Pacientes | 314 ms | 169 ms | 7 a 5 |
| Ingresos del panel | 319 ms | 172 ms | 4 a 2 |
| **Suma de 39 rutas** | **13.4 s** | **6.8 s** | **219 a 124** |

Las 39 respuestas miden lo mismo en las dos versiones.

### Con años de datos

12,032 tratamientos y 2,530 pacientes inventados. Antes, 13 rutas fallaban, el panel tardaba 26 s con errores, y el
calendario y las listas dejaban fuera lo más nuevo. Ahora contestan todas y completas. Las pantallas que piden la historia
entera tardan por eso más: calendario 13.8 s y pacientes 18.1 s. Las zonas dueñas ya las cambiaron para pedir solo lo que
enseñan. En la unión de prueba el calendario queda en 5.9 s, pacientes en 10.1 y el panel en 12.8.

## Los cinco usos, con el código final

1. **Abrir en frío en un teléfono lento y llegar al panel.** El panel completo pasa de 10.9 a 8.3 s, sin peticiones
   repetidas y sin avisos.
2. **Seis pantallas seguidas y volver.** Entrar baja de 3.7 a 2.6 s y volver de 3.1 a 1.7 s.
3. **Crear un tratamiento.** La lista y las tarjetas lo muestran en cuanto se cierra el formulario, y el panel enseña la
   suma nueva sin pasar por la vieja.
4. **Cambiar de clínica.** En teléfono y en escritorio, ningún cuadro mostró datos de la anterior en pacientes, insumos,
   gastos y panel. Al recargar sigue en la misma.
5. **Perder la conexión y recuperarla.** Avisa, el formulario conserva lo escrito, el paciente se guarda una sola vez, y la
   pantalla que faltaba abre sola al volver la señal.

También se comprobó en el navegador: guardar con la sesión vencida, dos pestañas en dos clínicas, cerrar sesión con otra
pestaña abierta, otra persona que entra desde otra pestaña, invitación y términos con y sin cuenta, y 147 aperturas
seguidas sin que ninguna se quedara cargando.

## Pruebas

- 198 pruebas de la zona en 21 archivos, todas pasan.
- Tipos: 170 errores. El código de partida traía 187 y no hay ninguno nuevo.
- Textos: no falta ninguno en español ni en inglés. Son nuevos `connection.*` (sin conexión, sesión terminada, sin permiso,
  no cargó, reintentar) y `entities.supply`, `fixedCost`, `medication` y `prescription`.

Para repetirlo:

```bash
npx vitest run convex lib/convex lib/auth lib/permissions lib/api lib/supabase lib/clinic.test.ts contexts hooks --coverage.enabled=false
```

## Hay que desplegar Convex

Sí. Son cambios que se agregan, sin quitar ni renombrar nada: índices nuevos en `convex/schema.ts`, las funciones
`lib/access:forRequest` y `lib/reads:page`, y las lecturas y escrituras por índice de `convex/migration.ts`. La app
funciona antes y después de publicarlos. Mientras no se publiquen usa las funciones anteriores, con sus límites: las
clínicas con más de 8,192 filas en una tabla y la velocidad de guardar.

`npm run convex:prod` enseña lo que cambiaría. Publicarlo es decisión de Ismael.

Quedó sin hacer, por no ser de esta zona: regenerar `convex/_generated/api.d.ts` y anotar los índices en `docs/database/`.
No hay tablas ni campos nuevos.

## Riesgos y cómo volver atrás

- **La caché vive en la memoria de la pestaña.** No se guarda en el teléfono, se borra al cambiar de clínica, al cerrar
  sesión y al entrar otra persona, y se pide de nuevo después de cualquier cambio.
- **Un cambio hecho desde otro teléfono** se ve al volver a la pantalla o a la pestaña, igual que hasta ahora.
- **Los nombres y argumentos de los ayudantes compartidos** son los mismos. Se ensayó la unión con las otras siete ramas en
  una copia desechable. Solo chocan los archivos de textos, y no por los textos de esta zona.
- **Para volver atrás** basta revertir los commits de esta rama. Los índices de Convex pueden quedarse.

## Cambios que propongo en archivos de otras zonas

| Archivo | Cambio | Qué se gana |
|---|---|---|
| `i18n/request.ts`, `app/layout.tsx` | Mandar en cada página solo los textos que usa. Hoy viajan los 243 KB de toda la app | 70 KB menos por apertura, cerca de 0.35 s en 4G lento |
| `app/api/analytics/channel-roi/route.ts` | Leer pacientes, tratamientos y gastos a la vez y no en fila | De 477 a unos 180 ms |
| Rutas de `app/api/dashboard`, `reports` y `analytics` | Leer los tratamientos del periodo con un índice por fecha. Hoy cada una lee toda la historia | Con años de datos, 13 MB menos por ruta. El panel hace más de diez |
| `convex/bookingAvailability.ts` | Leer solo la clínica de la reserva, con el índice `by_clinic`. Hoy lee tres tablas completas de todas las clínicas | Que la página pública siga contestando cuando la base crezca |

## Para después

- Un teléfono nuevo abre el espacio de trabajo más reciente, como hasta ahora. Con varios espacios convendría abrir el que
  más se usa.
- Un cambio hecho por otra persona podría aparecer solo, con las suscripciones de Convex.
- Volver a Pacientes o Servicios todavía dibuja la lista varias veces. Partir la lista en páginas más cortas en el teléfono
  bajaría otro segundo.
- El buscador de tratamientos trae los pacientes y servicios de la clínica en cada búsqueda. Con muchos miles convendría un
  índice de texto.
