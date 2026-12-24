# Lo que falta en la zona de pacientes

Archivo de trabajo. Sirve para que otra sesión pueda continuar desde esta rama. Se borra al entregar.
Lo ya corregido está en `2026-12-23-debug-pacientes.md`, en esta misma carpeta.

## Cómo está

- Primera búsqueda completa: ocho recorridos por la app con la clínica inventada, 461 hallazgos confirmados y 5 descartados sobre
  el código original. Los de esta zona están corregidos, salvo los de "Límites" y "Decisiones".
- Los cinco usos reales obligatorios pasaron en la app compilada.
- Pruebas de la zona en verde. Tipos: 173 errores, ninguno en esta zona (`main` trae 187).

## Qué falta

- [ ] Segunda búsqueda por toda la zona con el código nuevo, y repetir hasta dos seguidas sin errores nuevos.
- [ ] Revisión única de otro agente, solo de los commits de la lista de abajo.
- [ ] Pruebas completas una sola vez: `npm run test:dental`, `npm run typecheck:dental`, `npm run i18n:check:dental`.
- [ ] Borrar este archivo, dejar el árbol limpio y mandar el informe final.

### Por comprobar en la app

- [ ] Modo oscuro en las cinco pantallas, y con procesador lento y 4G lenta.
- [ ] Ventana de solo lectura de una cita con la cuenta de asistente y la de consulta.
- [ ] Cambiar de clínica desde el encabezado con cada pantalla abierta.
- [ ] Cambiar la duración de una cita para que choque con la siguiente, al crear y al editar, también con Enter.
- [ ] Calendario abierto en dos pestañas: que se entere de una cita nueva al volver, y del cambio de medianoche.
- [ ] Recetas: la última del día va primero, el PDF con muchos medicamentos, y dos pestañas en clínicas distintas.
- [ ] Reserva pública: 48 horas de anticipación, notas obligatorias, sin servicios, clínica apagada, atrás del teléfono y todo con
  teclado.
- [ ] Prueba 33 de Cypress (recetas), si se instala Cypress.

## Límites que quedan

- Dos personas que cobran el mismo tratamiento, o dan de alta al mismo paciente, en la misma décima de segundo todavía se pueden
  pisar. Cerrarlo pide una función nueva en Convex y tocar `lib/convex/server.ts`, que es de otra zona.
- El número de receta no se repite porque `convex/migration.ts:111` lee la tabla entera y eso obliga a guardar una después de la
  otra. Quien quite esa lectura tiene que mover el número de receta a un solo paso de Convex en el mismo cambio.
- Google Calendar y los avisos de reservas no funcionan sobre Convex. Los avisos quedaron fuera por orden de Ismael.

## Commits que llevan revisión

Datos, cobros o permisos: `7d0de91`, `4de00c6`, `fa6cc9b`, `3d46413`, `a380ea8`, `2b7c544`, `d955d68`, `bfb8311`, `9c15dab`,
`5d1b8ee`, `7b60d20`, `024f3ba`, `f3b0fb6`, `ed1a47e`, `861ec8a`, `50c2ce4`, `0522318`, `4304761`, `2372624`, `4972f99`,
`267edca`, `999712d`, `3817a62` y `41ddbc7`. El `493e9e0` solo esconde botones.

## Hay que desplegar Convex

Es opcional. `convex/treatmentList.ts` cambió y funciona con la versión publicada y con la nueva.

## Decisiones para Ismael

1. **Solicitudes de la página pública.** No hay pantalla para atenderlas. La hora queda apartada, el calendario la enseña libre y
   el servidor la rechaza al agendar ahí. Además, quien puede confirmar no puede rechazar. Recomiendo enseñarlas en el
   calendario con Confirmar y Rechazar.
2. **Cita a futuro sin saldo marcado.** Hoy nace pagada completa. Ejemplo: se agenda para marzo una resina de $2,500, nadie marca
   saldo y queda como cobrada. La misma cita nace debiendo $2,500 si viene de una reserva. Recomiendo que las dos nazcan debiendo.
3. **Lo pagado cuando se cancela.** Un tratamiento de $1,000 ya cobrado se cancela sin preguntar nada y el dinero sale de los
   ingresos. Recomiendo preguntar si se devolvió.
