---
id: TASK-20261224-debug-decisions
title: Decidir los casos con dos respuestas razonables que dejó la depuración
status: active
priority: P1
estimate: M
area: calc
parent: TASK-20261223-debug-general
links: [docs/devlog/2026-12-24-debug-union.md]
---

# Decisiones que dejó la depuración general

**Contestadas por Ismael el 2026-12-24.** Las 1 a 8 van con lo recomendado, y todas las demás recomendadas también entran en esta versión, la
0.9.0. Aclaraciones:

- **1 a 9, 11 y 12:** como dice "Recomendado".
- **10, existencias:** es una función nueva y va aparte. No entra aquí.
- **13, textos legales:** se corrige el nombre del proveedor de datos y se quitan los correos de laralis.com hasta que exista uno que alguien lea.
- **14, idioma:** se queda como ya está puesto.
- **La asistente no cobra.** Lo que crea nace por cobrar.
- **Presupuesto (panel 2 y costos 12):** se compara contra el plan de todo el mes en todos lados. La renta se paga de golpe, y repartir el plan por
  días da falsas alarmas.
- **Campañas (cálculo 6):** una campaña cuenta a sus pacientes nuevos del periodo y solo su gasto directo.
- **También entran** pacientes 24 y 36, y panel 8, 11 y 15, con su recomendación.

La app se quedó como estaba en todos estos casos, salvo donde dice "ya está puesto". Las ocho zonas anotaron unas 100 preguntas, varias
repetidas. Aquí están juntas. El detalle de cada una sigue en su bitácora. Todos los ejemplos son inventados.

## Las que cambian el dinero o la operación

1. **Solicitudes que llegan por la página pública.** Un paciente pide las 10:00 del 5 de marzo. La solicitud se guarda y aparta la hora, pero
   ninguna pantalla la enseña. Recomendado: enseñarla en el calendario con Confirmar y Rechazar. Mientras no exista, no compartir el enlace.
2. **Una cita a futuro nace pagada.** Se agenda una resina de $2,500 sin marcar nada y la app la guarda como cobrada. La misma cita, pedida por
   internet, nace debiendo. Recomendado: que nazca debiendo y se cobre al atenderla.
3. **Cancelar algo que ya se cobró.** Se cancela una limpieza de $1,000 pagada y el dinero desaparece de los ingresos sin preguntar.
   Recomendado: preguntar si se devolvió o si queda a favor del paciente.
4. **Subir el precio de un tratamiento pagado.** De $1,000 a $1,200, lo pagado sube solo a $1,200. Recomendado: que lo pagado se quede en $1,000 y
   aparezcan $200 por cobrar.
5. **De qué mes es un pago.** Una corona de $5,000 hecha en mayo recibe $2,000 en mayo y $3,000 en diciembre. Los $5,000 cuentan en mayo.
   Recomendado: dejarlo por fecha del tratamiento y decirlo en la etiqueta. Contarlo en diciembre pide guardar la fecha de cada pago.
6. **Cuándo es nuevo un paciente.** Cuenta desde el día de su primera cita, aunque no haya llegado. Recomendado: desde su primer tratamiento
   completado. También mueve cuánto cuesta conseguir un paciente.
7. **Comparar un periodo que va a la mitad.** El jueves se comparan cuatro días contra la semana pasada completa, y sale en rojo aunque vaya mejor.
   Recomendado: comparar contra los mismos días.
8. **Comprar equipo.** Un autoclave de $45,000 cuenta contra los costos fijos del mes, que ya llevan su desgaste. Recomendado: dejarlo fuera de esa
   comparación. Sigue en el total gastado.
9. **Recargo y redondeo al crear un servicio.** El formulario propone 30% y centavos exactos, el asistente rápido 60% y múltiplos de $50. Con el
   mismo costo salen dos precios. Recomendado: 40% y múltiplos de $50 en los dos, como la hoja de cálculo del consultorio.
10. **Existencias.** Completar un tratamiento no descuenta sus insumos. Recomendado: que los descuente, y que los devuelva al cancelar. Es una función
    nueva y va aparte.

## Las que son un sí o un no

11. **"Recordarme" al entrar** no hace nada. Recomendado: que la sesión dure 30 días si se marca.
12. **Cambiar de clínica** solo se puede en Configuración. Recomendado: tocar el nombre en el encabezado.
13. **Textos legales.** La política de privacidad nombra a Supabase y los datos están en Convex. Los textos ofrecen soporte@, support@ y privacy@
    de laralis.com. Falta confirmar cuáles existen.
