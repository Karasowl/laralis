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

## Archivos tocados

`.claude/settings.json`, `scripts/cloud-setup.sh`, `apps/dental/scripts/cloud-dev.mjs`, `apps/dental/scripts/cloud/local-convex.mjs`,
`apps/dental/scripts/qa-stage-seed.mjs`, los dos `package.json`, `.gitignore`, `CLAUDE.md`, `docs/ENTORNO-NUBE.md`

## Antes vs Después

- Antes: una máquina nueva necesitaba el `.env.local` copiado a mano y usaba una base con pacientes reales.
- Después: un comando, ninguna llave y una clínica ficticia.

## Cómo probar

`bash scripts/cloud-setup.sh` y `npm run dev:cloud` en un clon nuevo. Entrar como `qa-owner@laralis.test`.

## Riesgos y rollback

El sembrado local solo acepta direcciones de la propia máquina, y los dos comandos se detienen si encuentran un
`.env.local` real. Para revertir basta con quitar el commit.

## Siguientes pasos

Comprobado en sesiones reales de C1 y C3 con el entorno de fábrica: arranque en 35 segundos, login, alta de paciente,
las pantallas del menú y las mismas pruebas que en local. Falta llevarlo a `main` para que las sesiones nuevas lo
tengan sin elegir rama.
