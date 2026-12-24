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

Llegaron siete de los nueve informes de la primera pasada. Lo de gastos, insumos, precios y roles ya está corregido. Lo de tamaños de pantalla, idioma con teclado y cadena de costos se está corrigiendo desde las 03:53 UTC del 24 de diciembre, en cuatro grupos de archivos:

- **Lista de servicios:** nombres larguísimos sin espacios, "1 servicios" y "1 minutos", el botón del precio anunciado como "Precio Sugerido", quitar descuentos cuenta servicios que no tenían, las categorías de Laralis salen en español con la aplicación en inglés, y el teclado pierde su lugar al renombrar una categoría o limpiar la búsqueda.
- **Ventanas de servicios:** si no se pudieron leer los insumos o las categorías se dice que no hay, avisar cuando el costo por minuto está en cero, la categoría larga cortada en el formulario, el teclado al agregar o quitar insumos de la receta.
- **Gastos e insumos:** la categoría que no se pudo leer sale vacía, "Alquiler" y "Renta" para lo mismo, avisos del navegador en inglés en lugar de los nuestros, textos en inglés con dos palabras para lo mismo, tabla a 1024 en inglés y etiqueta cortada.
- **Activos, costos fijos y tiempo:** tarjeta "Resumen por Categoría" vacía, categoría que no recibe el foco cuando falta, el texto promete actualizar los días solo, los números de Tiempo no se vuelven a leer al regresar a la pestaña, y decir que faltan costos fijos cuando el total es cero.

Falta también:

- `hooks/use-time-settings.ts` reconoce que falta permiso por el texto "Forbidden" de la respuesta. La rama de velocidad cambia ese texto en `hooks/use-api.ts`, así que con las ramas juntas la doctora leería que falló en lugar de que no tiene permiso. Hay que reconocer los dos.
- Las pruebas `ServicesTable`, `DiscountModals`, `ServiceEditorModal` y `use-time-settings` tienen que pasar también con las piezas nuevas de velocidad y base-visual.
- Lo que traigan los informes de fallas de red y de rapidez.

## Falta por comprobar

- [x] Los tres grupos de arreglos (insumos, gastos, activos con costos fijos y tiempo) terminaron.
- [x] Revisión de servicios y de insumos con categorías. Salieron tres errores, corregidos en `d79a134` y `766a47d`.
- [x] Revisión de gastos y de activos con costos fijos y tiempo. Salieron once puntos: ocho corregidos (`3a27dbb`, `9a5d5b0`, `5a5afa6`, `c974585`, `2587bcb`, `73f5d6e`), dos son de archivos de otra zona y uno queda como límite conocido.
- [x] La lista que publicó la zona de cálculo (`docs/devlog/2026-12-23-debug-calculo.md` de su rama). Los ocho puntos de esta zona se repitieron en la aplicación. Siete ya salían bien, la quincena es decisión de Ismael. Salió uno pequeño, corregido en `bed3c42`.
- [x] Un solo revisor miró las correcciones que volvieron a tocar datos: `d79a134`, `766a47d`, `3a27dbb`, `9a5d5b0`, `5a5afa6`, `c974585`, `2587bcb`, `73f5d6e` y `bed3c42`. Salieron siete puntos: tres corregidos (`fc09b01`, `9652e7e`, `120a4a0`), dos en archivos de otra zona, dos como límites conocidos o ya resueltos.
- [ ] Que el mismo tipo de revisión mire solo lo que cambió después: `7d9bca6`, `b7b222d`, `fc09b01`, `9652e7e`, `120a4a0`, `b91a4a3`, `67542de`, `a42c634`, `0b0024c`, `6acb6e9`, `fe0f36c6`, `e0f5d874`, `d8d16f17` y los que toquen datos de aquí en adelante.
- [ ] Repetir en la aplicación, con la versión de producción nueva, los arreglos de la primera pasada: dos aparatos con el mismo gasto, precio sugerido con descuento, Tiempo cuando no carga, subcategorías, colores, total de Costos fijos al volver, primer servicio sin costo por minuto, respuesta perdida en el asistente, compra con caja distinta, meses de un recurrente borrado, búsqueda en Gastos, fecha imposible guardada, textos larguísimos y el recuadro de "Acceso Denegado".
- [ ] Dos pasadas completas de búsqueda sobre la versión de producción (la primera empezó el 24 de diciembre a las 02:23 UTC), con nueve formas de mirar: cadena de costos, precios, insumos, gastos, roles, tamaños de pantalla, idioma y teclado, rapidez, y fallas de red.
- [x] Dos pestañas con clínicas distintas, sobre la versión de producción. Cada una pide y guarda solo en la suya.
- [x] Los cinco usos reales sobre la versión de producción, el 24 de diciembre a las 02:25 UTC. Falta repetirlos con el código final.
- [ ] Pruebas completas una sola vez al final: `npm run test:dental` (ya venían 10 rotas en `tests/api/multitenancy.test.ts` y `tests/api/integration/complete-flow.test.ts`), `npm run typecheck:dental` (ya venían 187 errores) y `npm run i18n:check:dental`.
- [ ] Que todos los archivos cambiados sean de la zona.

