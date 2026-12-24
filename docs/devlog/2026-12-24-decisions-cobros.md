# Cobros: citas que nacen debiendo, cancelaciones que preguntan y saldo a favor

- Tarea: TASK-20261224-debug-decisions, la parte de cobros
- PR: ninguno. Los cambios están en la rama `claude/ismael-cloud-rules-iau0do`, que sale de `debug/union-2026-12-23`
- Versión: va en la 0.9.0. La sube quien junta las partes

## Contexto

La depuración general dejó casos con dos respuestas razonables, y Ismael ya los contestó. Aquí se construyó la parte de cobros: 16 decisiones
sobre tratamientos, pacientes y recetas. El caso de cada una, con su ejemplo, está en "Decisiones para Ismael" de
[2026-12-23-debug-pacientes.md](2026-12-23-debug-pacientes.md). El número de cada título es el del encargo, y entre paréntesis va el de esa bitácora.

## Problema y causa

El dinero de un tratamiento eran dos números sueltos, lo pagado y lo que se debe, y cada pantalla los movía a su manera. De ahí salían los cuatro
casos de dinero: una cita nacía pagada, cancelar borraba lo cobrado, subir un precio subía también lo pagado y el dinero que sobraba no tenía dónde
quedar. Faltaba una sola regla que dijera qué le pasa a cada peso, y un lugar para el dinero que es del paciente y todavía no paga nada.

Ahora la regla es una función, `planMoneyChange` en `lib/calc/treatment-money.ts`. Recibe cómo estaba el tratamiento y qué se le cambia, y contesta
cómo queda y qué se mueve en el saldo del paciente. Si hay dinero cobrado que se queda sin lugar, no adivina: pide la respuesta.

## Qué cambió

### 1. Una cita futura nace debiendo
- **Se veía:** una resina de $2,500 para la próxima semana se guardaba como cobrada.
- **Cambio:** todo lo que nace Pendiente o Agendado debe su precio menos el anticipo, si se escribe uno. Al marcarla Completada, desde el menú o el
  formulario, la app dice cuánto falta y ofrece "Completar y cobrar" o dejarlo por cobrar. La que se completa sola por la noche se queda por cobrar.
- **Desde otras entradas:** el servidor aplica la misma regla. Quien solo repite el precio completo como pagado en una cita no está mandando un
  anticipo, así que también nace debiendo todo.

### 2. Cancelar algo cobrado pregunta qué pasó con el dinero
- **Se veía:** se cancelaba una limpieza de $1,000 pagada y el dinero desaparecía sin preguntar.
- **Cambio:** el menú de estado y el formulario preguntan si se devolvió o si queda a favor. La ficha del paciente no tiene con qué cancelar, y el
  calendario abre el mismo formulario. "Se devolvió" en algo completado es el reembolso que ya existía. En una cita con anticipo queda Cancelada,
  con su motivo guardado en los movimientos del paciente.
- **En el servidor:** sin respuesta contesta 409 con el código `money_answer_required` y cuánto dinero es (`paid_cents`). Se manda otra vez con
  `money_answer: "credit"`, o con `money_answer: "returned"` y `refund_reason`.

### 3. Saldo a favor del paciente
- Se ve en la ficha con todos sus movimientos, y en la ventana de cobrar, donde se usa completo o en parte. Desde la ficha se devuelve.
- Se guarda como movimientos con signo en la tabla nueva `patient_credits`. El saldo no se escribe en ningún lado: es lo que suman.
- El movimiento y el tratamiento se guardan juntos en Convex o no se guarda ninguno. Ahí mismo se revisa que alcance, así que dos personas que lo
  usan a la vez no gastan más de lo que hay.
- Cada envío lleva un número que no cambia al repetirse. Un doble toque o una respuesta perdida no lo mueve dos veces.
- Mientras no se usa no es ingreso. Al usarse cuenta como cobrado en ese tratamiento, con la fecha del tratamiento.
- Al reactivar el tratamiento cancelado, el saldo vuelve a él solo si alcanza. Si ya se usó, la app lo dice y ofrece reactivarlo debiendo todo.
- Un paciente con saldo a favor no se puede borrar hasta devolvérselo. Un tratamiento pagado con saldo tampoco.

### 4. Subir el precio de algo pagado deja la diferencia por cobrar
- **Se veía:** de $1,000 a $1,200, lo pagado subía solo a $1,200.
- **Cambio:** lo pagado se queda en $1,000 y aparecen $200 por cobrar. Si el precio baja de lo pagado, se hace la pregunta de la cancelación por
  esa diferencia.

