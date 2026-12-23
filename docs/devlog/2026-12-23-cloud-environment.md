# Laralis se puede desarrollar en la nube

**TASK**: TASK-20261223-cloud-environment
**Versión**: sin cambio, no toca código desplegado

## Contexto

Se quiere desarrollar Laralis en sesiones de Claude Code en la nube, sin depender de la computadora local.

## Problema y causa raíz

1. La app necesita un `.env.local` con llaves, y la nube no debe tenerlas.
2. El Convex de desarrollo compartido es una copia con pacientes reales.
3. El sembrado de datos ficticios solo escribía en Supabase, que ya no se usa.
4. El entorno de fábrica bloquea los servidores que `convex dev` usa para elegir versión y crear llaves. Con un
   entorno propio se podían permitir, pero había que crearlo a mano en cada cuenta.

## Qué cambió

- `.claude/settings.json` corre `scripts/cloud-setup.sh` al abrir una sesión en la nube. Instala las dependencias y
  firma los commits con la identidad de Ismael. En cualquier otra máquina no hace nada.
- `npm run dev:cloud` baja de GitHub el programa oficial de Convex, con versión y huella fijas, genera llaves de un
  solo uso, carga los datos y abre la app. Usa el modo de Convex para servidores propios, que no necesita más red.
- El comando descarta las variables de Convex que ya traiga la máquina. Antes ganaban sobre `.env.local`: con una
  llave real puesta, publicaba en esa base y le cambiaba las llaves antes de comprobar que fuera local.
- La pantalla de login se compila antes de avisar que la app está lista. En la primera carga, el navegador podía
  recibir un archivo a medias y la página quedaba muerta.
- `npm run test:dental` termina solo. Se quedaba vigilando cambios y un agente esperaba para siempre.
- `qa-stage-seed.mjs --local-convex` usa el mismo dataset de QA. Los permisos por rol y las categorías que antes
  creaban las migraciones se leen de esos mismos archivos SQL.
- Dos datos del sembrado estaban mal y la app los rechazaba: `working_days_config` no tenía la forma que espera
  el resumen de reportes, y las campañas no traían `is_archived`.
- `CLAUDE.md` describe el proyecto actual (`apps/dental` y Convex) y cómo trabajar en la nube.

### Segundo entorno, con datos y servicios reales

Ismael pidió que la nube también pueda ver datos reales, publicar en Convex, usar Lara, WhatsApp y correo, y correr
Cypress. Eso necesita llaves, así que va en un entorno aparte, "Laralis completo". El de fábrica sigue sin ninguna.

- Las llaves llegan como `LARALIS_REAL_<nombre>`. Con sus nombres normales, `CONVEX_DEPLOY_KEY` hace que cualquier
  comando de Convex apunte a producción, y una prueba podría usar Twilio o Resend sin querer.
- `npm run dev:cloud -- --real` trabaja sobre una copia. Exporta producción, quita contraseñas, sesiones, permisos de
  Google Calendar y teléfonos suscritos, e importa el resto al Convex de la sesión.
- `scripts/cloud/message-guard.mjs` se carga en Next.js antes que la app y revisa cada llamada a Resend, Twilio y
  360dialog. Así no se cambió código de producción. Convex manda los códigos de acceso desde su propio proceso, y esos
  pasan por el mismo candado con `RESEND_BASE_URL`.
- `npm run convex:prod` enseña qué cambiaría. Solo publica con `-- --deploy`.
- `scripts/cloud-keys.sh` junta las llaves en la computadora de Ismael y las deja en el portapapeles.

Dos errores que salieron al probarlo. Con el candado y el proxy puestos también en Convex, sus acciones de Node no
podían hablar con su propia base, así que solo los llevan Next.js y el reenvío de correos. Y si la descarga fallaba o se
cortaba, quedaba en disco la copia completa, con contraseñas. Ahora se borra al salir y al arrancar.

La revisión encontró que las credenciales de Twilio quedaban en la base local, donde otro Next.js sin candado las podía
usar. Se guardan en un archivo que solo lee el candado, y la base se queda con un marcador.

### Cypress contra el Convex local

- Las pruebas preparaban sus datos en el Supabase de pruebas. Si `.env.local` apunta a un Convex de la propia máquina,
  `cypress.config.ts` usa ahora `local-convex.mjs`, que imita la parte del cliente de Supabase que necesitan. Contra
  cualquier otra base se sigue negando.
- Convex Auth cambia la llave de sesión en cada carga y Cypress restauraba una ya gastada, así que la app volvía al
  login a media prueba. Fuera del sitio de pruebas, cada inicio de sesión es real.
- `npm run dev:cloud -- --cypress` abre la app sin llaves reales y con su propia base.

Pasan 20 de los 43 archivos. En una copia de `d819c3c` se comprobó que los 23 que fallan ya fallaban. Varios destapan partes de
la app que siguen escribiendo solo en Supabase. Quedaron en TASK-20261223-convex-only-gaps.

## Archivos tocados

`.claude/settings.json`, `scripts/cloud-setup.sh`, `apps/dental/scripts/cloud-dev.mjs`, `apps/dental/scripts/cloud/local-convex.mjs`,
`apps/dental/scripts/qa-stage-seed.mjs`, los dos `package.json`, `.gitignore`, `CLAUDE.md`, `docs/ENTORNO-NUBE.md`

Del segundo entorno: `scripts/cloud-keys.sh` y, en `apps/dental/scripts/cloud/`, `real-services.mjs`,
`message-guard.mjs`, `message-guard.test.mjs` y `deploy-production.mjs`

De Cypress: `cypress.config.ts`, `cypress/support/commands.ts` y `cypress/e2e/stage/04-multiclinic-isolation.cy.ts`

## Antes vs Después

- Antes: una máquina nueva necesitaba el `.env.local` copiado a mano y usaba una base con pacientes reales.
- Después: un comando, ninguna llave y una clínica ficticia.

## Cómo probar

`bash scripts/cloud-setup.sh` y `npm run dev:cloud` en un clon nuevo. Entrar como `qa-owner@laralis.test`.

`npm --workspace @laralis/dental run test -- --run scripts/cloud` prueba el candado. El resto se probó con otra base
local haciendo de producción y llaves falsas: la copia abre con sus 30 pacientes, crear uno no cambia la producción de
mentira, un correo a un paciente sale bloqueado, y el permitido, el código de acceso y Lara llegan hasta su proveedor.

## Riesgos y rollback

El sembrado local solo acepta direcciones de la propia máquina, y los dos comandos se detienen si encuentran un
`.env.local` real. Para revertir basta con quitar el commit.

## Siguientes pasos

Comprobado en sesiones reales de C1 y C3 con el entorno de fábrica: arranque en 35 segundos, login, alta de paciente,
las pantallas del menú y las mismas pruebas que en local.

Comprobado también en C1 y C3 con "Laralis completo": la copia de los datos reales abre en 30 a 47 segundos, Lara cuenta los
mismos pacientes que la app, tres pruebas de Cypress pasan igual que en local y `convex:prod` enseña los cambios sin publicar.
El candado bloqueó un número ajeno. El correo y el WhatsApp permitidos salieron hacia Resend y Twilio, que los rechazaron por
el estado de sus cuentas (TASK-20261223-sender-accounts).

Falta llevarlo a `main` para que las sesiones nuevas lo
tengan sin elegir rama.
