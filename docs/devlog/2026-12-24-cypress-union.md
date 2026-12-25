# Pruebas de Cypress con las ocho zonas juntas

- Tareas: TASK-20261223-convex-only-gaps y TASK-20261223-debug-general
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-2l1132`, que sale de `debug/union-2026-12-23`
- Versión: sigue en 0.9.0, la de la unión, que todavía no se publica

## Contexto

Las ocho zonas de la depuración se probaron por separado y casi ninguna pudo correr Cypress. Aquí se corrieron los 43
archivos de `cypress/e2e/stage` con todo junto, contra la clínica ficticia y sin llaves reales.

## Problema

En la primera pasada salieron 23 archivos completos y 20 con fallos. Un fallo podía ser tres cosas distintas: la app mal,
la prueba vieja porque la app se corrigió a propósito, o la máquina lenta. Se leyeron los 20 antes de tocar nada.

## Causa de cada uno

**La app estaba mal**

| Prueba | Qué pasaba | Causa |
| --- | --- | --- |
| 42 | Sin internet, la entrada decía "Revisa el correo y la contraseña" y el paso del código decía que el código no era correcto | La zona de velocidad cambia el texto del error del navegador por uno en español. La de diseño base reconoce la falta de conexión por el texto original. Cada una funcionaba sola. La librería de la sesión también lo busca, así que dejó de reintentar |
| Ninguna, salió en la revisión | Al cerrar sesión sin internet, la pantalla se perdía sin aviso y la sesión seguía abierta | La zona de diseño base hizo que cerrar sesión se quede y avise si falla. La de velocidad llevaba a la entrada aunque hubiera fallado |
| 00 | Una acción de Lara pedida sin sesión contestaba 400 en vez de 401 | La ruta nueva revisaba lo que venía escrito antes de preguntar quién era |
| 24 | En los formularios de paciente y de servicio, las cajas de una misma fila no empezaban a la misma altura | El campo compartido ganó 4 px entre el nombre y la caja, y los campos hechos a mano se quedaron con la medida anterior |
| 32 | En la app local, la verificación en dos pasos contestaba que no estaba lista | `dev:cloud` no generaba la llave con la que se guarda cifrada |

**La prueba estaba vieja**

| Prueba | Qué cambió a propósito |
| --- | --- |
| 00 | El texto del registro cuando el correo ya tiene cuenta (`7bb39838`) |
| 05 | Las rutas de servicios, insumos, categorías y tiempo niegan el permiso en el idioma de la persona (`27b8cf13`, `eaa92c27`) |
| 16 | Con los cinco pasos listos, la guía ofrece ir al panel desde cualquiera (`c23272c5`) |
| 31 | "Dashboard" ahora es "Panel" y los reportes viven en sus pestañas. Además la prueba se daba por buena con el texto del menú |
| 42 | Los campos y los montos de Lara salen en el idioma de la persona, y cada guardado dice de qué clínica es |
| 07 y 24 | Las 17 imágenes de referencia |

**La máquina iba lenta:** 01, 06, 09, 14 y 23. Pasan sin cambiarles nada.

## Qué cambió

- `lib/api/browser.ts`: las peticiones de la sesión conservan el error original del navegador, y las demás siguen mostrando el
  texto en español. La sesión se da por cerrada solo cuando el servidor contestó que sí.
- `lib/ai/actions/api.ts`: primero se revisa quién pide y después qué pide.
- `PatientFormUnified.tsx` y `ServiceForm.tsx`: la misma distancia que el campo compartido.
- `scripts/cloud-dev.mjs`: genera `TOTP_ENCRYPTION_KEY` para la app local.
- Pruebas 00, 05, 16, 31 y 42: buscan lo que la app hace hoy. La 31 quedó más estricta, porque mira la página y no el menú.
- Prueba 24: la foto espera a que terminen los bloques grises, los giros de carga y las gráficas. Varias imágenes anteriores
  se habían tomado con la página a medio cargar.
- Las 17 imágenes se abrieron una por una al lado de la anterior antes de aceptarlas.

## Antes y después

| | `main` | Las ocho zonas juntas | Con estos arreglos | Corrida final |
| --- | --- | --- | --- | --- |
| Archivos completos | 20 | 23 | 36 | 38 |
| Archivos con fallos | 23 | 20 | 7 | 5 |

Los 5 que siguen en rojo son 17, 35, 37, 39 y 40, los de los avisos. Qué espera cada uno está en
`tasks/2026-12-23-convex-only-gaps.md`.

## Usos reales

Con la clínica ficticia, en Chrome, además de las pruebas:

1. Entrar sin internet: dice que no hay conexión, y entra al volver.
2. Cerrar sesión sin internet: se queda en su pantalla y lo avisa. Al volver la conexión se cierra de verdad y los pacientes
   ya no se abren.
3. Editar un paciente que ya existía, en tema oscuro: pegar un teléfono con espacios y paréntesis, deshacer, volver a pegar,
   guardar y abrirlo otra vez.
4. Los siete formularios de alta, midiendo la altura de las cajas de cada fila antes y después del arreglo.
5. Pedir acciones de Lara sin sesión, con la sesión de la dueña, con una clínica ajena y con un usuario de solo lectura.
6. Activar la verificación en dos pasos pegando el código con un espacio en medio, y desactivarla.
7. Cambiar de idioma en el teléfono y regresar.

## Cómo probar

```bash
npx cypress install
npm run dev:cloud -- --cypress --reseed
```

En otra terminal, desde `apps/dental`, el comando de `docs/ENTORNO-NUBE.md` con el archivo que se quiera. La prueba corta de
la entrada es `npx vitest run lib/api/browser.test.ts`.

## Riesgos y cómo volver atrás

- Cada arreglo va en su propio commit y se puede revertir solo. Los tres que tocan el acceso tuvieron una revisión aparte, sin
  cambios pedidos.
- Estos arreglos no cambian nada en `convex/`. El paquete completo sí, y Convex se publica antes que la app: los pasos están en
  "Cómo publicarlo" de [la unión](2026-12-24-debug-union.md).

## Corrida final

El 2026-12-24, sobre `c4126c0c`, con las decisiones de Ismael (cobros, reservas, costos, panel y cuenta) y la rapidez de
Pacientes ya dentro. Los 43 archivos se corrieron una vez, se leyeron todos los fallos juntos y se repitió solo lo que falló.

| Comprobación | Resultado |
| --- | --- |
| Cypress | 38 de 43 archivos pasan completos. Los otros 5 esperan los avisos. De 141 pruebas pasan 135, fallan 5 y 1 no aplica aquí |
| Vitest | 413 archivos y 4,335 pruebas, todas pasan |
| Compilar para producción | Termina bien, sin internet y sin llaves reales. Se repitió con los últimos cambios |
| Tipos | 91 errores, los que ya se conocían. Ninguno nuevo |
| Textos | 5,834 claves en cada idioma, no falta ninguna |
| Lint | 893, contra 892 de la primera unión y 1,993 de `main`. Los nuevos son `any` y nombres sin usar, casi todos en pruebas |

La prueba que no aplica es de la 35 y solo corre en una versión de producción.

### Pruebas puestas al día antes de correr

- **19 y 21:** un pago parcial cuenta como ingreso, así que el mes de la clínica ficticia son $77,750.00 en el panel y en los
  reportes. También se corrigieron `docs/qa/oracles.md` y `docs/qa/numeric-oracles.md`.
- **12:** toma el día de hoy de la clínica. De noche en México el día de UTC ya es mañana, y una primera visita no puede ser
  en el futuro.
- 22, 32 y 33 ya las habían cambiado las sesiones que cambiaron esas reglas, y pasan. Ninguna creía ya que una cita nace pagada.

### Qué falló en la primera vuelta

| Prueba | Qué era | Qué se hizo |
| --- | --- | --- |
| 21 y 22 | Prueba vieja. La orden que cambia de clínica desde el encabezado daba el clic antes de que el nombre fuera un botón | Espera al botón (`cypress/support/commands.ts`). Sus 30 segundos estaban puestos en un paso que Cypress no repite y tampoco se cumplían |
| 24 | Tres imágenes cambiaron de tamaño a propósito. En otra se acabó el tiempo mientras la app compilaba el panel | Se tomaron otra vez y se miraron |
| 02 | La máquina. Mercadotecnia tardó más de 10 segundos en compilarse | Pasa sin cambiarle nada |
| 06 y 07 | La máquina. El navegador de la prueba se congeló, con la app contestando en 80 ms | Pasan completas sin cambiarles nada |
| 17, 35, 37, 39 y 40 | Los avisos, en espera por orden de Ismael | Nada |

Por qué falla cada una de las que esperan:

- **17** (pasan 4 de 5): el recordatorio de cita se envía, pero en Convex queda como pendiente y se repetiría cada 15 minutos.
- **35** (pasan 5, falla 1 y 1 no aplica): un mensaje de WhatsApp entregado se queda en "enviado".
- **37** (pasan 6 de 7): un tratamiento nuevo no deja su aviso push.
- **39** (pasan 2 de 3): el aviso de que un correo rebotó contesta 403.
- **40** (pasa 1 de 2): la cola de reintentos no procesa ninguno de los dos que esperan.

### Errores de la app

Ninguno en dinero, permisos ni datos. Dos textos, ya corregidos:

- **Calendario:** con una sola solicitud decía "1 solicitud por confirmar" y abajo "Llegaron desde tu página de reservas".
  Ahora dice "Llegó" (`BookingRequests.tsx`).
- **Buscador de Pacientes y de Tratamientos:** en un teléfono de 360 px el texto salía cortado. Ahora la caja dice "Nombre,
  correo o teléfono" y "Paciente, servicio o notas". Quien usa lector de pantalla sigue oyendo la frase completa. Claves
  nuevas: `patients.searchHint` y `treatments.searchHint`.

### Imágenes de la prueba 24

Las 16 se abrieron al lado de la anterior. Cuatro siguen igual y 12 cambiaron a propósito. Ninguna tiene texto cortado, montado
ni vacío.

| Imagen | Qué cambió |
| --- | --- |
| `dashboard-overview-desktop-light` | El ingreso dice "por fecha del tratamiento" |
| `dashboard-marketing-desktop-dark` | Cada cantidad dice de qué pacientes sale, y la tendencia ya no se etiqueta si no hay período anterior |
| `reports-profitability-desktop-dark` | "Pocos datos" en vez de "Joya oculta" |
| `patient-detail-history-desktop-light` | "Facturado", con lo que queda en citas aparte |
| `patients-list-mobile-dark` | El texto del buscador |
| `treatment-form-desktop-dark` | "Anticipo" en vez de "Saldo Pendiente" |
| `treatments-calendar-desktop-light` | La barra de solicitudes por confirmar |
| `expenses-desktop-dark` | La explicación de la variación contra el plan |
| `fixed-costs-desktop-light` y `assets-depreciation-mobile-dark` | El botón "Gestionar Categorías" |
| `service-form-mobile-light` | El recargo propuesto es 40% y no 30% |
| `notifications-settings-mobile-light` | Solo el encabezado |

En las que enseñan el encabezado, el nombre de la clínica ya es un botón para cambiarla.

### Usos reales y capturas

Con la clínica ficticia, en Chrome, a 1280 y a 360 px:

1. **Cancelar algo cobrado.** Una limpieza de $1,500.00 pagada, que ya existía. Pregunta qué pasó con el dinero, se elige que queda
   a favor y dice cuánto quedó. [1280](images/2026-12-24/1-cancelar-algo-cobrado-1280.png) y [360](images/2026-12-24/1-cancelar-algo-cobrado-360.png).
2. **Saldo a favor en la ficha.** El mismo paciente enseña los $1,500.00, de qué tratamiento salieron y el botón Devolver. Lo
   facturado baja a $0.00. [1280](images/2026-12-24/2-saldo-a-favor-1280.png) y [360](images/2026-12-24/2-saldo-a-favor-360.png).
3. **Solicitudes en el calendario.** Tres personas piden cita desde la página pública y cada una sale en su día. La barra dice 4
   porque cuenta una de junio que nadie contestó. [1280](images/2026-12-24/3-solicitudes-calendario-1280.png) y [360](images/2026-12-24/3-solicitudes-calendario-360.png).
4. **Confirmar y Rechazar.** Al abrir una dice si la hora sigue libre. Al confirmar, la cita nace por cobrar con sus $1,500.00.
   Al rechazar, la hora vuelve a estar libre. [1280](images/2026-12-24/4-solicitud-confirmar-rechazar-1280.png) y [360](images/2026-12-24/4-solicitud-confirmar-rechazar-360.png).
5. **Costo fijo quincenal.** Se escriben $5,000.00 cada quincena, [1280](images/2026-12-24/5-costo-fijo-quincenal-1280.png) y [360](images/2026-12-24/5-costo-fijo-quincenal-360.png), y en la lista cuenta
   $10,000.00 al mes. [1280](images/2026-12-24/5-costo-fijo-quincenal-lista-1280.png) y [360](images/2026-12-24/5-costo-fijo-quincenal-lista-360.png).
6. **Cambio de clínica en el encabezado.** De QA Dental Centro a QA Dental Norte, que no tiene pacientes, y de regreso.
   [1280](images/2026-12-24/6-cambio-de-clinica-1280.png) y [360](images/2026-12-24/6-cambio-de-clinica-360.png).
7. **Lista de Pacientes.** [1280](images/2026-12-24/7-pacientes-1280.png) y [360](images/2026-12-24/7-pacientes-360.png).
8. **Buscador corregido.** En Pacientes y en Tratamientos, en español y en inglés: pegar un nombre, un correo y un teléfono,
   deshacer, volver a cargar la página y vaciarlo. Encuentra lo pegado, deshacer regresa a la búsqueda anterior, al recargar
   conserva la búsqueda y vacío enseña la lista completa.

En las capturas de 360 px se recortó la parte de abajo donde el botón redondo de Lara tapaba un renglón.

## Falta

- Los avisos: 17, 35, 37, 39 y 40 (TASK-20261223-convex-only-gaps).
- Publicar, primero Convex y después la app (TASK-20261223-debug-general).