### 5. Quien no cobra deja todo por cobrar (7 y 26)
- Lo que crea alguien sin permiso de cobrar nace debiendo todo, también si lo crea Completado. El formulario lo dice en vez de pedir un anticipo.
- Cambiar lo pagado pide el mismo permiso hacia arriba y hacia abajo. Quien no cobra sí puede subir un precio o poner una nota.

### 6. Reembolsar pide que haya algo cobrado (4)
- El menú ya no lo ofrece en algo que nadie pagó, y el servidor contesta `nothing_to_refund`. Antes los reportes contaban sus materiales como pérdida.

### 7. La deuda cuenta solo lo ya hecho (6)
- Un paciente con $300 de una limpieza y una cita de $2,000 "debía" $2,300. Ahora debe $300 y aparte se ve "$2,000.00 en citas". El filtro "Con deuda
  pendiente" y las Cuentas por Cobrar usan lo ya hecho.

### 8 y 9. Avisar de lo Completado con fecha futura, y permitirlo en $0 (9, 22 y costos 24)
- Antes de guardar algo Completado con un día que no ha llegado, la app pregunta. Lo que ya estaba guardado así no vuelve a preguntar.
- Un servicio de $0 en el catálogo se completa como cualquier otro. Si el catálogo tiene precio, o no tiene ninguno, la app pregunta si es cortesía.
  El servidor pide lo mismo con el código `price_required` y acepta `is_courtesy: true`, que no se guarda.

### 10 y 11. Citas empieza por la más cercana, y lo recién creado siempre se ve (32 y 28)
- La pestaña Citas va de la más cercana a la más lejana. Las demás siguen empezando por lo más nuevo. Pide desplegar Convex.
- Al crear un tratamiento, un paciente o una receta que con la búsqueda, el filtro o la página de ese momento no se vería, se quitan. Si se ve, se quedan.

### 12 y 13. Nombre repetido, y fechas que todavía no llegan (8, 30, 27 y 33)
- Con un nombre que ya existe, sin contar acentos ni mayúsculas, la app avisa, enseña el teléfono del otro y deja guardar. El servidor contesta el mismo
  409 de antes, ahora con `same_name`, y acepta `allow_same_name: true`.
- La primera visita y la receta no aceptan una fecha futura. Una receta de hace más de un año avisa debajo de la fecha y se puede guardar.

### 14 y 15. Recetas vencidas, y recetas de un tratamiento que cambia de paciente (14 y 29)
- Una receta activa que ya pasó su vigencia se enseña como Expirada, y el filtro la encuentra así. Lo guardado no cambia. Dispensada ya no está en el
  filtro.
- Al cambiar el paciente de un tratamiento con receta, la receta se queda con quien la recibió, sin tratamiento, y la app lo dice.

### 16. Tarjetas de Tratamientos sin ingresos para quien no ve reportes (31)
- Solo se enseña Cuentas por Cobrar. El servidor tampoco manda los otros totales.

## Antes y después

| Caso | Antes | Ahora |
| --- | --- | --- |
| Agendar $2,500 | Pagado $2,500 | Debe $2,500 |
| Agendar $2,500 con $500 de anticipo | Marcar a mano $2,000 de saldo | Se escribe el anticipo. Pagado $500, debe $2,000 |
| Cancelar $1,000 cobrados | El dinero desaparece | Se devolvió, o queda a favor |
| De $1,000 pagados a $1,200 | Pagado $1,200 | Pagado $1,000, debe $200 |
| De $1,000 pagados a $700 | Pagado $700 | Pagado $700 y $300 devueltos o a favor |
| Crea quien no cobra | Nace pagado | Nace debiendo todo |

## Convex

**Se despliega antes que la app**, porque la app usa una función nueva. Cambian `convex/treatmentMoney.ts` (nuevo), `convex/mirroredTables.ts` y
`convex/treatmentList.ts`. `npm run convex:prod` enseña los cambios. La versión publicada de la app sigue funcionando con ellos. Lo único que se le
nota es que Citas empieza por la más cercana y que Cuentas por Cobrar ya no suma las citas.

También se probó la app nueva con el Convex de antes: agendar, cobrar, subir un precio, reembolsar y borrar un paciente funcionan. Lo que no se puede
hasta desplegarlo es mover el saldo a favor: dejar a favor lo cobrado al cancelar, usarlo o devolverlo. La app dice que no se guardó y no cambia nada.

