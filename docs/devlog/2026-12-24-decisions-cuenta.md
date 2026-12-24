# Decisiones de la depuración: entrar, cuenta, encabezado y textos legales

- Tarea: TASK-20261224-debug-decisions
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-g5m9e3`, que sale de `debug/union-2026-12-23` y ya tiene junto su
  commit `e25f7a2d`
- Versión: sigue en 0.9.0, que todavía no se publica
- Bitácoras anteriores: [unión de las ocho zonas](2026-12-24-debug-union.md), [uso como la clínica](2026-12-24-debug-uso-clinica.md) y
  [base visual](2026-12-23-debug-base-visual.md), donde están los casos 1 a 3 con su ejemplo

## Contexto

La depuración general dejó casos con dos respuestas razonables. Ismael ya los contestó. Esta parte construye los cinco que tocan la entrada, la
cuenta, el encabezado y los textos legales. Los marcados con [DATOS] tocan el acceso, los permisos o dónde se guarda algo, y llevaron una revisión
aparte.

## Problema

- La casilla "Recordarme" de la entrada no hacía nada.
- Para cambiar de clínica había que ir a Configuración, aunque su nombre está siempre a la vista.
- La política de privacidad nombraba a un proveedor que ya no se usa, y la ayuda ofrecía correos que nadie lee.
- El botón para borrar una clínica lo tenía también quien no es su dueño.

## Qué cambió

### 1. "Recordarme" funciona [DATOS]

- **Qué hace:** marcada, la sesión dura 30 días. Sin marcar, termina al cerrar el navegador. La casilla empieza sin marcar.
- **Causa raíz:** la casilla no llegaba a ninguna parte. Hay dos formas de sesión, la de Convex Auth y la firmada para quien viene del sistema
  anterior, y ninguna sabía qué había elegido la persona.
- **Cómo funciona:** el servidor escribe la elección en una cookie propia, `laralis_remember`, que se renueva y se va junto con la sesión. La lee el
  middleware, que es quien renueva la sesión cada hora, y le pone fecha o no a sus cookies. En la sesión firmada la elección viaja dentro.
- **Lo que hay que cuidar:** la elección no se pierde al renovar la sesión, al guardar el perfil ni al confirmar una cuenta con el código del correo.
  Una sesión que ya estaba abierta conserva el final que tenía.
- **Archivos:** `lib/auth/remember-session.ts`, `middleware.ts`, `app/api/auth/convex-login/route.ts`,
  `app/api/auth/convex-password-reset/complete/route.ts`, `lib/auth/convex-session.ts`, `lib/security/account.ts`, `lib/security/session-cookies.ts`,
  `app/auth/logout/route.ts`, `hooks/use-auth.ts`, `app/auth/login/page.tsx`. (`f77604e5`)

### 2. Cambiar de clínica desde el encabezado

- **Qué hace:** al tocar el nombre de la clínica se abre la lista, con la elegida marcada. Funciona igual en el teléfono y con teclado. Con una sola
  clínica es texto, sin borde ni flecha.
- **Todas las pantallas pasan a la nueva:** la página se carga otra vez desde el principio, así que nada de la clínica anterior queda a la vista. Se
  conserva la pantalla en la que estaba la persona, salvo la ficha de un paciente, que regresa a la lista.
- **Lo escrito sin guardar:** se pregunta antes, con "Seguir aquí" elegido de entrada. Escape y Atrás también significan quedarse. Cada pantalla que
  guarda algo escrito lo avisa con `useUnsavedWork`. Las ventanas ya preguntaban por su cuenta.
- **Dos pestañas en clínicas distintas [DATOS]:** cada una recuerda la suya y la dice en todas sus peticiones, en la cabecera `x-clinic-id`. El servidor
  comprueba el permiso como con cualquier clínica nombrada en una petición. La cookie `clinicId` es una sola para todo el navegador, y ya solo decide en
  qué clínica se abre una pestaña nueva.
- **Corrección después de la revisión:** la pestaña en uso podía pasar sola a la clínica de la otra, y lo que la persona tenía escrito se guardaba allí.
  Ahora una pestaña cambia nada más en tres casos: la persona la cambia en ella, algo que hizo en ella abre otra clínica (crear un espacio, seguir con su
  configuración, importar), o ya no puede entrar a la que tenía.
- **Si pierde la clínica mientras la tiene abierta**, porque alguien la borra o le quita el acceso, la pestaña tampoco pasa a otra con la pantalla como
  estaba. Con una ventana abierta o algo sin guardar se queda, y Guardar contesta que no hay permiso. Sin nada escrito, la página se carga desde el
  principio en la clínica que sí puede abrir, y si enseñaba la ficha de un paciente abre la lista. Hasta que la página se va, lo que se haga en ella
  sigue nombrando la clínica que tenía.
- **Causa raíz:** eran dos. La pestaña seguía a la cookie, que cualquier otra puede cambiar, cada vez que volvía a preguntar por la sesión. Y la primera
  pregunta por la sesión sale antes que el código de la página, porque `next.config.mjs` la adelanta para que la app abra más rápido, así que no podía decir
  la clínica de la pestaña. El navegador reutiliza esa respuesta adelantada aunque después se pida con otra cabecera. Por eso, cuando la respuesta no es de
  la clínica de la pestaña, se pide otra vez con `?clinicId=` en la dirección.
- **Una cookie que hay que reponer:** borrar un espacio quita también `workspaceId`, que el servidor mira antes de abrir una página. Antes la reponía la
  pestaña al cambiar de clínica sin cargarse. Ahora la repone `leaveLostClinic` antes de cargar la página, o a una cuenta del sistema anterior la mandaría a
  la pantalla de alta.
- **Una pregunta que sobraba:** la sesión se renueva al abrir cada página, y durante cerca de un segundo su biblioteca hace que el navegador pregunte
  "¿Salir del sitio?". Le salía a quien cambiaba de clínica justo entonces, sin tener nada escrito. Ahora el cambio espera a que termine
  (`lib/leave-page.ts`).
- **Archivos:** `components/layouts/ClinicSwitcher.tsx`, `components/layouts/use-open-clinic.tsx`, `components/layouts/ContextIndicator.tsx`,
  `components/layouts/AppLayout.tsx`, `components/layouts/MobileHeader.tsx`, `components/ui/close-on-back.tsx`,
  `components/providers/swr-provider.tsx`, `contexts/active-clinic.ts`, `contexts/use-active-clinic.ts`, `contexts/workspace-context.tsx`,
  `hooks/use-unsaved-work.ts`, `lib/tab-clinic.ts`, `lib/api/browser.ts`, `lib/clinic.ts` y las pantallas que avisan de lo escrito: Notificaciones,
  Preferencias, Cuenta, Seguridad, Bandeja de entrada y Lara. (`77f03bd4`) La corrección agrega `app/api/permissions/session/route.ts` y
  `lib/leave-page.ts` (`cdbba3b9`), y lo de perder la clínica abierta está en `contexts/workspace-context.tsx`. (`37d3f7cd`)

### 3. Textos legales, ayuda y correos

- **Qué dice ahora:** la política de privacidad nombra a Convex, con la fecha del cambio, y explica dónde puede cada persona corregir, descargar y borrar
  sus datos. Ningún texto, en español ni en inglés, tiene un correo de laralis.com.
- **Un solo lugar para el correo:** `lib/contact.ts`. Mientras `CONTACT_EMAIL` esté vacío no se enseña nada sobre él: ni la sección de contacto de los
  textos legales, ni la de la ayuda, ni las líneas de facturación y de la entrada. Al escribirlo aparecen las cinco.
- **Lo que se reescribió porque no pasa:** contestar en 24 a 48 horas o en 30 días, avisar de cada cambio por correo, y "Avisa a soporte" en los errores de
  registro, de código, de avisos y de calendario. Cada uno dice ahora qué puede hacer la persona.
- **Dos frases de la ayuda que no eran ciertas:** que un paciente pide datos de contacto, y dónde aparecen los datos de la clínica.
- **Archivos:** `lib/contact.ts`, `components/layouts/LegalPage.tsx`, `components/auth/AuthLayout.tsx`, `app/privacy/page.tsx`, `app/terms/page.tsx`,
  `app/help/page.tsx`, `app/billing/page.tsx`, `messages/es.json`, `messages/en.json`. (`e7243282`)

### 4. Solo el dueño borra una clínica [DATOS]

- **Qué hace:** el botón sale solo para quien es dueño del espacio de trabajo, y el servidor contesta que no a los demás. Editar los datos de la clínica
  sigue igual para quien administra.
- **Causa raíz:** borrar pedía el mismo permiso que editar.
- **Archivos:** `app/api/clinics/[id]/route.ts`, `app/settings/workspaces/WorkspacesClinicsSettingsClient.tsx`. (`d94f03f9`)

### 5. La tarjeta de los dos pasos sale de Configuración por ahora [DATOS]

- **Archivos:** `app/settings/security`, `app/api/settings/security/mfa`, `messages/es.json`, `messages/en.json`. (`4a7df998`)

## Antes y después

| Caso | Antes | Ahora |
|---|---|---|
| Entrar con "Recordarme" y cerrar el navegador | Pide entrar otra vez | Sigue dentro, 30 días |
| Entrar sin marcarla, con la contraseña del sistema anterior | La sesión duraba 30 días | Termina al cerrar el navegador |
| Cambiar de clínica | Configuración, Espacios y clínicas, Usar | Tocar el nombre en el encabezado |
| Guardar en dos pestañas con clínicas distintas | Dependía de cuál cargó al final | Cada una guarda en la que enseña |
| Buscar ayuda | Correos que nadie lee | Lo que la persona puede hacer en la app |
| Borrar una clínica | Quien puede editarla | Solo el dueño |

## Textos

- Nuevos: `navigation.changeClinic`, `navigation.openingClinic`, `navigation.leaveUnsaved.*` y `auth.layout.needHelp`.
- Quitados: `auth.verifyEmail.contactSupport`, `auth.verifyEmail.supportEmail`, `settings.security.twoStep.*` y `profile.twoFactor`.

## Lo que se guarda

No hay tablas ni campos nuevos en Convex, y nada de lo ya guardado se reescribe. En el navegador hay una cookie nueva, `laralis_remember`, que escribe el
servidor y la página no puede leer. La sesión firmada tiene un dato más, `endsWithBrowser`, y una sesión anterior que no lo tiene se lee como siempre.

## Qué se probó con la app compilada

Con la clínica ficticia, a 360 y 1280 px, y el encabezado también en tableta. La entrada, las dos pestañas y borrar una clínica se repitieron en los dos
modos que puede tener producción, `convex` y `dual`.

| Uso | Qué se vio |
|---|---|
| Sesión abierta con la versión anterior y cambio de versión | Sigue abierta, también una hora después y al volver a abrir el navegador si ya duraba 30 días |
| Entrar con y sin "Recordarme", cerrar el navegador y volver | Marcada sigue dentro. Sin marcar pide entrar |
| Cerrar sesión en los dos casos | No queda ninguna cookie de sesión y el servidor contesta que no hay nadie dentro |
| Dos pestañas en clínicas distintas, guardar en cada una | Cada paciente quedó en la clínica que enseñaba su pestaña |
| Dos pestañas, una pierde la conexión y vuelve, o tiene una ventana a medias, o se regresa a ella antes de que conteste el servidor | Ninguna pasó sola a la clínica de la otra |
| Crear un espacio, seguir con otro a medias, cancelarlo, importar uno y borrar la clínica en uso | La pestaña abre la que corresponde y la otra no se mueve |
| Quitarle a alguien la clínica que tiene abierta, o borrarla sola o con su espacio desde otra pestaña, con un paciente o un ajuste a medias | Se queda con lo escrito y Guardar contesta que no hay permiso. Nada llegó a la otra clínica |
| Lo mismo sin nada escrito, en nueve pantallas y en la ficha de un paciente | La página se abre en la clínica que sí puede ver, sin avisos falsos |
| Devolverle el acceso con la ventana todavía abierta | Guardar funciona y queda en la clínica correcta |
| Empezar de nuevo una configuración, o terminar otra, con un activo a medias en otra pestaña | Se guardó en la clínica que enseñaba esa ventana |
| Cambiar con un formulario a medias | Pregunta. Quedarse conserva lo escrito y cambiar abre la otra clínica |
| Cambiar sin conexión o con un servidor que no contesta | Avisa y se queda en la clínica en la que estaba |
| Administrar e intentar borrar una clínica, también llamando a la ruta | No sale el botón, la ruta contesta que no y no se pierde nada |
| Leer completos los textos legales, la ayuda y los errores de la entrada | Mismo contenido en los dos idiomas, sin correos ni plazos de respuesta |

## Cómo probar

Con `npm run dev:cloud` y las cuentas ficticias. `qa-owner` y `qa-admin` tienen dos clínicas. `qa-viewer` tiene una.

1. Entrar con y sin "Recordarme", cerrar el navegador y volver. Cerrar sesión en los dos casos y volver a abrir.
2. Tocar el nombre de la clínica a 360 y a 1280 px, con el ratón y con el teclado. Repetir con algo escrito en Notificaciones.
3. Abrir dos pestañas en clínicas distintas, guardar un paciente en cada una y revisar en cuál quedó.
4. Entrar como `qa-admin` en Espacios y clínicas: se puede editar y no se puede borrar.
5. Leer Privacidad, Términos y Ayuda en los dos idiomas.

Pruebas cortas de esta parte, desde `apps/dental`:

```bash
npx vitest run --coverage.enabled=false middleware.test.ts lib/auth lib/api lib/clinic.test.ts lib/contact.test.tsx lib/leave-page.test.ts lib/security \
  hooks/use-auth.test.tsx contexts components/layouts components/auth components/providers app/auth app/settings app/api/auth app/api/clinics \
  app/api/permissions app/api/settings
