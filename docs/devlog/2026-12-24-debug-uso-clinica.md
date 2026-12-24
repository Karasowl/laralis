# Depuración general: usar la app como la clínica (0.9.0)

- Tarea: TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-5vdbdo`, que sale de `debug/union-2026-12-23`
- Versión: sigue en 0.9.0, que todavía no se publica
- Bitácora anterior: [unión de las ocho zonas](2026-12-24-debug-union.md)

## Contexto

Cada zona de la depuración se probó por separado. Aquí se usó la app compilada para producción con las ocho zonas juntas, como lo haría una
persona de la clínica: teléfono de 360 px, tableta de 768 y laptop de 1280, en claro y en oscuro, en español y en inglés, con la base
ficticia.

## Problema

Lo que solo se nota con todo junto:

- Dos zonas atienden el mismo momento de forma distinta, por ejemplo cerrar sesión, y gana la que no avisa.
- Una zona reconoce un error por su texto y otra cambia ese texto.
- Todo se había probado con `AUTH_BACKEND=convex`. La última nota sobre producción dice que usa `dual`, y Supabase ya no contesta.

## Qué se recorrió

| Recorrido | Qué se vio |
|---|---|
| Ingresos, gastos, meta y equilibrio de mayo, noviembre y diciembre | Iguales en el panel, sus pestañas de reportes, Punto de equilibrio y Gastos, y en un conteo aparte de los datos |
| Un día en el teléfono: paciente, cita, completar, cobrar en dos partes, receta y PDF | El panel pasa de $39,900.00 a $40,900.00 y a $42,400.00, igual que el conteo |
| Deshacer: precio, cancelar, reembolsar, borrar tratamiento con receta y gasto con existencias | Las cifras regresan a su lugar y la receta se sigue leyendo |
| Exportar, importar y reservar desde la página pública sin sesión | 195 registros con las mismas cifras en el espacio nuevo, y el original sin cambios |
| Doble toque en Guardar y en Eliminar a 360 px, en ocho pantallas | Una fila por cada Guardar y un borrado por cada confirmación |
| Dos cuentas nuevas en el mismo navegador, con la guía completa e invitación | Nada de la primera queda para la segunda |
| Dueña, administración, doctora, asistente, recepción y solo lectura | Cada quien ve lo suyo, sin pantallas en blanco ni cargando |
| Sin red al guardar y con la respuesta perdida, en ocho formularios y en un cobro | Lo escrito se conserva y queda guardado una vez |
| Lara con el modelo imitado | Recibe las mismas cifras que el panel. Rechazar no guarda nada y Confirmar guarda una vez |
| 14 pantallas del menú, 23 de ajustes y ayuda, las públicas, 85 ventanas y las pestañas de reportes | Sin claves sin traducir, sin botones tapados y sin errores de la app |

Los roles, la cuenta nueva, el acceso y un día de la clínica se repitieron con `AUTH_BACKEND=dual` y un Supabase que no existe.

Al final la rama se mezcló, en una copia aparte, con lo último de `debug/union-2026-12-23` (`9a25698b`). No hay choques, pasan 388 pruebas cortas, y
el acceso, el resumen de Lara y un día de la clínica funcionan igual.

## Qué se corrigió

Los marcados con [DATOS] tocan el acceso y llevaron una revisión aparte. Esa revisión confirmó que nadie ve datos ni permisos que no tenía, y
encontró lo que corrigen los puntos 10 y 11.

### 1. El nombre de quien se registra en este sistema [DATOS]

- **Qué se veía:** "Usuario" en el menú, "Sin nombre" en el perfil, y en Equipo una persona sin nombre ni correo.
- **Causa raíz:** quien viene del sistema anterior tiene una fila en `supabase_auth_users`. Quien se registra ahora solo la tiene en `users`, y
  nadie leía esa.
- **Qué cambió:** la respuesta del acceso usa el nombre de la cuenta cuando no hay otro, y el equipo completa a quien falte.
- **Archivos:** `convex/lib/access.ts`, `lib/convex/server.ts`, `lib/auth-user-profiles.ts`. (`92e10099`)

### 2. Una ventana abierta cuando se vence la sesión [DATOS]

- **Qué se veía:** el aviso decía "Entra de nuevo en otra pestaña y vuelve a intentarlo aquí", y al mismo tiempo la pantalla se iba a la entrada
  con todo lo escrito.
- **Causa raíz:** la ventana la cuidaba una zona y la salida la decidía otra.
- **Qué cambió:** mientras hay una ventana con campos abierta, la pantalla se queda. Si la persona cerró sesión ella misma, no.
- **Archivos:** `contexts/open-window.ts`, `contexts/workspace-context.tsx`. (`f0682455`)

### 3. "Ingresos totales" y "Gastado" eran lo facturado

- **Qué se veía:** "Gastado $25,000.00" de una paciente que debe $5,100.00, y en Tratamientos unos ingresos distintos a los del panel.
- **Causa raíz:** la misma cifra tenía tres nombres. En esta app Ingresos es lo cobrado y Facturado es el precio de lo hecho, pagado o no.
- **Qué cambió:** se llama Facturado en Tratamientos, en la lista, los detalles y la ficha del paciente, y en Rentabilidad. Solo textos.
- **Archivos:** `messages/es.json`, `messages/en.json`, `docs/qa/numeric-oracles.md`. (`ead6e4e4`, `78903d56`)

### 4. Textos cortados

- En el registro, "Ingresa tu nombre" y "Enter your first name" no cabían en tableta ni en laptop. Usan los textos cortos del perfil. (`69658a35`)
- En la guía de configuración a 1280 px, la primera tarjeta quedaba cortada y dos descripciones terminaban en puntos. Ahora caben las cinco.
  (`e5d47a76`)

### 5. Sin internet, la entrada culpaba a la contraseña

- **Qué se veía:** "Revisa el correo y la contraseña" al entrar, y "El código no es correcto o ya venció" al confirmar la cuenta.
- **Causa raíz:** el motivo se buscaba en el texto en inglés del navegador, y `lib/api/browser.ts` ya lo cambia por uno en el idioma de la persona.
- **Qué cambió:** se reconoce por el tipo del error. (`f6be916a`)

### 6. Cerrar sesión que no se pudo [DATOS]

- **Qué se veía:** sin internet, la página de error del navegador. Con un fallo del servidor, el panel otra vez, sin decir nada. En los dos casos la
  sesión seguía abierta.
- **Causa raíz:** el menú avisa cuando no pudo, pero `watchApiRequests` daba por cerrada la sesión aunque la petición fallara.
- **Qué cambió:** solo cuenta cuando el servidor dijo que sí. La persona se queda en su pantalla y lee el aviso. (`15c7df0a`)

### 7. Regresar a la pantalla después de entrar de nuevo [DATOS]

- **Qué se veía:** con la sesión vencida en Gastos, al entrar de nuevo se llegaba al panel.
- **Causa raíz:** con `AUTH_BACKEND=convex` la entrada no recibía la dirección. Con `dual` sí.
- **Qué cambió:** los dos modos la recuerdan. Después de cerrar sesión a propósito no se recuerda, para no dejarle la pantalla a quien entra
  después. Una página que cierra la sesión o una dirección del servidor nunca es un regreso.
- **Archivos:** `middleware.ts`, `components/auth/safe-redirect.ts`, `contexts/open-window.ts`, `contexts/workspace-context.tsx`,
  `components/providers/swr-provider.tsx`. (`bc400aa4`, `63c59325`)

### 8. Con `AUTH_BACKEND=dual`, no tener sesión parecía una falla [DATOS]

- **Qué se veía:** "Algunos datos no se pudieron cargar" en la entrada, el registro y la recuperación, a cualquiera que las abriera. Y al cerrar
  sesión en una pestaña, la otra se quedaba con los datos en pantalla.
- **Causa raíz:** en ese modo contesta al final Supabase con "Auth session missing!", y se comparaba con el texto sin el signo. La respuesta era 503
  en vez de 401.
- **Qué cambió:** se reconocen los dos textos. Una falla de Convex se sigue tratando como falla y no saca a nadie.
- **Archivos:** `lib/auth/request-access.ts`, `lib/auth/server-auth.ts`, `app/api/permissions/session/route.ts`. (`b3ed91e8`)

### 9. Con `AUTH_BACKEND=dual`, la contraseña equivocada decía que no hay internet

- **Causa raíz:** después de Convex se intenta con Supabase, que ya no contesta, y se enseñaba esa última falla.
- **Qué cambió:** si Supabase no contesta, vale lo que dijo Convex. Igual al pedir el código para cambiar la contraseña. (`e139b9cd`)

### 10. Cerrar sesión con otra pestaña abierta [DATOS]

- **Qué se veía:** al cerrar sesión en una pestaña, la otra podía quedarse con la lista de pacientes y una ventana a medio llenar. Y si el
  servidor rechazaba el cierre, la persona regresaba al panel sin aviso, con la sesión abierta.
- **Causa raíz:** la página empezaba a cambiar antes de vaciar lo guardado en el navegador, que es lo que avisa a las otras pestañas. La respuesta
  del cierre no se revisaba.
- **Qué cambió:** lo guardado se vacía en cuanto el servidor cierra la sesión, las otras pestañas salen sin preguntar de nuevo, y un cierre
  rechazado se dice.
- **Archivos:** `hooks/use-auth.ts`, `contexts/open-window.ts`. (`04ae1ac9`)

### 11. El resumen de Lara cuando se vence la sesión

- **Qué se veía:** el último paso de un registro hecho con Lara no tiene campos, así que no contaba como una ventana a medio llenar y se perdía
  todo. Al intentar guardar, el aviso pedía revisar los datos.
- **Qué cambió:** el resumen se conserva, y el aviso dice que la sesión terminó y qué hacer. Se guarda una vez.
- **Archivos:** `contexts/open-window.ts`, `components/ai-assistant/EntryMode/use-entry-form.ts`, `messages/ai-assistant.es.json` y
  `messages/ai-assistant.en.json`. (`57ec4cfa`)

## Antes y después

| Caso | Antes | Después |
|---|---|---|
| Entrar sin internet | "Revisa el correo y la contraseña" | "No hay conexión. Revisa tu internet y vuelve a intentarlo." |
| Contraseña equivocada, con `dual` | "No hay conexión" | "El correo o la contraseña no son correctos." En producción, que esconde el motivo, "Revisa el correo y la contraseña" |
| Abrir la entrada, con `dual` | Aviso de que faltan datos | Sin avisos |
| Cerrar sesión sin internet | Página de error del navegador | Aviso, y la pantalla se queda |
| Sesión vencida en Gastos, con `convex` | Al entrar, el panel | Al entrar, Gastos |
| Sesión vencida con una ventana abierta, en ocho formularios y con Lara | Se perdía lo escrito | Se conserva y se guarda una vez |
| Cerrar sesión con una ventana abierta en otra pestaña | Los pacientes seguían a la vista | Las dos llegan a la entrada |

## Tiempos en un teléfono lento

Teléfono de 360 px, procesador cuatro veces más lento, 1.6 Mbps y 562 ms de red, y diez veces los datos de muestra. En segundos, hasta que la
pantalla enseña sus datos. La columna de antes viene de la [bitácora de velocidad](2026-12-23-debug-velocidad.md).

| Pantalla | Velocidad | Ahora | Pantalla | Velocidad | Ahora |
|---|---|---|---|---|---|
| Panel | 8.3 | 8.0 | Equipo | 5.5 | 5.7 |
| Pacientes | 7.5 | 8.9 | Costos fijos | 5.8 | 6.4 |
| Activos | 5.6 | 6.2 | Bandeja | 5.3 | 5.2 |
| Gastos | 6.2 | 6.4 | Recetas | 6.0 | 6.0 |
| Insumos | 6.1 | 6.7 | Mercadotecnia | 5.3 | 5.9 |
| Punto de equilibrio | 5.7 | 5.9 | Tiempo | 5.7 | 6.0 |
| Tratamientos | 7.1 | 7.7 | Calendario | 5.1 | 5.2 |
| Servicios | 8.1 | 7.0 | Ajustes | 4.7 | 4.6 |

- Promedio: 6.3 contra 6.1.
- Pacientes es la única que sube más de un segundo. Su lista trae ahora lo que cada quien hizo y debe, 378 KB que aquí viajan sin comprimir. En
  Vercel viajan comprimidos (17 KB), cerca de dos segundos menos.
- Dentro de la app: una pantalla nueva 3.0 (antes 2.6), volver a una ya vista 1.0 (antes 1.7).

## Cinco usos reales

1. En el teléfono, sin internet, Cerrar sesión: aviso claro, los pacientes siguen en pantalla y con la red de vuelta todo abre.
2. Alta de un paciente con la sesión vencida: la ventana conserva los nombres, se entra en otra pestaña y se guarda una vez (42 a 43 pacientes).
3. Sesión vencida en Gastos: al entrar de nuevo abre Gastos, tocando el menú, abriendo la dirección o recargando.
4. Dos pestañas: una cierra sesión, la otra va a la entrada, y la asistente que entra ahí ve Tratamientos y nada de la dueña.
5. Con `dual`: contraseña equivocada, cuenta nueva con su código, y paciente, cita y tratamiento completado. El panel sube $2,500.00, igual que el
   conteo.

## Cómo probar

1. `npm run dev:cloud` prepara la base ficticia. Para medir y revisar se compila: `npx next build` y `npx next start` en `apps/dental`.
2. Para el modo de producción, las dos órdenes con `AUTH_BACKEND=dual NEXT_PUBLIC_AUTH_BACKEND=dual NEXT_PUBLIC_SUPABASE_URL=https://supabase.invalid`.
3. Pruebas cortas: `npx vitest run contexts components/auth components/ai-assistant lib/auth lib/api hooks/use-auth.test.tsx middleware.test.ts`.
4. Cerrar sesión: abrir Pacientes en dos pestañas, dejar una ventana a medio llenar en una y cerrar sesión en la otra. Las dos llegan a la entrada.