**Tabla nueva `patient_credits`**, una fila por movimiento. No se cambia ninguna fila después de guardarla.

| Campo | Tipo | Qué es |
| --- | --- | --- |
| `id` | texto | Sale del número del envío, así que repetirlo da el mismo |
| `clinic_id` | texto | Clínica |
| `patient_id` | texto | Paciente |
| `treatment_id` | texto o null | Tratamiento que lo movió. Vacío si se devuelve desde la ficha |
| `amount_cents` | entero con signo | Positivo entra, negativo sale |
| `kind` | texto | `cancelled`, `reactivated`, `price_lowered`, `used`, `unused` o `returned` |
| `note` | texto o null | Motivo de la devolución |
| `created_by` | texto | Quién lo hizo |
| `created_at` | fecha | Cuándo |

La escriben `app/api/treatments/[id]/update-treatment.ts`, `app/api/treatments/[id]/payment/route.ts` y `app/api/patients/[id]/credit/route.ts`, siempre con
`treatmentMoney:apply`. Está en `convex/mirroredTables.ts`, y de esa lista salen el respaldo, la restauración, el vaciado, la importación y el
borrado de la clínica. También entra en la exportación para IA.

**Campos nuevos en `treatments`**, enteros en centavos o null. Los escriben las dos rutas de tratamientos de arriba.

| Campo | Qué es |
| --- | --- |
| `credit_used_cents` | La parte de lo pagado que salió del saldo a favor |
| `credit_left_cents` | Lo que dejó a favor al cancelarse. Con eso se sabe cuánto regresa si se reactiva |

**Campo que ya no se usa:** `treatments.paid_before_lower_price_cents`, que agregó la depuración y todavía no se publica. Guardaba lo que un precio más
bajo se llevaba. Ahora nada se lo lleva, así que nadie lo escribe ni lo lee. Falta quitarlo de `docs/database/schemas/SCHEMA-v8-2026-12-24.md`.

## Lo que otras pantallas y Lara pueden recibir

| Código | Cuándo | Con qué se contesta |
| --- | --- | --- |
| 409 `money_answer_required` | Se cancela algo cobrado, o el precio baja de lo pagado | `money_answer` y, si se devolvió, `refund_reason` |
| 409 `changed_state` | Se canceló o se reactivó después de verlo, o se contesta por un dinero que ya no está | Volver a leer el tratamiento |
| 409 `credit_used` | Se reactiva y el saldo ya se usó | `without_credit: true` |
| 409 `not_enough_credit` | Se quiere usar más saldo del que hay | Un `credit_cents` menor |
| 409 `credit_keeps_patient` | Se cambia el paciente de algo que movió saldo | No se puede |
| 412 `price_required` | Se completa en $0 algo que en el catálogo cuesta | Un precio, o `is_courtesy: true` |
| 403 `charge_permission_required` | Alguien sin permiso cambia lo pagado | Lo hace quien puede cobrar |
| 409 `DUPLICATE_PATIENT_NAME` | El nombre ya existe | `allow_same_name: true` |

Dos cosas para quien llame a la ruta de tratamientos:

- `money_answer` se manda solo después de recibir `money_answer_required`. Si ya no hay dinero por el que contestar, se rechaza.
- `expected_money` es una lista con lo que la persona tiene en pantalla: `price_cents`, `balance_cents`, `status` y `credit_left_cents`. Los dos últimos
  son nuevos y se pueden dejar fuera, así que una pantalla abierta desde antes sigue funcionando.

## Datos que ya estaban guardados

No se reescribe nada. Las reglas nuevas valen para lo que se cree o cambie desde ahora. Lo que se puede ver raro:

- Las citas futuras que ya estaban guardadas como pagadas se quedan así. El formulario enseña su precio como anticipo, y al cancelarlas pregunta por un
  dinero que quizá nadie cobró. Si no se cobró, se corrige el anticipo antes de cancelar.
- Lo cancelado antes de esta versión conserva lo que tenía pagado y no deja saldo a favor. Si se reactiva, vuelve como estaba.
- Un paciente o una receta con fecha futura se sigue abriendo y corrigiendo sin tener que cambiar esa fecha.
- Una receta guardada como Dispensada se lee bien, pero ya no se puede buscar por ese estado.
- Al restaurar un respaldo de antes de esta versión, el saldo a favor de hoy se quita junto con los tratamientos de hoy. Si se quedara, el mismo dinero
  contaría dos veces: en el tratamiento que vuelve a estar pagado y en el saldo.