## Commits que tocan datos, acceso o permisos

- **Servicios:** `abb3de9`, `d05b58d`, `7070eac`, `f6c4a31`, `bf38f92`, `cd7b7aa`, `e42cb48`, `de8e53a`, `717ea9c`, `68aed7e`, `45044c4`, `0614aac`, `d679bfd`, `95ab462`, `0f69ce0`, `0f88db1`, `081628f`, `38597ba`, `2a673c2`, `768b81d`, `43e0b0e`, `dab2750`, `2e5bbd4`, `b1e3647`, `d79a134`, `b7b222d` (toca también el identificador de activos, costos fijos, insumos y gastos)
- **Insumos, categorías, activos, costos fijos y tiempo:** `a3268a1`, `5a575f1`, `cce975e`, `c1c5741`, `7ca137d`, `99266cd`, `3c1978b`, `1aad26f`, `11f02e6`, `71294f6`, `43a06a5`, `5439d85`, `a52d143`, `459ec34`, `7ab9aee`, `e438ca2`, `72c8d4d`, `50a8666`, `2699472`, `c9f22e4`, `532169f`, `cd60356`, `caa30cd`, `fd27214`, `d2d35bc`, `c7a4883`, `120c053`, `766a47d`, `2587bcb` (toca todas las rutas de la zona), `73f5d6e`, `7d9bca6` (toca también gastos y servicios), `fc09b01`
- **Gastos:** `0ab302e`, `9125a5a`, `3820cdb`, `87f7683`, `ef87b13`, `425d401`, `944cb40`, `03d362c`, `4e541dc`, `6009aa5`, `239ecca`, `da8b524`, `f469735`, `93d21df`, `be1512b`, `77376bc`, `06a8048`, `8548dc8`, `38384fd`, `907f976`, `61d963e`, `3a27dbb`, `9a5d5b0`, `5a5afa6`, `c974585`, `9652e7e`, `120a4a0`, `b91a4a3`, `67542de`, `a42c634`, `6acb6e9`, `0b0024c`, `fe0f36c6`, `e0f5d874`, `d8d16f17` (toca también las otras rutas de la zona)
- **Solo el texto con que se contesta que no hay sesión o permiso:** `08b49d2`, `eaa92c2`, `f855838`, `27b8cf1`, `a120204`

## Convex

Hay que desplegar `apps/dental/convex/recurringExpenses.ts` (commits 0ab302e, 93d21df y 67542de). La app nueva funciona con la versión publicada y al revés.

## Esquema

`categories.replaces_id` es un campo nuevo y opcional. Lo lleva la copia propia que una clínica hace al renombrar una categoría que viene con Laralis, y apunta a la original. No necesita migración ni despliegue. `supplies.last_stock_expense_id` también es nuevo y opcional: la última compra que se sumó a las existencias de ese insumo. `expenses.portions_per_presentation` y `expenses.unreturned_portions`, igual: cuántas porciones traía la caja al comprarla, y lo que una corrección no pudo restar. Falta anotar los cuatro en `docs/database`, que comparten las 8 ramas.

## Unir esta rama con las otras siete

Probado el 24 de diciembre a las 03:40 UTC con las ocho ramas. Con seis no hay choques de texto. Con base-visual (`uwxg9z`) solo en `messages/es.json` y `messages/en.json`, donde las dos cambiaron ocho textos en español y tres en inglés. Se quedan los de esta rama, porque describen lo que hacen hoy sus pantallas: `assets.addAssetDialogTitle`, `assets.formMonthsLabel`, `businessSetup.assets.priceHelp`, `services.cost_summary_note`, `services.filters.durationRange`, `services.time_settings_warning`, `time.min_hours_help`. En `common.retry` sirve cualquiera de los dos.