Pruebas nuevas: `middleware.test.ts`, `contexts/sign-out.test.tsx`, y casos en las de sesión, avisos de entrada, identidad y nombres de cuenta.

Textos que cambiaron en los dos idiomas: `auth.register.firstNamePlaceholder`, `auth.register.lastNamePlaceholder`, `treatments.summary.totalRevenue`,
`patients.stats.total_revenue`, `patients.totalSpent`, `patients.activity.spent` y `dashboard.profitability.total_revenue`. Una clave nueva:
`aiAssistant.entry.problems.sessionEnded`.

## Convex

`apps/dental/convex/lib/access.ts` va con el despliegue de Convex que la unión ya necesita. Sin él todo funciona, y quien se registró en este
sistema sigue viendo "Usuario" en el menú.

## Riesgos y cómo volver atrás

- Cada arreglo es un commit aparte y se puede revertir solo. Ninguno cambia datos guardados.
- Quien entra después de que se venció la sesión de otra persona llega a la pantalla donde estaba. Si no tiene permiso, lee "Acceso Denegado" con el
  menú a la mano. Con `dual` ya era así.

## Lo raro, sin corregir

- Con `dual`, un navegador que conserva una galleta vieja de Supabase y no tiene sesión espera 2.5 segundos por página y 25 por respuesta. Se quita
  al cerrar sesión, y desaparece al pasar producción a `AUTH_BACKEND=convex` (TASK-20260731-supabase-project-status).
