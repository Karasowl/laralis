# Laralis en la nube de Claude Code

## Cómo se usa

No hay que crear ni configurar nada. En claude.ai/code se elige el repositorio `Karasowl/laralis` con el entorno
que viene de fábrica (Default). Al abrir la sesión, `.claude/settings.json` corre `scripts/cloud-setup.sh`, que
instala las dependencias. Mientras este cambio no esté en `main`, hay que elegir la rama `chore/cloud-environment`.

Desde una terminal, con la rama ya subida a GitHub:

```bash
claude --cloud "<tarea>"
```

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

## Por qué no toca datos reales

La nube no recibe ninguna llave. Cada sesión baja el programa oficial de Convex, levanta su propia base y la llena
con la clínica ficticia de `docs/qa/dataset.json`: 2 clínicas, 30 pacientes y 32 tratamientos.

`dev:cloud` ignora cualquier llave o dirección de Convex que ya esté puesta en la máquina, y se niega a correr si
encuentra un `.env.local` que no haya creado él. La red del entorno de fábrica tampoco deja llegar a
`*.convex.cloud`, donde viven los datos reales.

## Qué se puede hacer

| Trabajo | En la nube |
| --- | --- |
| Pantallas, API y lógica, con la app corriendo | Sí |
| Funciones de Convex | Sí, contra la base local |
| Tipos, pruebas y compilación | Sí |
| Ver y capturar pantallas | Sí, con el Chrome de la máquina y `playwright-core`, que ya es dependencia |
| Pruebas de Cypress | No en el entorno de fábrica. Ver abajo |
| Subir rama y abrir PR | Sí, con `gh api`. `gh pr` y `gh issue` fallan ahí |
| Publicar la app | Vercel publica en producción cuando un cambio llega a `main`. Cada rama subida crea además un despliegue de prueba |
| Publicar funciones de Convex en producción | No. Necesita una llave que la nube no tiene |
| Lara, WhatsApp y correo de verdad | No. Necesitan sus llaves |
| Registro de cuenta nueva | No. Necesita recibir el correo con el código |
| Revisar un problema con datos reales | No |

## Cypress

El entorno de fábrica bloquea la descarga de Cypress. Para usarlo hay que crear un entorno propio en claude.ai/code, con
**Network access** en `Limited`, **Allow package managers** marcado y estos dominios: `download.cypress.io` y
`cdn.cypress.io`. En esa sesión, `npx cypress install` y, con `npm run dev:cloud` corriendo, desde `apps/dental`:

```bash
CYPRESS_BASE_URL=http://localhost:3000 CYPRESS_TEST_EMAIL=qa-owner@laralis.test \
CYPRESS_TEST_PASSWORD='<DEFAULT_PASSWORD>' \
npx cypress run --spec cypress/e2e/stage/01-readonly-dental-flow.cy.ts
```

Las pruebas que cuentan registros no pueden correr al mismo tiempo que las que crean y borran. Las que usan `cy.task`
para preparar sus datos necesitan el Supabase de pruebas y su llave, así que en la nube fallan.

## Fallos que ya estaban en `main`

No los causa la nube. Medidos el 2026-12-23 sobre `0720b97`:

- 187 errores de tipos.
- 10 pruebas en `tests/api/multitenancy.test.ts` y `tests/api/integration/complete-flow.test.ts`.
- `00-auth-and-shell.cy.ts`, "existing-account error": busca el mensaje que daba Supabase al registrar un correo
  que ya existe.
