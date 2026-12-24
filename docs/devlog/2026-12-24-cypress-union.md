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

| | `main` | Las ocho zonas juntas | Con estos arreglos |
| --- | --- | --- | --- |
| Archivos completos | 20 | 23 | 36 |
| Archivos con fallos | 23 | 20 | 7 |

Los 7 que siguen en rojo son 17, 19, 21, 35, 37, 39 y 40. Qué espera cada uno está en `tasks/2026-12-23-convex-only-gaps.md`.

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
- Nada cambia en `convex/`, así que no hay que publicar funciones.
- La imagen del panel enseña el ingreso con el pago parcial sumado. Si esa cuenta cambia, se vuelve a tomar.

## Falta

- Repetir los 43 una sola vez, con lo de las otras sesiones dentro (TASK-20261223-debug-general).
- Volver a tomar `patient-detail-history-desktop-light` al juntar. Enseña "Ingresos Totales" y ese letrero ya dice "Facturado"
  (`ead6e4e4`). La prueba acepta hasta un 2% de diferencia, así que no lo va a marcar.
- Los avisos y la pregunta del pago parcial (TASK-20261223-convex-only-gaps).