4. **Reembolsar algo que nadie pagó.** Hoy se permite si está completado. Recomiendo pedir que haya algo cobrado.
5. **Subir el precio de algo pagado.** De $1,000 a $1,200, hoy lo pagado sube solo a $1,200. Recomiendo que quede debiendo $200.
6. **La deuda del paciente** incluye el saldo de citas que todavía no se hacen. Recomiendo separar "por hacer" de "vencido".
7. **La asistente** no puede cambiar el estado ni cobrar, pero puede crear un tratamiento ya pagado. Recomiendo decidir si cobra.
8. **Dos pacientes con el mismo nombre.** Hoy se prohíbe. Recomiendo avisar y dejar guardar.
9. **Completado con fecha futura.** Hoy se acepta. Recomiendo avisar.
10. **Consulta de $0.** Se puede completar. Recomiendo dejarlo.
11. **Margen entre citas y cada cuánto se ofrece una hora** en la reserva pública.
12. **Pedir al menos un contacto al reservar.** Hoy se puede no dejar ninguno. Recomiendo pedir teléfono o correo.
13. **Mensaje de confirmación** que la dueña escribe en Ajustes: ahora sí se enseña. Conviene revisar lo que tenga escrito.
14. **Receta vencida.** Sigue como Activa. Recomiendo que se lea como Expirada, sin tocar lo guardado. El estado Dispensada no lo
    pone nadie.
15. **Notas adicionales de la receta.** Ahora se imprimen también al volver a descargar recetas viejas.
16. **Firma de la receta** solo en la última hoja. Con 14 medicamentos son 3 hojas en lugar de 4.
17. **Corregir el paciente de una receta.** Se permite y suelta el tratamiento que tenía ligado.
18. **Cancelar una receta** pide el permiso de borrar.
19. **Enter en un campo** guarda la receta.
20. **Media hora ocupada del calendario.** Tocarla abre el alta. Recomiendo dejarlo.
21. **Pago parcial en los ingresos del mes.** Ya estaba abierta en `tasks/`.

## Ideas

Ordenar la lista de pacientes, filtrar por reembolsados, volver solo al calendario después de agendar desde ahí, catálogo de
medicamentos en la receta, notas para farmacia, filtros de recetas más compactos en el teléfono, repartir el abono entre varios
tratamientos iguales.

## Errores en archivos de otra zona

Hay además hallazgos de seguridad en archivos de otra zona. No se escriben aquí porque el repositorio es público. Van en el
informe final de esta sesión.

- `components/ui/form-field.tsx:128-138`: los campos numéricos registrados entregan el valor y no el evento. El número viejo se
  guarda al pulsar Enter. Afecta a `ServiceForm`, `SingleDiscountModal`, `BulkDiscountModal`, `DiscountModal` y
  `GlobalDiscountModal`. En `147-148` conviene poner por defecto fechas de 1900 a 2100, y falta `aria-invalid`.
- `components/services/ServiceQuickWizard.tsx:49` y `113`: enseña $0.00 si no se tocan los 30 minutos, y guarda el servicio con
  precio 0. En `289-292` enseña el error crudo del servidor.
- `lib/requirements/validators.ts:7`, `53` y `63`: cuenta un 403 como requisito faltante.
- `components/layouts/MobileHeader.tsx:27-33`: el menú queda fuera de la pantalla por debajo de 414. Arreglo probado:
  `min-w-0 flex-1 overflow-hidden` en el bloque del logo y `shrink-0` en los botones.
- `components/layouts/AppLayout.tsx:91-93`: devuelve vacío al empezar, 3.7 segundos en blanco con red lenta. En `96` y `196`,
  `overflow-x-hidden` impide fijar encabezados.
- `components/ui/form-modal.tsx`: `72-73` no detiene el envío y guarda el formulario de atrás, `104` deja Guardar fuera de la
  pantalla en alturas chicas. `components/ui/select-with-create.tsx:115` no encuentra sin acento y trae `console.log`.
- `components/ui/mobile-modal.tsx:87-94`: el foco se queda detrás de la ventana. `106` y `108`: X chica y en inglés. El botón
  Atrás del teléfono saca de la pantalla y borra lo escrito.