## Usos reales que se probaron

Con la app compilada, la clínica inventada recién cargada y el Convex local. En los de dinero se compararon la lista, la ficha, el panel y lo guardado.

1. **Lo que ya existía.** 44 tratamientos abiertos y guardados sin tocar nada: los 32 de la clínica y 12 con formas viejas (sin saldo escrito, cita ya
   pagada, cancelado con su dinero, en progreso, reembolsado, no vino, gratis, sin hora, precio con medio centavo). Ninguno cambió. Al agregarles una
   nota solo cambió la nota.
2. **Anticipo en el teléfono.** Resina de $2,500 con anticipo de $500 a 360 px. La lista y la ficha dicen que quedan $2,000, y el panel no se mueve
   mientras es cita. "Completar y cobrar" en un toque: pagado $2,500, debe $0 y el panel sube $2,500.
3. **Saldo a favor.** Limpieza de $1,000 cobrada, el panel sube $1,000. Cancelada a favor, vuelve a $0. Se usan $600 en uno de $900 y se cobran $300, el
   panel sube $900. Se devuelven $400, el panel se queda en $900 y el saldo en $0.
4. **Deshacer.** Reactivar con el saldo sin usar lo devuelve solo. Con $600 usados la app lo explica y ofrece reactivar debiendo todo. De $1,000 a $1,200
   quedan $200 por cobrar, y a $700 pregunta por los $300 que sobran. Escape conserva lo escrito.
5. **La asistente.** Crea uno pendiente y uno completado, y los dos nacen debiendo todo. No ve cobrar ni el menú de estado. Llamando directo a la ruta,
   cobrar, usar saldo, cambiar lo pagado, cancelar, reembolsar y devolver contestan que no tiene permiso.
6. **Doble toque y red cortada** al cancelar, al usar el saldo y al devolverlo: antes de llegar y con la respuesta perdida. Siempre quedó un solo movimiento
   y el dinero exacto. La app avisa que se cortó y que volver a intentarlo no lo repite.
7. **Las otras entradas.** Cancelar desde el formulario y desde el calendario, y la tarea de la noche, que deja completado y por cobrar lo que se debía.
   La resina de $2,500 con anticipo se completó y se cobró también desde el formulario, y cuadra igual.
8. **Pegar de otra app.** "$2,500.00", "1,200.50" y "MXN 500" pegados en el precio, el anticipo, el saldo, el pago y la devolución quedan como número.
9. **Respaldo.** Uno hecho con $1,000 a favor, restaurado después de usarlos y devolverlos, regresa los $1,000 y sus movimientos. Deshacer esa
   restauración deja todo como estaba. Un respaldo de antes de esta versión regresa la limpieza pagada, sin saldo a favor.
10. **Exportar, vaciar y borrar.** El archivo del espacio de trabajo lleva el saldo, y al importarlo queda con la copia del paciente y de sus
    tratamientos. Vaciar una clínica y borrar otra no dejan ningún movimiento.
11. **Se pierde la respuesta y se contesta otra cosa.** "Queda a favor" y después "se devolvió", al cancelar y al bajar el precio: queda un solo movimiento y
    la app avisa. Usar $200 de saldo y volver a cobrar: el saldo se usa una vez y la ventana pasa a pedir los $800 que faltan.
12. **Dos personas a la vez.** Una cancela o reactiva el tratamiento que la otra tiene abierto. A la segunda se le dice, y no se mueve nada.
13. **Cada ventana nueva desde cada entrada.** 14 combinaciones en teléfono, tableta y laptop, comprobando que la ventana queda encima de lo demás.

Se vieron en 360, 820 y 1280 px, en claro y en oscuro, en español y en inglés, cerrando las ventanas con Escape y con Atrás. Las ventanas nuevas se usan
completas con el teclado y todo lo que se toca mide 44 px o más.

## Lo que encontró la revisión, y cómo quedó

Otro agente revisó solo lo que toca datos guardados, cobros y permisos. Probó miles de secuencias al azar con el código real. No encontró datos perdidos ni
huecos de permisos o entre clínicas, y con una persona y sin fallas de red el dinero siempre cuadró. Pidió dos cambios, los dos por cobrar mal:

1. **La respuesta se pierde y el segundo intento dice otra cosa.** Un envío repetido igual ya se reconocía. Uno distinto no: el saldo se podía usar dos
   veces, y una devolución se podía anotar sobre un dinero que ya estaba a favor.
