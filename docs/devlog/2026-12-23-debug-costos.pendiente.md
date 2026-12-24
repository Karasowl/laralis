# Pendientes de la zona de costos

Para que otra sesión pueda seguir desde esta rama si la actual se corta. Se borra al entregar.
Los errores ya corregidos están en `2026-12-23-debug-costos.md`.

## El encargo en corto

- Depurar la zona de costos usando la aplicación, no solo leyendo código: activos, costos fijos, tiempo, insumos, servicios y gastos. Es una de 8 zonas a la vez, y otra sesión junta las 8 ramas.
- Se editan solo los archivos de la zona: `app/{assets,fixed-costs,time,supplies,services,tariffs,expenses}`, `components/{services,pricing,expenses}`, sus rutas en `app/api` más `categories`, `settings/time` y `cron/recurring-expenses`, `convex/recurringExpenses.ts`, `lib/types/expenses.ts`, `lib/requirements`, los textos de gastos y tarifas, y los hooks `use-fixed-costs`, `use-supplies`, `use-services`, `use-tariffs`, `use-time-settings`, `use-expenses` y `use-categories`. Aparte se puede agregar o corregir lo propio en `messages/{en,es}.json`, `lib/zod.ts`, `lib/schemas.ts`, `lib/validation*` y `lib/types.ts`.
- No se tocan `package.json`, `tasks/**`, `CLAUDE.md`, `.claude/**`, `VersionBadge.tsx`, `messages/version.*`, ni archivos de otra zona. Lo que esté mal ahí se anota.
- Ni pull request, ni merge, ni `main`, ni publicar. Sin dependencias ni funciones nuevas. Sin reescribir datos guardados. Convex solo se agrega, no se renombra ni se quita.
- Lo que tiene dos formas defendibles se anota como decisión para Ismael y no se cambia.
- Los commits que tocan datos, cobros, acceso o permisos van aparte y llevan una sola revisión.
- Termina cuando dos pasadas completas seguidas no encuentran errores nuevos.
- Entrega: rama subida con el árbol limpio, el devlog, y un mensaje final en español cuya última línea es `CHECKPOINT_READY <sha>`.

## Falta por arreglar

- [ ] Servicios: un guardado lento cierra el formulario siguiente y se pierde lo escrito. `app/services/components/ServiceEditorModal.tsx` y `RecipeModal.tsx`. Usar `useDialogSave` de `app/assets/use-dialog-save.ts`, como en Activos.
- [ ] Rutas de servicios, insumos, categorías y tarifas: con la sesión vencida contestan "Unauthorized" en inglés. Usar `clinicError` de `app/api/assets/clinic-error.ts`, como en Activos, Costos fijos y Tiempo.
- [ ] Insumos: un precio máximo de 19.99 deja fuera lo que cuesta $19.99. La causa está en `components/ui/smart-filters.tsx` (otra zona). En Servicios se evitó comparando en pesos y aquí se puede hacer igual.

## Falta por comprobar

- [ ] Terminan todavía dos grupos: gastos, y activos con costos fijos y tiempo. Ver sus últimos commits.
- [ ] La única revisión de los commits que tocan datos o acceso (lista abajo).
- [ ] Dos pasadas completas de búsqueda sobre la versión de producción, con nueve formas de mirar: cadena de costos, precios, insumos, gastos, roles, tamaños de pantalla, idioma y teclado, rapidez, y fallas de red.
- [ ] Dos pestañas con clínicas distintas en Servicios y Costos fijos, sobre la versión de producción. En desarrollo la recarga automática ensucia la prueba.
- [ ] Pruebas completas una sola vez al final: `npm run test:dental` (ya venían 10 rotas en `tests/api/multitenancy.test.ts` y `tests/api/integration/complete-flow.test.ts`), `npm run typecheck:dental` (ya venían 187 errores) y `npm run i18n:check:dental`.
- [ ] Que todos los archivos cambiados sean de la zona.

## Commits que tocan datos, acceso o permisos

- **Servicios:** `abb3de9`, `d05b58d`, `7070eac`, `f6c4a31`, `bf38f92`, `cd7b7aa`, `e42cb48`, `de8e53a`, `717ea9c`, `68aed7e`, `45044c4`, `0614aac`, `d679bfd`, `95ab462`, `0f69ce0`, `0f88db1`, `081628f`, `38597ba`, `2a673c2`, `768b81d`, `43e0b0e`, `dab2750`, `2e5bbd4`, `b1e3647`
- **Insumos, categorías, activos, costos fijos y tiempo:** `a3268a1`, `5a575f1`, `cce975e`, `c1c5741`, `7ca137d`, `99266cd`, `3c1978b`, `1aad26f`, `11f02e6`, `71294f6`, `43a06a5`, `5439d85`, `a52d143`, `459ec34`, `7ab9aee`, `e438ca2`, `72c8d4d`, `50a8666`, `2699472`, `c9f22e4`, `532169f`, `cd60356`, `caa30cd`, `fd27214`, `d2d35bc`, `c7a4883`
- **Gastos:** `0ab302e`, `9125a5a`, `3820cdb`, `87f7683`, `ef87b13`, `425d401`, `944cb40`, `03d362c`, `4e541dc`, `6009aa5`, `239ecca`, `da8b524`, `f469735`, `93d21df`, `be1512b`, `77376bc`, `06a8048`

## Convex

Hay que desplegar `apps/dental/convex/recurringExpenses.ts` (commits 0ab302e y 93d21df). La app nueva funciona con la versión publicada y al revés.

## Esquema

`categories.replaces_id` es un campo nuevo y opcional. Lo lleva la copia propia que una clínica hace al renombrar una categoría que viene con Laralis, y apunta a la original. No necesita migración ni despliegue. Falta anotarlo en `docs/database`, que comparten las 8 ramas.
