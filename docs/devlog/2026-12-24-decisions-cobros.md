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
- Una receta activa que ya pasó su vigencia se enseña como Expirada, y el filtro la encuentra así. Lo guardado no cambia. Dispensada ya no está en el filtro.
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
| 409 `credit_used` | Se reactiva y el saldo ya se usó | `without_credit: true` |
| 409 `not_enough_credit` | Se quiere usar más saldo del que hay | Un `credit_cents` menor |
| 409 `credit_keeps_patient` | Se cambia el paciente de algo que movió saldo | No se puede |
| 412 `price_required` | Se completa en $0 algo que en el catálogo cuesta | Un precio, o `is_courtesy: true` |
| 403 `charge_permission_required` | Alguien sin permiso cambia lo pagado | Lo hace quien puede cobrar |
| 409 `DUPLICATE_PATIENT_NAME` | El nombre ya existe | `allow_same_name: true` |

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

8. **Pegar de otra app.** "$2,500.00", "1,200.50" y "MXN 500" pegados en el precio, el anticipo, el saldo, el pago y la devolución quedan como número.
9. **Respaldo.** Uno hecho con $1,000 a favor, restaurado después de usarlos y devolverlos, regresa los $1,000 y sus movimientos. Deshacer esa
   restauración deja todo como estaba. Un respaldo de antes de esta versión regresa la limpieza pagada, sin saldo a favor.
10. **Exportar, vaciar y borrar.** El archivo del espacio de trabajo lleva el saldo, y al importarlo queda con la copia del paciente y de sus
    tratamientos. Vaciar una clínica y borrar otra no dejan ningún movimiento.

Se vieron en 360, 820 y 1280 px, en claro y en oscuro, en español y en inglés, cerrando las ventanas con Escape y con Atrás. Las ventanas nuevas se usan
completas con el teclado y todo lo que se toca mide 44 px o más.
