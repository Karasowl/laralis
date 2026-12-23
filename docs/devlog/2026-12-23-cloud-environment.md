# Laralis se puede desarrollar en la nube

**TASK**: TASK-20261223-cloud-environment
**Versión**: sin cambio, no toca código desplegado

## Contexto

Se quiere desarrollar Laralis en sesiones de Claude Code en la nube, sin depender de la computadora local.

## Problema y causa raíz

1. La app necesita un `.env.local` con llaves, y la nube no debe tenerlas.
2. El Convex de desarrollo compartido es una copia con pacientes reales.
3. El sembrado de datos ficticios solo escribía en Supabase, que ya no se usa.
4. La red de la nube bloquea los sitios de donde Convex y Cypress bajan sus programas.

## Qué cambió

- `scripts/cloud-setup.sh` instala todo en una máquina nueva.
- `npm run dev:cloud` levanta un Convex local, genera llaves de un solo uso, carga los datos y abre la app.
- `qa-stage-seed.mjs --local-convex` usa el mismo dataset de QA. Los permisos por rol y las categorías que antes
  creaban las migraciones se leen de esos mismos archivos SQL.
- Dos datos del sembrado estaban mal y la app los rechazaba: `working_days_config` no tenía la forma que espera
  el resumen de reportes, y las campañas no traían `is_archived`.
- `CLAUDE.md` describe el proyecto actual (`apps/dental` y Convex) y cómo trabajar en la nube.

## Archivos tocados

`scripts/cloud-setup.sh`, `apps/dental/scripts/cloud-dev.mjs`, `apps/dental/scripts/cloud/local-convex.mjs`,
`apps/dental/scripts/qa-stage-seed.mjs`, los dos `package.json`, `.gitignore`, `CLAUDE.md`, `docs/ENTORNO-NUBE.md`

## Antes vs Después

- Antes: una máquina nueva necesitaba el `.env.local` copiado a mano y usaba una base con pacientes reales.
- Después: dos comandos, ninguna llave y una clínica ficticia.

## Cómo probar

`bash scripts/cloud-setup.sh` y `npm run dev:cloud` en un clon nuevo. Entrar como `qa-owner@laralis.test`.

## Riesgos y rollback

El sembrado local solo acepta direcciones de la propia máquina, y los dos comandos se detienen si encuentran un
`.env.local` real. Para revertir basta con quitar el commit.

## Siguientes pasos

Confirmar en una sesión real de la nube la carpeta del repositorio y los tiempos.