- `components/ui/smart-filters.tsx:64-83` y `106-108`: cuenta un filtro apagado como activo. `81`, `190-203`, `219`, `292`, `527`:
  controles de menos de 44 píxeles y fechas.
- `components/ui/DataTable.tsx:162-168`, `178-196`, `334-346`, `422`, `431-443`: flechas que no ordenan bien, sin `aria-sort`, y
  botones de página chicos y en inglés para el lector de pantalla.
- `components/ui/summary-cards.tsx:119-125`: corta importes grandes con cinco tarjetas en fila.
- `components/ui/ConfirmDialog.tsx:56-57` y `121`, `components/ui/sheet.tsx:69-71`, `components/ui/dialog.tsx:70-72`: textos fijos en
  español o inglés.
- `components/ui/error-state.tsx`: usa `common.retry`, que no existe.
- `hooks/use-swr-crud.ts:142-151`, `187-227`, `307`: avisos en inglés, doble aviso, y `loading` que borra la lista al filtrar.
- `hooks/use-permissions.ts:35` y `hooks/use-current-clinic.ts:17-20`: cada pieza repite la petición. El inicio pide `/api/clinics`
  unas diez veces.
- `hooks/use-toast.ts:139`: `toast()` no enseña nada en las pantallas con sonner.
- `hooks/use-dashboard.ts:290`: baja todos los tratamientos.
- `app/styles/base.css:24`, `81`, `94-96` y `174`, `app/globals.css:7`, `32-34` y `74-76`: rojo con contraste de 3.7, bordes casi
  blancos en oscuro, botones de color que se ponen grises al pasar el ratón, icono de fecha invisible en oscuro.
- `messages/es-overrides.json` y `messages/en-overrides.json`: pisan textos ya corregidos. En inglés sale "Completado", y en
  español salen "View", "Duracion", "NoPhone" y "DefaultUser".
- `app/settings/booking/BookingSettingsClient.tsx:131` y `193`: "Usar todos los servicios" deja la página pública sin ninguno.
  `135-138` y `247-253`: gira para siempre si no carga.
- `app/api/settings/booking/route.ts:98-106`: la dirección pública pierde las letras con acento.
- `app/api/expenses/[id]/route.ts:27-55` y `246-248`: editar un gasto que se repite vuelve a crear los meses pasados.
- `app/api/expenses/route.ts:40-66`: un gasto mensual del día 29 al 31 se salta meses cortos. `182-194` y `513-525`: un activo creado
  desde un gasto queda sin precio y la suma de Activos da NaN.
- `app/api/expenses/[id]/route.ts:222-231` y `ExpenseForm.tsx:299` y `312`: quitar insumo, costo fijo o campaña no se guarda.
- `app/api/team/custom-roles/route.ts:95-136`: crear un rol propio siempre da error.
- `lib/snapshots/storage.ts:482-503`: la copia de seguridad dice que se creó aunque falle.
- `app/api/reset/route.ts`: Reiniciar no funciona.
- `app/api/services/route.ts:140`: tope de 5000 en los insumos de servicios, y el costo por minuto no se redondea igual que en
  tratamientos.
- `convex/migration.ts:87-113` y `288-300`: buscar por número lee la tabla entera, y los medicamentos recetados se cortan en los
  10,000 más viejos.
- `lib/convex/server.ts:253-272` y `lib/clinic.ts:188`, `291-303`: una sesión vencida contesta 500 en lugar de 401.
- `lib/format.ts:77-91`: una fecha mal guardada tumba la pantalla.
- `components/BusinessSwitcher.tsx:64`: al cambiar de clínica no avisa al contexto. Falta confirmarlo.
- `app/api/settings/preferences/route.ts:92-99`: entrar a Preferencias quita el modo oscuro.
- `i18n/request.ts:20`: sin idioma elegido la app sale en inglés.
- `app/layout.tsx:15` y `35`: sin título, y el chat de ayuda se monta también en la reserva pública, que además pide datos de sesión
  y recibe 401.
- `cypress/visual-baselines/public-booking-mobile-light.png` y `treatments-calendar-desktop-light`: hay que volver a tomarlas.
