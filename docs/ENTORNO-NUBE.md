# Laralis en la nube de Claude Code

Hay dos entornos. Se elige uno al abrir la sesión en claude.ai/code, con el repositorio `Karasowl/laralis`.

| Entorno | Para qué | Qué tiene |
| --- | --- | --- |
| Default, el de fábrica | El trabajo de siempre | Clínica ficticia y ninguna llave. No hay que configurar nada |
| Laralis completo | Cuando la tarea necesita datos o servicios reales | Copia de los datos reales, Lara, correo, WhatsApp, Cypress y publicación en Convex |

## Cómo se usa

Al abrir la sesión, `.claude/settings.json` corre `scripts/cloud-setup.sh`, que instala las dependencias.

Desde una terminal, con la rama ya subida a GitHub, `claude --cloud "<tarea>"` usa el entorno que la cuenta tenga como
predeterminado.

Dentro de la sesión, la app se levanta así:

```bash
npm run dev:cloud
```

- La app queda en `http://localhost:3000` y Convex en el puerto 3210. Los cambios en `convex/` se aplican solos.
- Se entra con `qa-owner@laralis.test`. La contraseña es `DEFAULT_PASSWORD` en
  `apps/dental/scripts/qa-stage-seed.mjs`.
- `npm run dev:cloud -- --reseed` deja los datos como al principio.
- Los datos son de mayo de 2026. El panel abre en el mes actual y muestra ceros hasta que se elige ese periodo.
- La primera vez que se abre una pantalla tarda unos segundos en compilar. Medido en la nube: el panel mostró sus
  datos a los 13 segundos la primera vez y a los 3 la segunda.

## Por qué el entorno de fábrica no toca datos reales

No recibe ninguna llave. Cada sesión baja el programa oficial de Convex, levanta su propia base y la llena con la
clínica ficticia de `docs/qa/dataset.json`: 2 clínicas, 30 pacientes y 32 tratamientos.

`dev:cloud` ignora cualquier llave o dirección de Convex que ya esté puesta en la máquina, y se niega a correr si
encuentra un `.env.local` que no haya creado él. La red del entorno de fábrica tampoco deja llegar a
`*.convex.cloud`, donde viven los datos reales.

## El entorno "Laralis completo"

### Crearlo, una vez por cuenta

1. En la computadora de Ismael, `bash scripts/cloud-keys.sh`. Junta las llaves de producción, crea una llave de Convex
   para la nube y deja todo en el portapapeles, sin mostrarlo. Pide apagar KDE Connect y ClipCascade si están
   compartiendo el portapapeles con otro equipo.
2. En claude.ai/code, **New environment**. Nombre: `Laralis completo`. También se le puede pedir a Claude en una sesión
   de la nube: propone el entorno en una tarjeta y solo hay que aceptarla. Esa herramienta no admite comodines, por eso
   los dominios de Convex van completos.
3. **Network access**: `Limited`, con **Allow package managers** marcado y estos dominios:

```text
superb-grouse-940.convex.cloud
api.convex.dev
openrouter.ai
api.deepgram.com
api.resend.com
api.twilio.com
waba.360dialog.io
download.cypress.io
cdn.cypress.io
```

4. **Environment variables**: pegar lo que dejó el paso 1. El campo **Setup script** se queda vacío.

Todas las llaves se llaman `LARALIS_REAL_<nombre>`. Ningún otro programa lee ese nombre, así que las pruebas, la
compilación o un comando suelto de Convex no pueden usarlas sin querer. Solo las usan `dev:cloud` y `convex:prod`.

Cualquier comando de una sesión de ese entorno puede leer las llaves. Para retirarlas, se borra la llave `nube-...` en
el panel de Convex y se vacían las variables del entorno.

### Datos reales

```bash
npm run dev:cloud -- --real
```

Baja una copia de producción a la base local de la sesión. Producción solo se lee: lo que se cambie o se borre en la
sesión se queda en la copia. Se entra con el mismo usuario y contraseña de siempre, que en la copia es dueño de todos
los espacios. `npm run dev:cloud -- --real --reseed` vuelve a bajarla, y `npm run dev:cloud` regresa a la clínica
ficticia.

La copia no trae contraseñas, sesiones, preferencias de usuario ni invitaciones, tampoco los permisos de Google Calendar
ni los teléfonos suscritos a avisos. Los archivos guardados, que hoy son los respaldos de la clínica, tampoco se copian.

### Lara, correo y WhatsApp

Funcionan con `dev:cloud`, con datos ficticios o reales. Un candado (`apps/dental/scripts/cloud/message-guard.mjs`)
revisa cada correo, SMS y WhatsApp: solo sale si el destinatario está en `LARALIS_REAL_RECIPIENTS`. A cualquier otro la
app le muestra el error "dev:cloud blocked this message". El candado solo existe en la nube, no en producción.