2. **Otra persona lo cancela o lo reactiva mientras está en pantalla.** Uno cancelado debe lo mismo que uno que nadie ha pagado, así que comparar el precio y
   el saldo no alcanzaba para notar la diferencia.

La causa es la misma. El servidor comparaba el dinero de la pantalla con el guardado, pero no el estado ni lo que el tratamiento había dejado a favor. Ahora
la pantalla manda las cuatro cosas siempre que mueve dinero, y si algo es distinto no se guarda y la app lo dice. `money-windows.test.tsx` repite los diez
casos con las ventanas y el servidor juntos. Los diez fallaban antes.

El mismo agente miró después solo la corrección y no pidió nada más. Repitió 30,000 secuencias al azar con el código tal cual, con una y dos personas, perdiendo
respuestas y sin permiso de cobrar: ninguna movió mal el dinero, ni dejó a nadie sin poder guardar.

## Una ventana que quedaba tapada

"Completar y cobrar" se abría bien desde la lista. Desde el formulario se abría detrás de él, y la app parecía congelada. Las ventanas de `dialog.tsx` van en
la altura 70 y los formularios en la 80. Las pruebas pasaban porque ahí no se pinta nada, y el robot también, porque la ventana de atrás deja de recibir toques
y el clic llegaba a la que no se veía. **Lo que se ve se comprueba mirando una captura.** Ahora esa ventana sube cuando se abre sobre el formulario
(`isOverForm`), con su prueba en `ChangeWindows.test.tsx`.

## Archivos principales

- Reglas del dinero: `lib/calc/treatment-money.ts` y `lib/calc/treatment-payment.ts`
- Servidor: `app/api/treatments/[id]/update-treatment.ts`, `app/api/treatments/[id]/payment/route.ts`, `app/api/treatments/[id]/refund/route.ts`,
  `app/api/treatments/route.ts`, `app/api/patients/[id]/credit/route.ts` y `app/api/patients/route.ts`
- Saldo a favor: `lib/patients/patient-credit.ts`, `lib/patients/use-patient-credit.ts` y `convex/treatmentMoney.ts`
- Ventanas de tratamientos, en `app/treatments/components`: `ChangeWindows.tsx`, `MoneyDialog.tsx`, `PaymentDialog.tsx`, `CreditFields.tsx`,
  `MoneySection.tsx` y `DepositField.tsx`. Qué se pregunta y cuándo está en `app/treatments/change-questions.ts`
- Pacientes, en `app/patients/components`: `PatientCredit.tsx`, `GiveBackDialog.tsx`, `OwedBadges.tsx` y `SameNameDialog.tsx`
- Recetas: `app/prescriptions/prescription-list.ts` y `app/api/prescriptions/prescription-rules.ts`
- Respaldos: `lib/snapshots/restore-plan.ts` y `lib/snapshots/convex-backup.ts`

**Textos.** 83 claves nuevas en cada idioma. Casi todas están en `treatments.money`, `patients.credit`, `treatments.complete`, `treatments.errors`,
`treatments.payment`, `treatments.deposit` y `patients.same_name`. Se quitaron `patients.errors.duplicate_name` y `treatments.errors.priceBelowPaid`, que ya no
se usan. Cambiaron `patients.errors.duplicate_name_detail`, `patients.errors.first_visit_date_invalid` y `treatments.errors.completedRequiresPrice`.

## Cómo probarlo

```bash
cd apps/dental
npx vitest run --coverage.enabled=false app/treatments app/api/treatments app/patients app/api/patients lib/patients
npx vitest run --coverage.enabled=false app/prescriptions app/api/prescriptions lib/calc/treatment convex/treatment lib/snapshots lib/export
npm run i18n:check
npm run dev:cloud
```

A mano, con la clínica inventada:

1. Agenda una resina de $2,500 con $500 de anticipo. En la lista dice "Debe $2,000.00".
2. Márcala Completada. Se ofrece cobrar los $2,000 en un toque.
3. Cancélala y elige que queda a favor. En la ficha del paciente aparecen los $2,500.
4. Cóbrale otro tratamiento usando una parte, y devuelve el resto desde la ficha. El saldo queda en $0.00.

**Pruebas.** Las de esta parte pasan, 1,608 de 1,608, y también las de las otras partes que usan lo que cambió. Los 91 errores de tipos que ya traía la rama
siguen siendo 91.

**Cypress.** No se corrió aquí. En `33-prescriptions-medications-pdf.cy.ts` la receta vencía en junio de 2026, así que ahora saldría Expirada. Se le puso una
vigencia de 30 días desde hoy. Las demás de esta parte se revisaron leyendo y siguen valiendo.

