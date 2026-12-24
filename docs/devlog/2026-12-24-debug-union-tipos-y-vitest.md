# Depuración general: tipos, textos, compilación y Vitest con todo junto

- Tarea: TASK-20261223-debug-general
- PR: ninguno. Los cambios están en `claude/ismael-cloud-rules-xoxrrn`, que sale de `debug/union-2026-12-23`
- Antes de esto: [unión de las ocho zonas](2026-12-24-debug-union.md)

## Contexto

Con las ocho zonas juntas faltaba pasar una vez los tipos, los textos, el lint, la compilación y todas las pruebas de Vitest.

## Problema

- La ventana de Novedades, que se abre con el número de versión del menú, mostraba 140 claves como `version.releases.v0_9_0.added` en vez de
  textos, en español y en inglés. Ya pasaba en `main`, con 138.
- Fallaban 10 pruebas de 3,273, las mismas que en `main`. Juntar las zonas no rompió ninguna.

## Causa raíz

- **Ventana.** Cada versión tiene solo algunas clases de cambios. Para las que faltan, `t.raw` devuelve la clave en vez de nada, y la ventana la
  pintaba como si fuera un cambio.
- **`multitenancy.test.ts` (8).** Era de Supabase. Fingía la respuesta de la base y luego revisaba esa misma respuesta. Cuando las rutas pasaron
  a Convex dejó de llegar a ellas.
- **`complete-flow.test.ts` (2 de 8).** Nunca llamaba a la app. Probaba funciones escritas dentro del propio archivo, que devolvían números
  fijos, y dos de sus pruebas no podían pasar.

La app estaba bien en los 10 casos. Sin clínica contesta 403 desde el 2025-10-01, y la prueba vieja seguía esperando 400.

## Qué cambió

- La ventana pregunta con `t.has` si la lista existe antes de pedirla.
- Las 16 pruebas de esos dos archivos conservan su nombre y lo que afirman, y ahora le preguntan a la app de verdad: rutas, sesión firmada,
  permisos, fórmulas y funciones de Convex. Solo la base está en memoria.
- `tests/helpers/in-memory-app.ts` arma esa app para cualquier prueba de rutas. Trae a dos personas con clínicas distintas y a una sin clínica,
  hace fallar cualquier llamada a la red o a Supabase, y se usa así:

```ts
import { ANA, CENTRO, app, call } from '@/tests/helpers/in-memory-app' // antes que las rutas
import { GET } from '@/app/api/patients/route'

app.reset({ patients: [{ id: 'p1', clinic_id: CENTRO, first_name: 'Juan' }] })
await app.signIn(ANA, CENTRO)
const { status, body } = await call(GET, '/api/patients')
```

No hay textos nuevos ni dependencias nuevas.

## Antes y después

| | Antes | Después |
| --- | --- | --- |
| Claves a la vista en Novedades | 140 | 0 |
| Pruebas de esos dos archivos que fallan | 10 de 16 | 0 de 16 |
| Errores de tipos | 97 | 91 |
| Errores de lint (`main` tiene 1,993) | 892 | 892 |

Para saber si las pruebas nuevas sirven, se rompió la app a propósito en 16 puntos, uno a la vez y sin tocar los archivos: listas de todas las
clínicas, sesión sin firma o vencida, clínica ajena en la dirección, servicio ajeno editable, receta sin costo y otros. Cada una de las 16
roturas pone alguna prueba en rojo.

## Cómo probarlo

```bash
cd apps/dental
npx vitest run --coverage.enabled=false components/ui/VersionBadge.test.tsx tests/api/multitenancy.test.ts tests/api/integration/complete-flow.test.ts
```

En la app: tocar el número de versión, abajo a la izquierda. Debajo de cada título hay un texto que se entiende, y ninguno empieza con `version.`.

## Riesgos y cómo volver atrás

El único cambio en la app son tres líneas de `components/ui/VersionBadge.tsx`. Revertir ese commit regresa la ventana a como estaba. Lo demás son
pruebas. No hay nada que desplegar en Convex, y la versión sigue en 0.9.0 porque todavía no se publica.

## Sigue

- Repetir las pruebas completas una sola vez, con las correcciones de las otras sesiones dentro (TASK-20261223-debug-general).