- Con la sesión terminada, lo escrito fuera de una ventana (perfil, respuesta de la bandeja, reservas en línea y cambio de contraseña) se pierde al
  regresar a la pestaña. También una ventana abierta, si es la misma pestaña la que descubre que la sesión se cerró desde otro equipo.
- Si Convex falla justo cuando se renueva la sesión, la librería de acceso la da por terminada y hay que entrar de nuevo.
- `scripts/firewall/rules.sh` permite 20 peticiones de acceso cada 5 minutos por dirección de internet, y cada cierre de sesión usa tres. Si esa regla
  está activa, una clínica que comparte la red puede toparse con ella al cambiar de turno. Ahora la app lo dice.
- Una prueba de `contexts/workspace-context.test.tsx` depende de tiempos de 20 ms y falló una vez con la máquina cargada.
- Doble toque en Eliminar del menú de una fila, en Gastos, Costos fijos, Activos y a veces Insumos: la pregunta se abre y se cierra. No borra nada.
- Después de importar una copia, al entrar de nuevo abre el espacio importado y no el último que se usó.
- Escribir a mano la dirección de Punto de equilibrio sin permiso deja ver sus dos botones arriba de "Acceso Denegado". La guía de configuración se
  abre también a la doctora si escribe la dirección.
- El menú dice Mercadotecnia y la pantalla se titula Marketing. En la laptop, Configuración sale dos veces en el menú.
- El registro que se abre desde una invitación no trae el correo invitado.
- Las cuentas nuevas enseñan el nombre completo en Nombre, y Apellido como "Sin escribir".
- Los nombres de las plataformas de mercadotecnia quedan en español en la versión en inglés, porque vienen de la base.
- Cuando se pierde la respuesta al guardar, Activos, Costos fijos, Insumos, Servicios y Gastos dicen que no hay conexión sin avisar que quizá se
  guardó. Repetir no duplica.
- Recargar justo cuando se renueva la sesión puede enseñar la pregunta del navegador "¿Salir del sitio?". Viene de la librería de acceso.
- `convex/_generated/api.d.ts` está atrasado respecto a las funciones de la rama.

Lo que ya está decidido en `tasks/2026-12-24-debug-decisions.md` no se tocó aquí.

## Falta

- Las pruebas completas, una vez, con el paquete cerrado (TASK-20261223-debug-general).
- Lara contestando de verdad y con voz, y la comparación con los datos reales, que este entorno no puede hacer.