14. **Idioma de la primera visita. Ya está puesto:** abre en el idioma del navegador. Antes abría siempre igual.

## Las demás

Para estas basta un "sí a las recomendadas". Los números entre paréntesis son los de cada bitácora.

**Citas y cobros**
- Pedir que haya algo cobrado para poder reembolsar (pacientes 4).
- Contar como deuda solo lo ya hecho, y lo de las citas aparte (pacientes 6).
- Avisar al guardar algo completado con fecha futura (pacientes 9).
- Permitir un tratamiento completado de $0 si el catálogo dice $0 o si es cortesía (pacientes 22, costos 24).
- Pedir el permiso de cobrar también para bajar lo pagado (pacientes 26).
- Decir la suma antes de guardar varios tratamientos iguales con saldo (pacientes 35).
- Empezar la pestaña Citas por la más cercana (pacientes 32).
- Quitar la búsqueda y los filtros al crear algo que con ellos no se vería (pacientes 28).
- La asistente cobra si así trabaja el consultorio. Si no, lo que crea nace debiendo (pacientes 7).

**Reservas en línea**
- Respetar los minutos entre citas y ofrecer cada 15 minutos lo que esté libre (pacientes 10 y 11).
- Pedir teléfono o correo (pacientes 12).
- Confirmar sin costos configurados, avisando que la ganancia va a salir de más (pacientes 25).
- Quien confirma elige si es una ficha que ya existe (pacientes 23).

**Pacientes y recetas**
- Avisar de un nombre repetido, también sin acentos, y dejar guardar (pacientes 8 y 30).
- No aceptar primera visita ni receta con fecha futura (pacientes 27 y 33).
- Enseñar como Expirada la receta vencida (pacientes 14).
- Al cambiar el paciente de un tratamiento, soltar su receta y avisar (pacientes 29).
- Revisar con la doctora las notas de recetas viejas, porque ahora sí se imprimen (pacientes 15).

**Costos**
- El equipo que terminó su vida útil sigue sumando, con un aviso (cálculo 7, costos 3). El que tiene fecha de compra futura suma desde ese mes (costos 26).
- Guardar desde cuándo aplica un costo fijo (cálculo 8) y cada cuánto se paga (costos 27).
- La quincena son 24 pagos al año, no 26 (costos 15).
- Avisar cuando los días del mes no coinciden con los de la semana (cálculo 5, costos 17). Aceptar productividad de 10 a 100% (costos 16).
- Un descuento general respeta los descuentos puestos a mano (costos 9), y la ventana abre lista para poner uno (costos 25).
- No aceptar un precio más bajo que su descuento en pesos (costos 23).
- Avisar si la receta de un servicio cambió mientras alguien más la editaba (costos 28).
- Un gasto recurrente que se vuelve a activar sigue desde la próxima fecha (costos 14). Cambiar su monto avisa que también corrige el primer mes (costos 19).
- Sumar existencias de una compra repetida solo al confirmar que llegó (costos 6). No marcar "Sin stock" lo que nunca se contó (costos 21).
- Dejar crear un servicio sin insumos y una clínica sin equipo propio (costos 5 y 30).
- Al borrar un equipo o el gasto con que se compró, avisar del otro (costos 13 y 18).
- Gestionar categorías también en Activos y Costos fijos (costos 22).

**Panel**
- Presupuesto contra lo que tocaba hasta hoy en el panel (panel 2). El aviso de gastos compara contra el mes completo (costos 12). Hay que escoger uno solo.
- Valor de un paciente con toda su historia (panel 3). Costo objetivo: un tercio, con aviso desde 10% (panel 5).
- Publicidad sin campaña en su propio renglón (panel 4). ROI total solo con las campañas que costaron (panel 13).
- Capacidad contra el tiempo productivo (cálculo 10, panel 17). Pacientes por día contando visitas (cálculo 4).
- Quien no puede ver dinero entra a Tratamientos (panel 6) y ahí no ve ingresos (pacientes 31).
- No clasificar servicios con menos de cinco ventas (panel 16).

**Se quedan como están**
- Pacientes 13, 16, 17, 18, 19, 20 y 34. Costos 7, 8, 11 y 29. Panel 7, 9, 10, 12 y 14.

Las de configuración que tocan accesos se preguntan fuera del repositorio.