Las credenciales de Twilio y 360dialog no quedan en la base de la sesión. En su lugar hay un texto `dev-cloud-...`, y el
candado pone la credencial en el mensaje después de aprobarlo. Otro Next.js abierto a mano no puede enviar nada.

Al 2026-12-23 ningún envío llega: Resend dice que `laralis.com` no está verificado y Twilio que la cuenta no está activa.
Se arregla en sus paneles (TASK-20261223-sender-accounts). Un cambio de llave hay que ponerlo también en el entorno.

No se puede recibir. Twilio y Resend no pueden llamar a una máquina de la nube, así que las respuestas de un paciente se
prueban con las pruebas de Cypress o en producción.

### Publicar funciones de Convex

```bash
npm run convex:prod
npm run convex:prod -- --deploy
```

El primero enseña qué cambiaría y no publica nada. El segundo publica en producción, y solo se corre cuando Ismael lo
pide en esa conversación. Se niega si hay cambios sin commit en `apps/dental/convex`.

## Qué se puede hacer

| Trabajo | En la nube |
| --- | --- |
| Pantallas, API y lógica, con la app corriendo | Sí |
| Funciones de Convex | Sí, contra la base local |
| Tipos, pruebas y compilación | Sí |
| Ver y capturar pantallas | Sí, con el Chrome de la máquina y `playwright-core`, que ya es dependencia |
| Pruebas de Cypress | Sí, si la red del entorno deja bajar Cypress. Ver abajo |
| Subir rama y abrir PR | Sí, con `gh api`. `gh pr` y `gh issue` fallan ahí |
| Publicar la app | Vercel publica en producción cuando un cambio llega a `main`. Cada rama subida crea además un despliegue de prueba |
| Publicar funciones de Convex en producción | Solo en "Laralis completo" |
| Lara, y enviar WhatsApp y correo de verdad | Solo en "Laralis completo" |
| Registro de cuenta nueva | Solo en "Laralis completo", con un correo de la lista permitida |
| Revisar un problema con datos reales | Solo en "Laralis completo" |
| Recibir mensajes de WhatsApp | No |

## Cypress

Cypress se descarga aparte, y un entorno con la red limitada bloquea esa descarga. Con la red sin restricciones funciona en
cualquiera, también sin llaves, como se comprobó el 2026-12-24. La app se abre en un modo propio, con la clínica ficticia en
una base aparte y sin ninguna llave real, porque las pruebas mandan mensajes y le hablan a Lara:

```bash
npx cypress install
npm run dev:cloud -- --cypress
```

Con la app abierta, en otra terminal y desde `apps/dental`:

```bash
CYPRESS_BASE_URL=http://localhost:3000 CYPRESS_TEST_EMAIL=qa-owner@laralis.test \
CYPRESS_TEST_PASSWORD='<DEFAULT_PASSWORD>' \
npx cypress run --spec cypress/e2e/stage/01-readonly-dental-flow.cy.ts
```

Las pruebas que cuentan registros no pueden correr al mismo tiempo que las que crean y borran. Antes de correrlas todas
conviene `npm run dev:cloud -- --cypress --reseed`, porque algunas dejan registros cuando fallan.

De los 43 archivos de `cypress/e2e/stage` pasan completos 38. Los otros 5 son 17, 35, 37, 39 y 40, los de los avisos, y lo que
espera cada uno está en `tasks/2026-12-23-convex-only-gaps.md`.

Para que un fallo sea de la app y no de la máquina:

- En modo de desarrollo la app toma más memoria con cada página que abre. Una copia pasó de 2 a 8 GB en once archivos y,
  con otra copia abierta al lado, el sistema la cerró a media prueba. Para correr los 43 conviene tener una sola copia,
  cerrarla cada ocho archivos más o menos y volver a abrirla sin `--reseed`.
- La primera vez que se abre una página, la app la compila. Con la máquina ocupada eso puede pasar de los 10 segundos que
  espera la prueba, y sale `ESOCKETTIMEDOUT`. Se evita con `--config '{"e2e":{"responseTimeout":90000}}'` en el comando. La
  forma corta, `--config responseTimeout=90000`, no hace nada, porque manda lo que dice `cypress.config.ts`.
- Las pruebas 07 y 24 comparan fotos y necesitan `CHROME_PATH=/usr/bin/google-chrome` en el comando. Si una pantalla cambió a
  propósito, primero se abre la imagen nueva en `cypress/visual-actual` y luego se acepta repitiendo la prueba con
  `CYPRESS_UPDATE_SNAPSHOTS=true`.

## Fallos que ya estaban en `main`

No los causa la nube. Medidos el 2026-12-23 sobre `0720b97`:

- 187 errores de tipos.
- 10 pruebas en `tests/api/multitenancy.test.ts` y `tests/api/integration/complete-flow.test.ts`. Pasan desde la unión del
  2026-12-24: eran pruebas viejas de Supabase.
- `00-auth-and-shell.cy.ts`, "existing-account error": busca el mensaje que daba Supabase al registrar un correo
  que ya existe.