## Riesgos y vuelta atrás

- **Publicar la app antes que Convex.** No se pierde dinero, pero el saldo a favor no se puede mover hasta desplegarlo.
- **Volver a la versión de antes.** No hay que tocar Convex ni los datos. Lo cancelado con saldo a favor se ve Cancelado y sin pagar, y si se reactiva vuelve
  debiendo todo. El saldo del paciente queda guardado, pero no se ve ni se puede usar hasta publicar otra vez esta versión.
- **Cuentas por Cobrar baja el primer día.** Ya no suma las citas. Al lado dice cuánto hay en ellas.
- **Una pestaña abierta desde antes de publicar.** Ahí, cambiar el precio de uno cancelado puede contestar `payment_not_allowed` y no guardarse. Al recargar
  la página ya funciona. Lo demás sigue igual.

## Al juntar esta rama

Se probó en una copia aparte con `debug/union-2026-12-23` en `6b0daf2c`. Solo chocan los dos archivos de textos, y en un solo lugar: `patients.activity`. Se
quedan los dos cambios, `spent` como lo dejó la otra parte ("Facturado" y "Billed") y la clave nueva `booked`. Con eso pasan las 2,772 pruebas de esta parte,
de las rutas y de los cálculos, y los errores de tipos siguen siendo 91.

## Lo que falta en otras partes

Son archivos de otras zonas. Van bajo TASK-20261224-debug-decisions, y quien junta les pone su número. Las líneas son las de `debug/union-2026-12-23` en
`6b0daf2c`, que ya trae reservas, costos y panel.

- `lib/ai/entry/save.ts:38`: quitar `amount_paid_cents: price`, y lo mismo en `save.test.ts:29`. Lo que crea Lara ya nace debiendo, así que ese dato
  dice algo que no es.
- `lib/ai/snapshot/overview.ts:102`: a uno cancelado y sin nada pagado le pone el precio completo como pagado. Falta `row.status !== 'cancelled'` junto a
  `row.is_paid`.
- `lib/ai/data-tools/catalog.ts:218`: agregar `valid_until` a los campos de las recetas, y decir que una activa con ese día ya pasado está expirada.
- `components/ai-assistant/EntryMode/use-entry-form.ts:48`: con un nombre repetido Lara solo dice que ya existe. Puede preguntar y mandar
  `allow_same_name: true`.
- `app/api/inbox/store.ts:204` y `components/inbox/ConvertLeadDialog.tsx:82`: la bandeja de entrada sigue rechazando el nombre repetido, y compara con acentos.
- `components/ui/dialog.tsx:27` y `:52`: subir `z-[60]` a `z-[70]` y `z-[70]` a `z-[80]`, como los formularios. Con eso sobra `isOverForm`.
- `components/ui/mobile-form-advanced.tsx:125`: agregar `shrink-0` al círculo de las opciones, que se aplasta cuando el texto es largo.
- `docs/database`: quitar `treatments.paid_before_lower_price_cents` y agregar la tabla y los campos de arriba.

## Ideas que no se hicieron

- Borrar un tratamiento cobrado en efectivo quita su dinero de los reportes sin preguntar, como antes.
- Con más de 50 tratamientos, lo recién creado puede quedar en otra página aunque no haya filtros.
- La columna Ganancia de la lista y los totales de la ficha se siguen viendo sin permiso de reportes.
- Restaurar un respaldo sumándolo a lo que hay (modo `merge`, que ninguna pantalla ofrece) puede traer de vuelta uno pagado que ya se había cancelado y
  borrado, y su saldo a favor también se queda.
- Si se pierde la respuesta de un cambio, volver a guardarlo puede contestar que no se guardó cuando sí se guardó. Pasa muy pocas veces y el dinero queda
  bien. La app pide revisar en vez de repetir.
- Con dos personas a la vez y una respuesta perdida, la ventana de pago puede decir "cobrado" si la otra persona bajó el precio a $0 en ese momento. Ya era
  así. En `PaymentDialog.tsx:104` se compara solo el saldo, y bastaría comparar también el precio.
- Un tratamiento viejo que debiera más que su precio no se podría cambiar desde el formulario, igual que antes. No se sabe si existe alguno.
- Si Convex no contesta bien, los cobros en efectivo pasan unos minutos por el camino anterior, que no nota dos cobros en el mismo instante. Ya era así.