```

### Pruebas de Cypress que quedaron viejas

Se corrigieron tres y no se corrieron con Cypress, que va una sola vez al final.

- `21` y `22`: elegían la otra clínica llamando a la ruta y luego abrían una página. La pestaña ahora se queda en la suya, así que la `22` iba a fallar y la
  `21` ya no miraba la clínica que dice. Usan un paso nuevo, `cy.openClinic`, que la cambia desde el encabezado como la persona.
- `32`: la parte de la tarjeta que salió de Configuración.

Los pasos de la `07`, la `21` y la `22` se repitieron uno por uno en la app compilada y pasan. Las cuatro imágenes de referencia que enseñan el encabezado
siguen sirviendo: la que más cambia tiene un 2% de diferencia y la prueba acepta hasta un 4%.

## Riesgos y cómo volver atrás

- Cada decisión está en su commit y se puede deshacer sola con `git revert`.
- Un navegador configurado para reabrir sus pestañas conserva la sesión aunque no se haya marcado "Recordarme". Lo decide el navegador.
- El cambio de clínica carga la página entera. Tarda lo mismo que abrirla.
- Si alguien borra una clínica mientras otra persona trabaja en ella, guardar contesta que no. Lo escrito no se va a otra clínica.

## Qué sigue

- Escribir el correo de contacto en `lib/contact.ts` cuando exista uno que alguien lea.
- Reservas: avisar de lo escrito en `app/settings/booking/BookingSettingsClient.tsx`. Va junto a los demás estados, después de la línea 32, porque más abajo
  la pantalla ya pudo terminar antes: `useUnsavedWork(stored !== null && JSON.stringify(form) !== JSON.stringify(stored.form))`. El archivo es de otra parte.
  Mientras no lo avise, quien pierde la clínica con algo escrito ahí también pierde lo escrito, que ya no se podía guardar.
