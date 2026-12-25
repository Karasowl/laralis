# Panel, reportes, marketing y punto de equilibrio: errores corregidos

**Zona**: panel (`app/page.tsx`, `app/reports`, `app/marketing`, `app/equilibrium`, `components/dashboard`)
**Rama**: `claude/ismael-cloud-rules-f28ak7`, que continúa `claude/ismael-cloud-rules-yz1zlb`
**Versión**: la pone quien junte las ocho ramas de esta tanda.

## Contexto

Ismael pidió revisar toda la app usándola, como la doctora, hasta que deje de tener errores. Esta es la parte del panel.
Cada error se repitió primero en la app con la clínica ficticia de mayo de 2026 y se arregló después. Los números de los
ejemplos salen de esa clínica inventada.

Palabras que se repiten abajo:

- **Punto de equilibrio**: lo que hay que cobrar en el mes para cubrir todos los costos. En la clínica de prueba son
  $75,076.92.
- **Meta sugerida**: el punto de equilibrio más un colchón de 20%. Son $90,092.30.
- **CAC**: lo que cuesta en publicidad cada paciente nuevo.
- **ROAS**: pesos que regresan por cada peso de publicidad.
- **Red lenta**: la app compilada para producción, a 360 de ancho, con el procesador cuatro veces más lento, la
  velocidad de un 4G malo y la memoria del navegador vacía.

## 1. Números del resumen

### 1.1 Un periodo sin cobros enseñaba el dinero de otros días
- **Qué veía la persona:** el lunes 1 de junio, la tarjeta Ingresos de esta semana decía $5,750.00 con 0 pacientes. En
  Mes pasado, abril, decía $2,500.00 que en realidad eran del 1 de mayo.
- **Causa:** `hooks/use-dashboard.ts` tomaba un cero como una falla, bajaba todos los tratamientos de la clínica y
  volvía a sumar con otras fechas.
- **Qué cambió:** el panel ya no usa ese hook. Pide cada número una vez y un cero es un cero.
- **Cómo se comprobó:** el 1 de junio, Esta semana dice $0.00 y 0 pacientes. Abril dice $0.00.

### 1.2 "Pacientes necesarios" pedía 2743 pacientes por día
- **Qué veía la persona:** en Todo el tiempo decía 2743 por día, en abril 181 y en la semana pasada 7. Con menos de
  cinco tratamientos usaba un precio de $500 sin avisar.
- **Causa:** en un periodo terminado no quedan días, y la pantalla repartía todo lo que faltó en un solo día.
- **Qué cambió:** un periodo terminado reparte su punto de equilibrio entre sus días laborales. El que sigue en curso
  reparte lo que falta entre los días que quedan. Con menos de diez tratamientos usa el precio promedio de los servicios
  de la clínica y la tarjeta lo dice, que es la regla de `docs/AI-KNOWLEDGE-GAPS.md` y la que ya usa Lara. La cuenta
  vive en `panel/monthly-goal.ts` con pruebas.
- **Cómo se comprobó:** mayo visto en junio dice 1.1 por día, del 1 al 15 de mayo 1.3, la semana pasada 0.8 y Todo el
  tiempo 1.2, igual que la cuenta hecha a mano con los datos de su ayuda. La clínica con un solo tratamiento dice que
  usa su precio promedio, $980.00.

### 1.3 El mismo ingreso con dos valores a la vez
- **Qué veía la persona:** a los cinco minutos el panel se actualizaba a medias. Ingresos decía $84,250.00 y la meta,
  los cobros y la ganancia seguían con $77,750.00.
- **Causa:** solo uno de los cinco grupos de datos se volvía a pedir.
- **Qué cambió:** todos los datos de la pestaña se actualizan juntos, en silencio.
- **Cómo se comprobó:** con un cobro nuevo de $6,500.00, a los cinco minutos todas las tarjetas y la meta dicen
  $84,250.00 y la ganancia real $73,350.00. Si se corta la red, se quedan los números que había y la vuelta siguiente
  los pone al día.

### 1.4 Números de un periodo bajo la etiqueta de otro
- **Qué veía la persona:** al elegir Este año y enseguida Hoy, el filtro decía Hoy y la tarjeta $77,750.00, que es el
  mes.
- **Causa:** se pintaba la respuesta que llegara al final, aunque fuera de un periodo que ya no estaba elegido.
- **Qué cambió:** `panel/use-panel-query.ts` descarta la respuesta de un periodo que ya se dejó.
- **Cómo se comprobó:** con la respuesta vieja llegando después de elegir Hoy, el panel se queda en hoy, y al regresar a
  mayo enseña mayo.

### 1.5 El filtro cambiaba solo las fechas elegidas
- **Qué veía la persona:** marcaba del 14 al 20 de mayo y el panel enseñaba del 18 al 24. Limpiar todo la llevaba a Todo
  el tiempo y desaparecía la meta. Una tableta abierta de un día para otro seguía en ayer.
- **Causa:** la página adivinaba un atajo a partir de las fechas, traducía una fecha vacía como Todo el tiempo y
  calculaba "hoy" una sola vez.
- **Qué cambió:** las fechas elegidas se usan tal cual, Limpiar todo regresa a Este mes y el día se vuelve a mirar a
  medianoche y al regresar a la pestaña. Rentabilidad, Pacientes y Marketing solo enseñan el filtro de fechas, porque
  los otros dos no cambiaban nada ahí.
- **Cómo se comprobó:** del 1 al 15 de mayo el panel pide justo esas fechas y la meta del mes se quita. Limpiar todo
  regresa a Este mes con su meta. Con el panel abierto en Hoy, al pasar la medianoche del 20 pide el 21 solo.

### 1.6 Comparar con un periodo vacío no decía nada
- **Qué veía la persona:** elegía comparar con el periodo anterior y las tarjetas quedaban iguales, sin explicación.
- **Causa:** `ComparisonIndicator` no pintaba nada cuando el periodo anterior era cero.
- **Qué cambió:** cada tarjeta dice que no hay datos con qué comparar.
- **Cómo se comprobó:** en mayo contra abril, que está vacío, las cuatro tarjetas dicen "Sin datos del período anterior
  para comparar".

### 1.7 Planeado vs Real no sumaba y daba por ahorrado lo que aún no se gastaba
- **Qué veía la persona:** los renglones sumaban $44,000.00 y arriba decía $46,800.00. El día 10 del mes ya decía en
  verde "Gasto menor a lo planeado", comparando diez días contra el mes completo.
- **Causa:** la lista se cortaba en cinco categorías sin avisar, y el aviso salía aunque el mes no hubiera terminado.
- **Qué cambió:** las categorías que no caben se juntan en un último renglón, así la suma cuadra. Con el periodo abierto
  la tarjeta dice cuánto queda de lo planeado. Cuando termina, avisa que si falta capturar un gasto la ganancia real se
  ve más alta de lo que es.
- **Cómo se comprobó:** el 20 de mayo los seis renglones suman $46,800.00 planeados y $9,400.00 gastados, igual que los
  totales, y la tarjeta dice "El período sigue en curso, quedan $37,400.00".

### 1.8 Felicitaciones sin un solo cobro
- **Qué veía la persona:** en una clínica nueva, "Vas bien encaminado" y "Estás en punto de equilibrio", con todo en
  cero.
- **Causa:** cero contra cero se tomaba como bien.
- **Qué cambió:** sin movimientos la tarjeta lo dice, y los márgenes solo salen cuando hubo ingresos.
- **Cómo se comprobó:** una clínica recién creada lee "Registra tus costos fijos para saber cuánto necesita ingresar la
  clínica este mes" y ninguna felicitación.

### 1.9 El aviso de insumos por agotarse nunca salía
- **Qué veía la persona:** nada, aunque hubiera insumos en cero.
- **Causa:** el panel buscaba el dato en un lugar distinto al que usa el servidor para mandarlo.
- **Qué cambió:** el aviso lee el dato correcto y dice cuántos artículos son.
- **Cómo se comprobó:** con tres insumos en cero dice "Hay 3 insumos agotados o por acabarse" y lleva a la lista.

### 1.10 Ayudas que explicaban otra cuenta
- **Qué veía la persona:** la ayuda de Ticket promedio decía ingresos entre tratamientos y el número salía de lo
  facturado entre los completados, $2,633.33. La de pacientes decía días del periodo y dividía entre días laborales.
- **Causa:** textos que no seguían a la fórmula del servidor.
- **Qué cambió:** cada ayuda dice la cuenta que se hace, con los datos que dan el número de la tarjeta.
- **Cómo se comprobó:** el 20 de mayo la tarjeta dice 0.8 pacientes por día y su ayuda, 20 entre 26. En mayo visto desde
  junio dice 1.2 y su ayuda, 30 entre 26.

### 1.11 Planeado vs Real no decía cuánto se pasó cada categoría
- **Qué veía la persona:** una lista llamada variación por categoría con el presupuesto y el gasto, sin la variación.
- **Causa:** el dato llegaba y no se pintaba.
- **Qué cambió:** cada renglón lleva su diferencia con signo, y debajo de cuánto a cuánto.
- **Cómo se comprobó:** Marketing dice +$6,600.00 (de $0.00 a $6,600.00) y Limpieza -$4,000.00. Con siete cifras y
  nombres largos cabe a 320, 360, 1024 y 1280.

### 1.12 Un mes que pagó sus costos salía 42% abajo
- **Qué veía la persona:** en junio, Mes pasado decía "2/día laboral", "-42%" y "0.8 pacientes por día menos de los
  necesarios". Mayo cobró $77,750.00 y su punto de equilibrio era de $75,076.92, así que sí lo cubrió.
- **Causa:** `panel/monthly-goal.ts` redondeaba hacia arriba los pacientes necesarios. Hacían falta 1.1 por día, se
  escribía 2, y los 1.2 que llegaron se comparaban contra ese 2.
- **Qué cambió:** el número se escribe con un decimal y la diferencia sale de los dos números en pantalla. Un periodo
  que ya cubrió su punto de equilibrio lo dice y nunca sale atrasado. Si se prefiere leer un número entero, se cambia
  solo cómo se escribe.
- **Cómo se comprobó:** visto desde junio, Mes pasado dice 1.1 con "El punto de equilibrio ya está cubierto", y 1.2 con
  +5% y "Vas bien encaminado". Con un centavo menos de ingresos deja de decir que está cubierto. El 20 de mayo, con
  $36,201.92 por cubrir, dice 1.5, 1.2 y "0.3 pacientes por día menos de los necesarios", a 360 y a 1280.

### 1.13 Un periodo que todavía no empieza salía en -100%
- **Qué veía la persona:** en mayo, al elegir solo el 10 de junio, "El período sigue en curso, quedan $1,559.99 de lo
  planeado", los pacientes en -100% y "1.0 pacientes por día menos de los necesarios".
- **Causa:** el panel solo distinguía entre terminado y sin terminar.
- **Qué cambió:** Pacientes atendidos y Planeado vs Real dicen "El período todavía no empieza" y no comparan nada. Las
  tarjetas de arriba no se comparan con el periodo anterior, y el desglose de ganancias ya no dice en verde que la
  ganancia real es $48,800.00 mayor que la teórica. Esa frase tampoco sale en un mes sin ingresos ni gastos.
- **Cómo se comprobó:** el 20 de mayo con todo junio, solo el 10 de junio y solo el 25 de mayo, a 360 y a 1280. Al
  volver a Este mes, Planeado vs Real dice otra vez -79.9% y "El período sigue en curso".

### 1.14 "0.0 por día trabajado" cuando sí se atendió a alguien
- **Qué veía la persona:** si una clínica de lunes a viernes atendía un sábado, "1.0/día", "0.0 por día trabajado" y
  "-100%".
- **Causa:** ese día no es laboral en el horario, y los pacientes se dividían entre cero días.
- **Qué cambió:** un día con pacientes cuenta como trabajado, igual que ya pasaba con un día con ingresos.
- **Cómo se comprobó:** el domingo 10 de mayo, con un paciente, dice "1.0/día" y "Vas bien encaminado".

### 1.15 Con la app en inglés, Planeado vs Real dejaba categorías en español
- **Qué veía la persona:** "Equipos", "Administrativos" y "Otros" en medio de una pantalla en inglés.
- **Causa:** la tarjeta solo conocía una parte de las categorías que trae la app.
- **Qué cambió:** traduce todas, también las que llevan subcategoría, con textos que ya existían. Lo que escribió la
  clínica se queda como lo escribió. Una prueba compara esta lista con la de Gastos en los dos idiomas.
- **Cómo se comprobó:** en inglés salen "Equipment", "Administrative", "Other" y "Dental". "Café para la sala", que es
  de la clínica, no cambia.

## 2. Cargar, fallar y estar vacío se veían igual

### 2.1 Ceros antes de los datos
- **Qué veía la persona:** al abrir, entre uno y tres segundos de $0.00 en todo. En Punto de Equilibrio, además, "¡Meta
  Alcanzada!". En Marketing, "Crítico" y "Crea tu primera campaña". En Rentabilidad, "no hay tratamientos".
- **Causa:** mientras no se sabía qué clínica era, los hooks decían que ya habían terminado de cargar.
- **Qué cambió:** hay bloques grises del tamaño final hasta tener el dato.
- **Cómo se comprobó:** con respuestas de diez segundos hay bloques grises hasta el final, sin ceros ni avisos.

### 2.2 Una falla se convertía en un número inventado
- **Qué veía la persona:** si fallaba o tardaba más de 8 segundos la consulta de costos fijos, "Meta alcanzada 100%" con
  una meta de $3,692.30. Si fallaba la de gastos, Gastos $0.00. Si fallaba la de campañas, "Aún no tienes campañas".
  Ningún aviso, y el botón Reintentar solo repetía una de las consultas.
- **Causa:** los hooks compartidos convierten una falla en un dato vacío, y el panel lo leía como cero.
- **Qué cambió:** el panel usa `panel/use-panel-query.ts`, que distingue cargando, falló y vacío. Una falla enseña un
  aviso con Reintentar en su lugar y nunca un número calculado con lo que falta. Si se cae todo, sale un solo aviso.
- **Cómo se comprobó:** se tiró cada consulta de las cuatro pestañas, una por una y todas juntas. Cada una enseña su
  aviso, ningún número inventado, y Reintentar la recupera.

### 2.3 Cada cambio de filtro borraba la pestaña
- **Qué veía la persona:** todo se volvía gris y la página brincaba. Lo mismo pasaba solo cada cinco minutos: se
  cerraban las secciones abiertas y, si estaba escribiendo la meta, la perdía.
- **Causa:** cinco cargas compartían un solo interruptor que cambiaba toda la pestaña por el esqueleto.
- **Qué cambió:** cada bloque espera por su cuenta y con su propio lugar. Al cambiar de Día a Semana o Mes, la gráfica
  anterior se queda dibujada hasta que llega la nueva. La actualización automática no toca nada de lo que la persona
  está haciendo.
- **Cómo se comprobó:** con la meta a medio escribir y una sección abierta, a los cinco minutos los números cambiaron a
  $84,250.00, el texto seguía en su campo y la sección abierta.

### 2.4 "Acceso denegado" a la dueña por una falla de internet
- **Qué veía la persona:** si se caía la consulta de permisos, la app le negaba el panel a la dueña de la clínica. Si se
  caía la de su sesión, el panel se quedaba en ceros o cargando para siempre.
- **Causa:** una consulta fallida se leía como un "no", y la de la sesión no avisaba a nadie.
- **Qué cambió:** esas fallas enseñan el aviso con Reintentar.
- **Cómo se comprobó:** se tiraron la sesión, la lista de clínicas y los permisos, en el panel y en Punto de Equilibrio.
  Las tres enseñan el aviso, sin ceros, y se recuperan con Reintentar.

### 2.5 Un espacio de trabajo sin clínicas se quedaba cargando para siempre
- **Qué veía la persona:** bloques grises sin fin en el panel, en Punto de Equilibrio y en Marketing. Pasa al borrar la
  única clínica de un espacio cuando hay otro espacio con clínicas.
- **Causa:** `panel/use-panel-access.ts` esperaba una clínica que no iba a llegar.
- **Qué cambió:** a los dos segundos vuelve a preguntar una vez y, si de verdad no hay ninguna, dice "Este espacio de
  trabajo no tiene clínicas" y lleva a donde se crean. Quién puede ver qué no cambió.
- **Cómo se comprobó:** 24 visitas a las tres pantallas, a 360 y a 1280, en los dos idiomas, en claro y en oscuro. El
  aviso sale en menos de cinco segundos y su botón abre las clínicas en Ajustes. Con una clínica que tarda en llegar no
  sale nunca, y en una visita normal la lista de clínicas se pide una sola vez.

## 3. Meta mensual

### 3.1 La meta guardada no se veía
- **Qué veía la persona:** guardaba $150,000, salía el aviso de éxito y la tarjeta seguía en 86% de $90,092.30.
- **Causa:** la tarjeta y la página tenían cada una su copia de los ajustes, y solo se actualizaba una.
- **Qué cambió:** hay una sola copia. La tarjeta cambia al guardar.
- **Cómo se comprobó:** al guardar $150,000.00 la tarjeta dice 52% en ese momento, y lo mismo al recargar.

### 3.2 Prometía llegar en 3 días cuando faltaban 27
- **Qué veía la persona:** con una meta propia de $200,000, "alcanzarás la meta en 3 días".
- **Causa:** los días se contaban contra la meta sugerida y no contra la que la persona escribió.
- **Qué cambió:** se cuentan contra la meta vigente y al ritmo real. Si no alcanza, lo dice.
- **Cómo se comprobó:** con $200,000.00 dice 27 días y que quedan 9.

### 3.3 Llamaba punto de equilibrio a una cifra 20% más alta
- **Qué veía la persona:** "Para equilibrio $12,342.30", cuando ya lo había pasado por $2,673.08.
- **Causa:** la tarjeta solo recibía la meta sugerida y la usaba con los dos nombres.
- **Qué cambió:** recibe las dos cifras y cada una lleva su nombre.
- **Cómo se comprobó:** con $77,750.00 cobrados la tarjeta solo dice "Para meta $12,342.30". El renglón del equilibrio
  sale cuando todavía falta para cubrirlo.

### 3.4 Una meta más baja que la sugerida se guardaba y no hacía nada
- **Qué veía la persona:** guardaba $80,000 y la tarjeta seguía en $90,092.30, con la etiqueta Calculada.
- **Causa:** siempre se tomaba la mayor de las dos.
- **Qué cambió:** se respeta mientras cubra el punto de equilibrio, que es la regla de
  `tasks/issues/ISSUE-015-monthly-goal-config.md`. Si no lo cubre, el diálogo lo avisa antes de guardar y la tarjeta
  explica que por eso usa el punto de equilibrio.
- **Cómo se comprobó:** con $80,000.00 la tarjeta dice 97%. Con $60,000.00 usa el punto de equilibrio y explica por qué.

### 3.5 Un texto mal escrito borraba la meta
- **Qué veía la persona:** con letras en el campo, "Meta actualizada correctamente" y la meta quedaba borrada.
- **Causa:** un texto que no es número se convertía en cero.
- **Qué cambió:** `panel/goal-amount.ts` solo acepta un monto. Con cualquier otra cosa el diálogo avisa y no guarda.
- **Cómo se comprobó:** "12e", "-5", "1,5" y "abc" avisan y no mandan nada. El campo vacío regresa a la meta calculada.

### 3.6 Un doble toque la guardaba dos veces
- **Qué veía la persona:** con internet lento el botón seguía diciendo Guardar, y un segundo toque mandaba otro
  guardado.
- **Causa:** el botón miraba si se estaba leyendo, no si se estaba guardando.
- **Qué cambió:** dice Guardando y no acepta otro toque hasta terminar. Sale un solo aviso.
- **Cómo se comprobó:** dos toques seguidos con el guardado detenido mandan un solo envío.

### 3.7 Detalles del diálogo
- **Qué veía la persona:** lo cancelado reaparecía al abrir otra vez, Enter no guardaba, la rueda del ratón cambiaba el
  monto y al cerrar se perdía el lugar del teclado.
- **Causa:** el campo solo se llenaba una vez, era de tipo número y no estaba dentro de un formulario.
- **Qué cambió:** al abrir enseña la meta guardada, Enter guarda, la rueda no hace nada y el foco vuelve al lápiz.
- **Cómo se comprobó:** girar la rueda encima deja el monto igual y Enter manda un solo guardado. Lo cancelado no vuelve
  a salir y el foco regresa al lápiz.

### 3.8 En el teléfono casi no había barra
- **Qué veía la persona:** a 360 la barra medía 80 px y a 320 medía 40. La etiqueta Meta manual se salía de la tarjeta.
- **Causa:** la barra compartía renglón con los montos.
- **Qué cambió:** en pantallas angostas los montos van en su propio renglón y la etiqueta baja de línea.
- **Cómo se comprobó:** la barra mide 232 px a 360 y 192 a 320.

### 3.9 "95.000" se guardaba como 95 pesos
- **Qué veía la persona:** escribía 95.000 pensando en noventa y cinco mil y la meta quedaba en $95.00.
- **Causa:** el punto se tomaba como decimal, aunque llevara tres cifras detrás.
- **Qué cambió:** un punto con tres cifras detrás no se acepta y el diálogo dice cómo escribirlo.
- **Cómo se comprobó:** "95.000", "1,5", "12e", "-5" y "abc" avisan y no mandan nada.

### 3.10 Se podía perder una corrección mientras guardaba
- **Qué veía la persona:** con internet lento, si corregía el monto o cerraba la ventana mientras guardaba, se quedaba
  el monto anterior y la ventana decía que todo salió bien.
- **Causa:** el campo y los botones de cerrar seguían activos durante el envío.
- **Qué cambió:** mientras guarda, el campo y la ventana no se mueven. Si la conexión se cuelga, la ventana espera hasta
  que el envío termine o se recargue la página, y lo ya guardado no se pierde.
- **Cómo se comprobó:** con el envío detenido, ni la tecla Escape ni un toque afuera la cierran. Lo revisó otro agente,
  sin cambios pedidos.

### 3.11 "Urgente" en un mes que va bien
- **Qué veía la persona:** los primeros días del mes la tarjeta decía Urgente, y debajo que la meta se alcanzaría a
  tiempo.
- **Causa:** por debajo de 5% siempre era urgente, sin mirar cuántos días iban.
- **Qué cambió:** la etiqueta sale de la misma cuenta que la proyección. Va bien si llega con los días que quedan,
  requiere atención si no, y es urgente cuando va más de 15 puntos atrás. Un mes que empieza sin cobros dice "Sin
  ingresos aún".
- **Cómo se comprobó:** el 1 de mayo con $4,000.00 dice Bien encaminado, 22 días con 25 por delante. El 2 con $3,500.00,
  Requiere atención, 50 con 24. El 11 con $15,000.00, Urgente, 46 con 17.

### 3.12 Cumplir la meta exacta decía que se superó por $0.00
- **Qué veía la persona:** "Superaste tu meta por $0.00".
- **Causa:** un mismo texto servía para igualar la meta y para pasarla.
- **Qué cambió:** al igualarla dice "Llegaste justo a tu meta".
- **Cómo se comprobó:** con una meta de $77,750.00 dice "Llegaste justo a tu meta". Con $77,000.00, "Superaste tu meta
  por $750.00". Con un peso más de meta ya no la da por alcanzada, y dice 99.9%.

### 3.13 El último día del mes pedía acelerar sin días por delante
- **Qué veía la persona:** el 31 de mayo, con la meta sin cumplir, "Al ritmo actual necesitas 5 días laborales y este
  mes ya no queda ninguno. Necesitas acelerar el ritmo".
- **Causa:** el consejo no miraba cuántos días quedaban.
- **Qué cambió:** el panel, la ayuda de su etiqueta y Punto de Equilibrio dicen solo cuánto faltó y que ya no quedan
  días laborales.
- **Cómo se comprobó:** el 31 de mayo, con $77,750.00 de $90,092.30, "Ya no quedan días laborales este mes y faltan
  $12,342.30 para la meta", también con $50,000.00 y sin ingresos. El 30, "en el último día laboral del mes".

### 3.14 Con la letra grande, una etiqueta tapaba el título de la meta
- **Qué veía la persona:** con la letra del teléfono al 130%, a 320 y a 360, "Bien encaminado" quedaba encima de "Meta
  Mensual", en la primera tarjeta del panel.
- **Causa:** el título se encogía más que su palabra más larga, y la etiqueta no podía bajar de renglón.
- **Qué cambió:** cuando no caben los dos, la etiqueta toma su propio renglón. El hueco que se ve al cargar mide lo
  mismo que la tarjeta, para que nada brinque (`BreakEvenProgress.tsx` y `panel/PanelSkeletons.tsx`).
- **Cómo se comprobó:** 270 combinaciones de nueve anchos, tres tamaños de letra, las cinco etiquetas y los dos idiomas,
  y en ninguna se tocan. A 360 y a 390 con la letra normal la tarjeta quedó igual que antes.

## 4. Gráficas del resumen

### 4.1 Ingresos vs Gastos dejaba un tercio de su tarjeta vacío y no decía qué color era cada cosa
- **Qué veía la persona:** un dibujo de 200 px dentro de una caja de 300, dos áreas sin leyenda y botones de 24 px de
  alto.
- **Causa:** el alto estaba fijo y la leyenda no estaba puesta.
- **Qué cambió:** el dibujo llena su caja, tiene leyenda y los botones miden 44 px al tacto. Si el periodo no tiene
  movimientos, lo dice. Los cambios de Día, Semana y Mes solo vuelven a pedir esta gráfica.
- **Cómo se comprobó:** con cero movimientos, con un solo cobro, con días negativos y con siete cifras, a 360 en claro y
  a 1280 en oscuro.

### 4.2 Desglose de servicios no servía con más de ocho servicios
- **Qué veía la persona:** a 360 el pastel bajaba a 50 px, los porcentajes se encimaban, los colores se repetían y la
  leyenda decía "Rehabilit..." dos veces. Un servicio con la mitad de los cobros ocupaba un tercio del pastel. Tocar una
  rebanada, o el porcentaje que lleva encima, no abría su detalle. Con el ratón la tarjeta crecía 122 px.
- **Causa:** la leyenda vivía dentro del mismo alto que el pastel, cada rebanada tenía un tamaño mínimo que le quitaba
  lugar a las grandes, y pasar el ratón y tocar compartían el mismo estado. Con un solo servicio, la línea que separa
  rebanadas parecía un corte.
- **Qué cambió:** el pastel tiene su propio espacio y sus proporciones son las reales. Los servicios que no caben se
  juntan en un renglón que dice cuántos son, los nombres van completos y un toque deja abierto el detalle sin mover la
  página.
- **Cómo se comprobó:** con uno, tres y doce servicios, uno de ellos con 80 letras, a 360 y a 1280. Cada rebanada y su
  porcentaje abren el mismo detalle con el dedo.

### 4.3 Los botones del desglose de servicios no cambiaban nada, y "Facturación" sumaba lo cobrado
- **Qué veía la persona:** Facturación, Ganancia, Cantidad y el menú Categoría se marcaban al tocarlos y el dibujo
  seguía igual. Facturación de Resina decía $33,750.00, cuando lo facturado son $35,000.00. Con todo en cero salía
  "NaN%".
- **Causa:** la página nunca recibía cuál botón se había tocado, el servidor suma lo cobrado y el porcentaje dividía
  entre cero.
- **Qué cambió:** el primer botón se llama Cobrado, que es lo que suma. Ganancia y Cantidad dibujan los números de
  Rentabilidad, y solo se piden cuando alguien los toca. Un servicio que perdió dinero sale escrito debajo, porque una
  rebanada no puede ser negativa. El menú de categorías se quitó: no había nada detrás.
- **Cómo se comprobó:** a 320, 360, 1024 y 1280 con mayo. Cobrado: Resina $33,750.00, Endodoncia $26,000.00 y Limpieza
  $18,000.00. Ganancia: $28,980.00, $22,280.00 y $15,000.00, iguales a Rentabilidad. Cantidad: 14, 4 y 12. También con
  una pérdida, con la respuesta lenta y con una falla.

### 4.4 Actividad reciente no se abría sin ratón
- **Qué veía la persona:** con el teclado no recibía el foco.
- **Causa:** el clic estaba en un bloque que no es un botón.
- **Qué cambió:** el encabezado es un botón, dice si está abierto y mide 44 px.
- **Cómo se comprobó:** con el foco en el encabezado, Enter lo abre y lo cierra.

### 4.5 Las ayudas no se abrían con el dedo
- **Qué veía la persona:** en el teléfono, ninguna de las 9 ayudas del resumen, las 4 de Marketing ni las 4 de Punto de
  Equilibrio se podía leer. Varias salían cortadas por el borde de su tarjeta.
- **Causa:** el globo compartido solo responde al ratón y se dibuja dentro de la tarjeta.
- **Qué cambió:** `panel/HelpTip.tsx` se abre con un toque, con el teclado o con el ratón, y siempre cabe en la
  pantalla.
- **Cómo se comprobó:** a 360 y con toques, abrieron las 9 del resumen, las 2 de Rentabilidad, la de Pacientes, las 7 de
  Marketing y las 4 de Punto de Equilibrio, siempre dentro de la pantalla.

### 4.6 Pesos y euros en la misma pantalla
- **Qué veía la persona:** con la clínica en euros, unas tarjetas en euros y otras en pesos.
- **Causa:** cerca de veinte archivos usaban una función que siempre escribe pesos.
- **Qué cambió:** toda la zona usa la moneda de la clínica, y el eje de las gráficas mide lo que pide su símbolo.
- **Cómo se comprobó:** con ocho monedas a 360, de dólares a soles. Todas las tarjetas llevan el mismo símbolo y ningún
  monto del eje se corta.

### 4.7 Textos que casi no se leían
- **Qué veía la persona:** blanco sobre verde claro, gris sobre gris en modo oscuro y rojo sobre rosa, con contrastes de
  1.04 a 3.7 cuando el mínimo para leer es 4.5.
- **Causa:** cada archivo escogía su tono, casi siempre sin versión para el modo oscuro.
- **Qué cambió:** `panel/tones.ts` tiene un solo juego de tonos para los dos modos.
- **Cómo se comprobó:** se midió el contraste de todos los textos de la zona, en los dos modos y con tres clínicas.
  Queda en 4.2 el gris claro sobre fondos de color en el modo claro, que sale del tema de la app y ya está corregido en
  la rama de las piezas comunes.

### 4.8 Con el teclado no se podía leer el monto de cada día
- **Qué veía la persona:** ninguna gráfica recibía el foco, y el monto de cada día no está escrito en otro lugar.
- **Causa:** la librería de gráficas sabe moverse con las flechas, pero esa opción estaba apagada.
- **Qué cambió:** Ingresos vs Gastos, Tendencias de Adquisición y Evolución del CAC reciben el foco y las flechas pasan
  de un día al siguiente. `panel/KeyboardChart.tsx` cuida que un toque no regrese el globo al primer día, y que el globo
  se quite al salir.
- **Cómo se comprobó:** se llega con la tecla Tab, cada flecha pasa a otro día, la contraria regresa y el globo se quita
  al salir.

### 4.9 Montos fuera de su tarjeta a 1024 y en teléfonos angostos
- **Qué veía la persona:** a 1024, "$10,900.00" salía de su tarjeta y en Punto de Equilibrio "$15,015.38 (20.0%)" la
  cruzaba. A 320 los montos de Desglose de Ganancias salían 10 px, y con siete cifras la meta quedaba escrita sobre Días
  trabajados.
- **Causa:** el menú lateral aparece justo a 1024 y se queda con 256 px, y en ese mismo ancho se pasaba a cuatro
  columnas. En el teléfono los renglones no podían partirse.
- **Qué cambió:** las cuatro columnas empiezan a 1280. En el teléfono, el monto que no cabe baja completo a su propio
  renglón.
- **Cómo se comprobó:** se midió cada tarjeta en diez tamaños, de 320 a 1920 y con el teléfono acostado, en español y en
  inglés. Ningún monto sale de su tarjeta ni se corta, tampoco con siete cifras.

### 4.10 Los montos del eje no eran los de sus líneas
- **Qué veía la persona:** en Ingresos vs Gastos por semana, el eje decía $17 mil, $26 mil y $34 mil con líneas a la
  misma distancia. Con montos chicos, varias veces $0.
- **Causa:** se redondeaba a miles.
- **Qué cambió:** cada línea lleva su monto exacto, por ejemplo $17 mil, $25.5 mil y $34 mil.
- **Cómo se comprobó:** por día, semana, quincena y mes, con cero, con pérdidas y con siete cifras, a 360 y a 1280.

### 4.11 El detalle abierto de un servicio se volvía el de otro
- **Qué veía la persona:** con el detalle de un servicio abierto, un cobro nuevo cambiaba el orden y en su lugar quedaba
  el detalle de otro.
- **Causa:** la tarjeta recordaba el lugar de la rebanada y no el servicio.
- **Qué cambió:** recuerda el servicio (`panel/service-slices.ts`).
- **Cómo se comprobó:** con el detalle de Resina abierto, llegó otra respuesta con Endodoncia en primer lugar. El
  detalle siguió en Resina, con sus números nuevos, en Cobrado, en Ganancia y en Cantidad.

### 4.12 Quincenas fuera del periodo, en $0.00
- **Qué veía la persona:** del 1 al 15 de mayo salía también la quincena del 16 al 31 en $0.00, cuando esos días sí
  cobraron $45,250.00.
- **Causa:** la ruta manda las dos mitades de cada mes, aunque el periodo solo toque una.
- **Qué cambió:** `panel/chart-points.ts` deja las que toca el periodo, y su etiqueta dice los días que de verdad
  cuenta.
- **Cómo se comprobó:** del 10 al 14 de mayo sale una sola etiqueta con esos días y $8,500.00, y del 18 al 24 solo la
  suya. Del 10 al 20 salen las dos mitades y suman los $27,500.00 de la tarjeta de ingresos.

### 4.13 Globos de las gráficas fuera de la pantalla, o abiertos encima de otra tarjeta
- **Qué veía la persona:** al tocar la barra de una campaña de nombre largo, su globo se salía 25 px a 360 y 63 a 320.
  El del desglose de servicios se quedaba abierto encima de lo que hubiera debajo.
- **Causa:** el globo medía hasta 256 px y empieza después de los nombres del eje. El de los servicios estaba pensado
  para el ratón, y con el dedo nada lo cierra.
- **Qué cambió:** en el teléfono el de campañas es más angosto y el monto que no cabe baja completo de renglón. El de
  servicios solo sale con ratón, porque el detalle de abajo dice lo mismo.
- **Cómo se comprobó:** a 320 y 360 el globo queda dentro de la pantalla, también con la letra del teléfono al 130%. Con
  el dedo, tocar una rebanada abre su detalle sin globo. Con el ratón a 1280 salen los dos.

### 4.14 Montos partidos en dos renglones
- **Qué veía la persona:** "$1,250,000.00" escrito en dos renglones, que se leía como dos números. Pasaba en el teléfono
  con siete cifras, en las tarjetas de Marketing también a 1280, y a 320 con pesos colombianos o chilenos.
- **Causa:** la letra tenía un tamaño fijo y el monto se partía donde ya no cabía.
- **Qué cambió:** `panel/FitAmount.tsx` deja cada monto en un renglón y, si no cabe, achica la letra lo justo. Nunca
  corta una cifra.
- **Cómo se comprobó:** con cada monto multiplicado por cien se midieron 670 en siete anchos, de 320 a 1440, en todas
  las pantallas de la zona. Todos quedan enteros, en un renglón y dentro de su tarjeta. El que más se achica, a 320,
  queda en 13.8 px, y con los montos de siempre la letra no cambia.

### 4.15 Los números de una misma fila quedaban a distinta altura
- **Qué veía la persona:** en Tendencias de Adquisición, y en la brecha de ingresos de Punto de Equilibrio a 320, un
  título de dos renglones bajaba su número 16 px.
- **Causa:** cada columna acomodaba su número debajo de su propio título.
- **Qué cambió:** los números se alinean al fondo de la fila.
- **Cómo se comprobó:** de 320 a 1280, en los dos idiomas, los tres números de Tendencias de Adquisición empiezan a la
  misma altura, también con la letra al 130%. Los dos de Punto de Equilibrio comparten su línea a 320, 360 y 1280.

## 5. Rentabilidad

### 5.1 Un servicio que pierde dinero salía como "Estrella, ¡Mantener!"
- **Qué veía la persona:** la pérdida en verde y dentro de los más rentables.
- **Causa:** el servidor clasifica por la mitad de la lista, así que con pocos servicios el que pierde también puede
  quedar arriba, y la pantalla lo pintaba tal cual.
- **Qué cambió:** en pantalla, lo que no gana va siempre a Revisar, en rojo y fuera de los más rentables.
- **Cómo se comprobó:** con dos servicios que pierden y uno que gana, los dos quedan en Revisar, en rojo, y en los más
  rentables solo sale el que gana.

### 5.2 "Si duplicas ventas" calculaba siempre dos ventas más
- **Qué veía la persona:** con 4 ventas, duplicar sumaba la ganancia de 2.
- **Causa:** el dos estaba escrito en la cuenta.
- **Qué cambió:** duplicar suma otra vez la ganancia que el servicio ya tuvo, y el año sigue los días que ya pasaron del
  periodo. Con menos de siete días no se calcula el año, porque un buen día por 365 no es un pronóstico.
- **Cómo se comprobó:** con 4 tratamientos que dejaron $22,280.00, duplicar suma $22,280.00, y a ese ritmo $262,329.03
  en un año.

### 5.3 Etiquetas que decían otra cosa
- **Qué veía la persona:** "Alto potencial" con todos los servicios y su ganancia promedio. Un ROI de 500% "debajo de lo
  esperado" junto a otro de 481% Estrella. "1 ventas".
- **Causa:** el texto no correspondía al dato que trae el servidor.
- **Qué cambió:** cada etiqueta dice lo que mide, y el motivo es el verdadero, la ganancia por venta.
- **Cómo se comprobó:** en Esta semana, el servicio por revisar dice ROI 500% y $1,250.00 por tratamiento, sin
  compararlo con nada. Con un solo tratamiento dice "1 tratamiento".

### 5.4 Tarjetas en blanco y barras siempre llenas
- **Qué veía la persona:** subpestañas vacías sin explicación, y tres ROI distintos con la barra igual de llena.
- **Causa:** no había texto para la lista vacía y la barra se cortaba en 100.
- **Qué cambió:** cada lista vacía dice por qué, y las barras se comparan entre sí.
- **Cómo se comprobó:** con una clínica vacía y con un solo tratamiento cada lista dice por qué está vacía. Con ROI de
  598.9%, 500.0% y 481.4% las tres barras tienen largos distintos.

### 5.5 Etiquetas que se borraban al pasar el ratón
- **Qué veía la persona:** con el ratón encima, la etiqueta del ROI cambiaba a un fondo oscuro con letra oscura.
- **Causa:** el tipo de etiqueta usado trae su propio color para el ratón.
- **Qué cambió:** usan el tipo de solo contorno, que no cambia.
- **Cómo se comprobó:** la etiqueta conserva fondo y letra con el ratón encima, en modo oscuro.

### 5.6 En el teléfono
- **Qué veía la persona:** cuatro iconos sin nombre, nombres cortados que hacían iguales a dos servicios, y el ROI
  partido en dos líneas.
- **Causa:** el nombre se escondía bajo 640 px y los renglones no podían bajar de línea.
- **Qué cambió:** las cuatro subpestañas llevan nombre, los servicios se leen completos y el ROI cabe en una línea.
- **Cómo se comprobó:** a 320 y 360, con servicios de 35 letras y siete cifras, las cuatro llevan nombre, miden 44 px o
  más y nada se corta ni se sale.

### 5.7 A 320, el renglón de cada servicio se salía de su tarjeta
- **Qué veía la persona:** "14 tratamientos · $2,070.00/tratamiento" pasaba el borde de la tarjeta con pesos
  colombianos, o con la letra del teléfono más grande.
- **Causa:** el monto y la palabra que le sigue no podían separarse.
- **Qué cambió:** ese renglón puede seguir en el de abajo.
- **Cómo se comprobó:** a 320 con pesos colombianos, y también con la letra al 130%, ese renglón queda dentro.

## 6. Pacientes y capacidad

### 6.1 Capacidad explicada con otra medida
- **Qué veía la persona:** "Horas trabajadas 1h 12m" en un mes con 31 horas, y una recomendación que no decía que era
  por día.
- **Causa:** el dato es un promedio diario y el texto no lo decía.
- **Qué cambió:** los textos dicen por día y las horas salen completas.
- **Cómo se comprobó:** dice "Promedio por día laboral del período, 1h 11m de 8h disponibles", y la recomendación habla
  de 6h 49m libres al día.

### 6.2 Un periodo sin pacientes daba porcentajes y consejos
- **Qué veía la persona:** "Sin repetición: 100%" y "Podrías atender 0 pacientes más" sin un solo paciente.
- **Causa:** el complemento de cero se pintaba como dato.
- **Qué cambió:** la tarjeta dice que no hubo pacientes.
- **Cómo se comprobó:** junio sin pacientes dice N/D en repetición y en facturado por paciente, y no aconseja atender a
  nadie más.

### 6.3 30 pacientes aquí y 20 en las otras pestañas
- **Qué veía la persona:** el 20 de mayo esta pestaña decía 30 pacientes adquiridos y $2,633.33 por paciente. Resumen y
  Marketing decían 20 y $2,500.00.
- **Causa:** esta pestaña pedía el mes completo, con las citas que todavía no llegan, y las otras dos piden hasta hoy.
- **Qué cambió:** las tres piden hasta hoy.
- **Cómo se comprobó:** el 20 de mayo las tres dicen 20, y esta pestaña y Marketing $2,500.00.

### 6.4 Textos ilegibles o encimados
- **Qué veía la persona:** el porcentaje de capacidad verde sobre azul, el nombre del servicio en declive invisible en
  modo oscuro, y montos fuera de su tarjeta a 320.
- **Causa:** tonos sin versión oscura y renglones que no bajaban de línea.
- **Qué cambió:** mismos tonos que el resto y renglones que se acomodan.
- **Cómo se comprobó:** con nombres de 35 letras y siete cifras, a 320, 360 y 1024 los nombres salen completos y ningún
  monto sale de su tarjeta.

### 6.5 Dos listas distintas llamadas Oportunidades de crecimiento
- **Qué veía la persona:** Rentabilidad y Pacientes tenían cada una su lista con ese nombre, y no enseñaban los mismos
  servicios. Con un solo servicio, una decía que no había nada que promover y la otra lo ponía como oportunidad.
- **Causa:** son dos cuentas distintas con el mismo título.
- **Qué cambió:** la de Pacientes se llama "Servicios que más dejan por tratamiento", que es lo que ordena.
- **Cómo se comprobó:** en Pacientes la lista lleva su nombre nuevo y va de mayor a menor, $5,570.00, $2,070.00 y
  $1,250.00 por tratamiento. Rentabilidad conserva Oportunidades de Crecimiento. En los dos idiomas.

## 7. Marketing

### 7.1 El ROAS contaba los ingresos de toda la clínica
- **Qué veía la persona:** 12.0x en la tarjeta y, abajo, ingresos y gasto que dan 9.5x. Una campaña que perdió todo
  decía ROAS 3.8x, Bueno.
- **Causa:** la página mandaba el ingreso total de la clínica como si viniera de las campañas.
- **Qué cambió:** usa el dinero de las propias campañas, el mismo de la tabla. La regla escrita está en
  `docs/qa/numeric-oracles.md`.
- **Cómo se comprobó:** mayo completo dice 9.5x, y del 1 al 20 de mayo 7.6x, que son $50,000.00 entre $6,600.00.

### 7.2 El mismo CAC con cuatro valores
- **Qué veía la persona:** $220.00 en la tarjeta, $0.00 actual, $235.71 objetivo y $212.90 promedio.
- **Causa:** se promediaban los días, también los vacíos y los que no han llegado, y el objetivo era otro promedio de la
  misma clínica.
- **Qué cambió:** hay un CAC del periodo, gasto entre pacientes nuevos. La gráfica se acumula y termina en ese número.
  El objetivo es un tercio de lo que se factura por paciente, la regla que ya estaba en el código, y su ayuda lo
  explica.
- **Cómo se comprobó:** mayo completo dice $220.00 en la tarjeta y al final de la gráfica. Del 1 al 20, $330.00.

### 7.3 Avisos falsos
- **Qué veía la persona:** "Adquisición en declive, -100%" en un mes con 30 pacientes nuevos. CAC $0.00 "Excelente" sin
  que llegara nadie. "Crítico, no es sostenible" sin haber gastado. "Conversión 100%, leads a pacientes" sin leads.
- **Causa:** se comparaba el último día con el primero, los días futuros contaban como cero y la falta de un dato se
  convertía en 0.
- **Qué cambió:** toda la pestaña cuenta hasta hoy. El crecimiento compara dos mitades iguales del periodo, solo con
  días, semanas y meses completos, y con menos de cuatro dice N/D. Si el costo por paciente va arriba del objetivo y
  quedan días, la tarjeta dice que todavía pueden llegar pacientes. Lo que no se puede calcular dice N/D y qué falta
  para calcularlo, sin etiqueta ni consejo. La conversión solo sale cuando hay prospectos registrados, porque sin ellos
  el servidor manda otra cuenta, los pacientes atendidos entre todos los registrados.
- **Cómo se comprobó:** con un paciente nuevo al día, el 4 de mayo dice N/D y el 9, 0.0% y Estable. Pasar de tres al día
  a uno sigue diciendo En declive, -66.7%. Sin gasto, sin pacientes y sin prospectos, cada tarjeta dice N/D y qué falta.

### 7.4 El pronóstico hundía la línea de pacientes reales
- **Qué veía la persona:** en Todo el tiempo la línea real caía a 0 en los meses que son pronóstico, con el mismo color.
- **Causa:** el servidor manda cero en esos meses y la gráfica lo pintaba.
- **Qué cambió:** la línea real termina en el mes actual y el pronóstico tiene su color y su lugar en la leyenda.
- **Cómo se comprobó:** con seis meses reales y dos de pronóstico, la línea real termina en junio y la leyenda dice
  Pacientes reales y Proyección.

### 7.5 ROI por campaña
- **Qué veía la persona:** en el teléfono quedaban 58 px para la barra y el globo se salía de la pantalla. Los nombres
  largos se encimaban. Si todas perdían, la barra no partía de cero. Una campaña con 150% de ROI salía como "Requiere
  optimización", y una que perdió todo como "Mejor canal".
- **Causa:** márgenes fijos de 190 px, el eje sin cero y dos recuadros que siempre nombraban a la primera y a la última.
- **Qué cambió:** la barra usa el ancho de la tarjeta, el eje incluye el cero y los recuadros salen cuando hay dos
  campañas que comparar. La de mayor ROI va en verde solo si ganó, y la de menor en ámbar solo si perdió.
- **Cómo se comprobó:** con una campaña, con tres que pierden y con nueve de nombre largo y siete cifras, a 360 y a
  1280.

### 7.6 Montos encimados y frases cortadas
- **Qué veía la persona:** a 1024 "$2,633.33" salía de su tarjeta, en la tableta los tres montos del CAC se tapaban y
  las frases terminaban en "Cada...".
- **Causa:** cinco columnas a un ancho donde el menú ya ocupa 256 px, y textos cortados a dos líneas.
- **Qué cambió:** las columnas dependen del espacio que hay y las frases salen completas.
- **Cómo se comprobó:** a 768, 1024 y 1280 ningún monto toca a otro y las frases salen completas.

### 7.7 Una cita futura ya contaba como paciente nuevo
- **Qué veía la persona:** el 20 de mayo, con $3,000.00 de publicidad, un paciente atendido y dos citas para el 28 y el
  29, el panel decía 3 pacientes nuevos y un CAC de $1,000.00.
- **Causa:** el panel pedía el mes completo, y el servidor toma la fecha de la primera cita aunque no haya llegado.
- **Qué cambió:** las tarjetas, la tabla y las gráficas de Marketing se piden hasta hoy, igual que los pacientes nuevos
  del resumen. La fecha límite está en `panel/panel-period.ts`, con pruebas.
- **Cómo se comprobó:** el 20 de mayo las cuatro consultas de Marketing y la de pacientes terminan ese día, aunque el
  mes siga abierto.

### 7.8 Archivar una campaña borraba sus resultados
- **Qué veía la persona:** mayo tenía una campaña con $3,000.00 de gasto y $7,500.00 de ingresos. Al archivarla, el mes
  decía que no hubo campañas y ofrecía crear la primera.
- **Causa:** la consulta deja fuera las archivadas si no se piden, y el panel no las pedía.
- **Qué cambió:** las archivadas siguen en los meses donde gastaron o trajeron a alguien, con la etiqueta Completada. El
  botón de crear la primera solo sale en una clínica que nunca tuvo una. En la gráfica cada campaña dice su plataforma,
  para distinguir dos que se llaman igual.
- **Cómo se comprobó:** la campaña archivada sigue en mayo con su gasto y sus ingresos, y una vacía no estorba.

### 7.9 Textos que no decían lo que pasó
- **Qué veía la persona:** la ayuda del LTV hablaba de todo el tiempo que alguien es paciente, y el número es solo del
  periodo. En una clínica sin campañas, una tarjeta decía "No hay campañas en el período seleccionado" y la de al lado
  "Aún no tienes campañas".
- **Causa:** la ayuda no seguía a la cuenta del servidor, y una de las tarjetas no distinguía entre nunca y ahora.
- **Qué cambió:** la ayuda dice de qué historia sale el número. Las dos tarjetas dicen lo mismo en una clínica que nunca
  tuvo campañas.
- **Cómo se comprobó:** con mayo y con la lista de campañas vacía, a 360 y a 1280.

### 7.10 La línea punteada de Tendencias de Adquisición no tenía nombre, y en Todo el tiempo no salía
- **Qué veía la persona:** una línea gris a media gráfica sin nada que dijera qué era.
- **Causa:** la leyenda no la incluía. La versión original sí decía Promedio. Además, un periodo que corta un mes puede
  promediar más que todos sus puntos, y la línea quedaba arriba del eje.
- **Qué cambió:** la leyenda la nombra cuando hay pacientes nuevos, y el eje crece hasta el promedio.
- **Cómo se comprobó:** la línea y el número de abajo coinciden, 1.0 por semana en Este año y 31.0 por mes en Todo el
  tiempo. Sin pacientes nuevos no salen ni la línea ni su nombre.

### 7.11 Un mes con costo entre dos sin costo no se dibujaba
- **Qué veía la persona:** en la gráfica del costo por paciente, nada en ese mes, aunque al tocarlo decía "CAC $500.00".
- **Causa:** la línea une meses seguidos, y uno solo no forma línea.
- **Qué cambió:** ese mes lleva su punto.
- **Cómo se comprobó:** en Todo el tiempo, donde solo mayo tiene costo, sale su punto a la altura de $330.00, en claro y
  oscuro. Con costo en dos meses seguidos sale la línea y ningún punto.

### 7.12 "En declive, -100%" con un solo paciente nuevo
- **Qué veía la persona:** una clínica con un paciente nuevo el 12 de mayo leía "En declive, -100%, revisa tu estrategia
  de marketing". Con publicidad pagada y nada facturado todavía, "Crítico, 0.0x".
- **Causa:** no se miraba cuántos pacientes había, y un valor por paciente que aún no se conoce contaba como cero.
- **Qué cambió:** con menos de cinco pacientes nuevos no hay porcentaje ni consejo, y su ayuda lo dice. La relación
  entre valor y costo sale cuando ya hay algo facturado.
- **Cómo se comprobó:** con tres, dos y cuatro pacientes nuevos la tasa dice N/D, sin etiqueta ni consejo, y con cinco
  vuelve a salir. Sin nada facturado la relación entre valor y costo dice N/D y explica cuándo se calcula. En mayo dice
  7.6x.

### 7.13 Los nombres de las campañas perdían parte de su primera letra
- **Qué veía la persona:** en la gráfica de ROI, "Blanqueamiento" y "Campaña única" empezaban cortados, en todos los
  tamaños de pantalla.
- **Causa:** el nombre se cortaba a 14 letras, midieran lo que midieran.
- **Qué cambió:** se corta donde ya no cabe, y el nombre completo está en el globo y en la lista de abajo.
- **Cómo se comprobó:** de 320 a 1280, en los dos idiomas, ningún nombre pierde una letra. Los largos terminan en puntos
  suspensivos y el globo los dice completos.

### 7.14 Sin gasto de publicidad, un aviso tapaba el nombre de la campaña
- **Qué veía la persona:** del 10 al 12 de mayo, "Sin gasto ligado a campañas en el período" encima del nombre de la
  campaña. Al tocarla, el mismo aviso tapaba sus ingresos y sus pacientes.
- **Causa:** el aviso se ponía encima de una gráfica que no tenía ninguna barra que dibujar.
- **Qué cambió:** el aviso sale en lugar de la gráfica. Los pacientes siguen en la lista de abajo y los ingresos en la
  tabla de arriba.
- **Cómo se comprobó:** con esas fechas, a 360 y a 1280, se leen el aviso, el nombre de la campaña, sus 3 pacientes y
  sus $5,500.00. En mayo sale la gráfica.

## 8. Punto de equilibrio

### 8.1 "¡Meta Alcanzada!" con $0.00 de $0.00
- **Qué veía la persona:** una clínica sin costos capturados recibía felicitaciones. Con 100% de costo variable también.
- **Causa:** se tomaba como cumplida cualquier meta sin brecha, y con meta cero nunca hay brecha.
- **Qué cambió:** sin costos dice que faltan y lleva a capturarlos. Si todo lo que se cobra se va en materiales, dice
  que ningún monto alcanza y que se revisen los precios. El panel da el mismo motivo en todas sus tarjetas.
- **Cómo se comprobó:** sin costos el punto de equilibrio dice N/D y hay un enlace para registrarlos. Con 100% de costo
  variable lo explica y no felicita.

### 8.2 El último día del mes borraba los ingresos
- **Qué veía la persona:** desde las 6 de la tarde del 31, $0.00 de ingresos.
- **Causa:** el mes lo decidía el reloj del servidor, que ya iba en el día siguiente.
- **Qué cambió:** la pantalla manda las fechas del mes de la clínica.
- **Cómo se comprobó:** el 31 de mayo a las 8 de la noche dice $77,750.00.

### 8.3 Dos metas distintas en dos pantallas
- **Qué veía la persona:** $120,000.00 en el panel y $90,092.30 aquí.
- **Causa:** esta pantalla no leía la meta guardada.
- **Qué cambió:** las dos usan la misma cuenta para la meta y para los días, `panel/break-even.ts`.
- **Cómo se comprobó:** con una meta de $100,000.00 y $25,000.00 cobrados en 9 días, las dos dicen 27 días. Con
  $4,000.00 el primer día, 24 en las dos.

### 8.4 El simulador
- **Qué veía la persona:** después de Aplicar nada decía que los números eran una simulación, y en el teléfono parecía
  que no había pasado nada. Dejar un campo vacío valía 0% sin avisar. Aplicar sin tocar nada movía el punto de
  equilibrio. Cerrado, el teclado entraba en seis controles invisibles. Con letra grande desaparecían los botones. Enter
  no hacía nada.
- **Causa:** la simulación pisaba los números reales, los campos redondeaban a un decimal y el panel cerrado solo era
  transparente.
- **Qué cambió:** un aviso fijo dice que es una simulación y trae el botón para regresar. Al aplicar sale el resultado.
  Un campo vacío avisa. Lo que no se toca conserva su valor exacto. Cerrado sale del teclado, y abierto mide lo que
  necesita.
- **Cómo se comprobó:** con 50% de costo variable, 10% de margen y 20 días salen $97,600.00, una meta de $107,360.00 y
  $5,368.00 por día, igual que a mano. El botón regresa a $75,076.92 y $90,092.30. También con campos vacíos, sin tocar
  nada, solo con el teclado y con la letra 25% más grande.

### 8.5 "Al ritmo actual necesitas 26 días" sin un solo cobro
- **Qué veía la persona:** días calculados con un ritmo que no existe, y con 5 días de trabajo al mes "solo quedan 9".
- **Causa:** sin ingresos se usaba el ritmo ideal, y simular no volvía a contar los días.
- **Qué cambió:** sin cobros dice cuánto hace falta por día. Al simular se cuentan los días de ese escenario.
- **Cómo se comprobó:** sin cobros dice $10,010.26 por cada día laboral que queda. Con 5 días de trabajo al mes dice que
  solo quedan 2.

### 8.6 Una meta menor al punto de equilibrio sin explicación
- **Qué veía la persona:** "Meta manual activa: $30,000.00" junto a un objetivo de $51,046.03.
- **Causa:** la cuenta sube la meta y la pantalla no lo decía.
- **Qué cambió:** explica que esa meta no cubre los costos y que por eso usa el punto de equilibrio.
- **Cómo se comprobó:** con una meta de $30,000.00 explica que no cubre los costos y usa $75,076.92.

### 8.7 En el teléfono
- **Qué veía la persona:** textos fuera de su botón, "65" en lugar de "65.0%" a 320, "Faltan 1 días", y sin permiso una
  franja pegada a los bordes y sin título.
- **Causa:** botones de alto fijo, renglones sin salto, plurales fijos y un aviso que reemplazaba toda la página.
- **Qué cambió:** todo se acomoda desde 320, los plurales están bien y el título se queda.
- **Cómo se comprobó:** a 320 con siete cifras nada se corta ni se sale. Con uno dice "Falta 1 día".

### 8.8 El signo de pesos fijo en el margen
- **Qué veía la persona:** una clínica en soles leía "Por cada $100 de ingresos, $65".
- **Causa:** el signo estaba escrito dentro del texto.
- **Qué cambió:** el texto lleva la moneda de la clínica.
- **Cómo se comprobó:** en soles dice "Por cada S/ 100.00 de ingresos, S/ 65.00", en el panel y en Punto de Equilibrio.

### 8.9 La nota del costo variable no seguía la simulación
- **Qué veía la persona:** al simular 40% de costo variable, la tarjeta decía 40.0% y su nota seguía hablando del 35.0%.
- **Causa:** la nota explica el costo real de la clínica, no el que se está probando.
- **Qué cambió:** la nota se quita mientras se prueba otro costo, y regresa al restablecer.
- **Cómo se comprobó:** con 20% de costo variable la nota se quita, y al restablecer la pantalla dice exactamente lo
  mismo que al principio, en los dos idiomas y con los dos botones que restablecen.

### 8.10 El campo con error quedaba escondido
- **Qué veía la persona:** en el teléfono, después de escribir 45 días de trabajo y tocar Aplicar, no se veía qué estaba
  mal.
- **Causa:** el navegador llevaba al campo y lo dejaba justo debajo del encabezado fijo.
- **Qué cambió:** el campo termina a la mitad de la pantalla, con su mensaje a la vista.
- **Cómo se comprobó:** con cada campo mal, con dos y con los cuatro, a 320, a 390 y con el teléfono acostado, el campo
  y su mensaje quedan completos a la vista. Con varios mal va al primero.

### 8.11 El texto de "Restablecer a Valores Base" se salía de su botón
- **Qué veía la persona:** entre 411 y 424 px de ancho en español, y entre 375 y 405 en inglés, tres renglones que
  pasaban el borde del botón.
- **Causa:** dos botones de alto fijo compartían un renglón donde no cabían.
- **Qué cambió:** en el teléfono van uno debajo del otro.
- **Cómo se comprobó:** de 320 a 1280, en los dos idiomas, el texto queda dentro con 22 px libres en el caso más justo.
  Con la letra al 130% toma dos renglones y el botón crece.

## 9. Velocidad

### 9.1 El panel pedía todo de las cuatro pestañas
- **Qué veía la persona:** en un teléfono con red lenta, primero un ingreso falso de $0.00 y 7.4 segundos hasta ver el
  verdadero. Cada cambio de mes volvía a pedir todo.
- **Causa:** `app/page.tsx` tenía 893 líneas y al abrir cargaba los datos y las gráficas de las cuatro pestañas. La
  lista de clínicas se pedía 8 veces, y los costos fijos, los activos y el horario, 3 veces cada uno.
- **Qué cambió:** cada pestaña pide lo suyo cuando se abre y cada dato se pide una vez. El código de las gráficas baja
  mientras se lee la sesión, que es cuando la red está libre, y mientras llega su lugar ya tiene el tamaño final. Si el
  código de una pestaña no se puede bajar, la pestaña lo dice y deja reintentar, sin tirar la app
  (`panel/LazyPiece.tsx`). `app/page.tsx` quedó en 140 líneas. El código que se baja antes de pintar pasó de 437 a 308
  kB.
- **Cómo se comprobó:** con red lenta, tres veces cada versión.

| Al abrir | Antes | Ahora |
|---|---|---|
| Primera pintura | 4.6 s | 4.0 s |
| Ingreso del mes a la vista | 7.4 s | 6.4 s |
| Gráficas dibujadas | 7.5 s | 6.8 s |
| Todo listo | 8.4 s | 6.8 s |
| Peticiones | 46 | 23 |
| Peticiones al cambiar de mes | 25 a 30 | 10 a 11 |
| Clínica nueva y vacía, todo listo | 8.4 s | 7.1 s |

Los primeros cuatro segundos se van en bajar el código común de la app y en leer la sesión, que son de otras zonas.
La medida se repitió con el código final y está en la sección 14.
Punto de equilibrio tarda lo mismo que antes, 6.3 segundos.

### 9.2 /reports tardaba en llegar al panel
- **Qué veía la persona:** con red lenta, el título del panel tardaba 5.9 segundos y el ingreso 8.2.
- **Causa:** la redirección se hacía en el navegador, después de bajar el código de una pantalla que no se usa.
- **Qué cambió:** la hace el servidor, sin pasar por la pantalla de carga.
- **Cómo se comprobó:** el título sale a los 4.7 segundos y el ingreso a los 6.9.

### 9.3 La página brincaba
- **Qué veía la persona:** en el teléfono, al pasar de Resumen a otra pestaña, los filtros bajaban de dos renglones a
  uno y las pestañas subían 40 px, justo bajo el dedo. Al cargar, la tarjeta de la meta empujaba 40 px las tarjetas de
  abajo.
- **Causa:** el resumen tiene tres filtros y las demás pestañas uno. El hueco de la meta era más bajo que la tarjeta.
- **Qué cambió:** las demás pestañas guardan la altura que tenían los filtros en el resumen, y el hueco de la meta mide
  lo mismo que la tarjeta.
- **Cómo se comprobó:** de 320 a 768 las pestañas se quedan en el mismo lugar, también con una agrupación elegida, y al
  cargar no se mueve nada de esta zona. En una clínica sin costos fijos la tarjeta de la meta es más alta en el teléfono
  y todavía empuja 36 px, una sola vez.

## 10. Permisos

### 10.1 Cada parte del panel pide el permiso de sus números
- **Qué veía la persona:** alguien con permiso para ver costos y sin permiso para ver finanzas entraba al panel y
  encontraba todas las tarjetas en $0.00.
- **Causa:** para entrar bastaba uno de cinco permisos, y cada consulta pide el suyo.
- **Qué cambió:** `panel/use-panel-access.ts` enseña cada parte a quien puede leer sus números. A nadie se le abre nada
  que el servidor no le diera ya.
- **Cómo se comprobó:** se abrió cada pantalla con distintas combinaciones de permisos, 149 comprobaciones. Lo revisó
  otro agente, sin cambios pedidos.

### 10.2 Mercadotecnia le ofrecía crear la primera plataforma a quien no tiene permiso
- **Qué veía la persona:** alguien con acceso de solo lectura abría `/marketing` y leía "No se encontraron plataformas,
  agrega tu primera plataforma", con dos avisos de error, en una clínica que tiene ocho.
- **Causa:** la pantalla no miraba el permiso, y el rechazo del servidor se leía como una lista vacía.
- **Qué cambió:** pide el mismo permiso que sus listas y, sin él, lo dice. También espera a saber qué clínica es antes
  de pedirlas. Mientras llega la lista todavía puede leerse "No se encontraron plataformas" por un instante. Ese texto
  vive en `app/settings/marketing/MarketingSettingsClient.tsx`, y la rama de ajustes ya lo corrigió.
- **Cómo se comprobó:** sin el permiso, `/marketing` conserva su título y dice que no tiene acceso, sin avisos de error.
  Con él, enseña sus ocho plataformas.

## 11. Errores que están en archivos de otra zona

Ninguno de estos archivos se tocó. La lista de esta zona llegó a 62 puntos. El 24 de diciembre se compararon con el
código de las otras seis ramas y casi todos ya están corregidos ahí, así que se arreglan solos al juntarlas. Entre
ellos: guardar la meta borraba los días de trabajo de la clínica, la app cambiaba sola de clínica, Mercadotecnia borraba
sin preguntar, los avisos de error nunca aparecían y el botón del menú quedaba fuera de la pantalla en teléfonos de 360.

Aquí queda lo que ninguna rama corrige todavía y lo que hay que cuidar al juntarlas. Los archivos se cuentan desde
`apps/dental`.

### Siguen abiertos

**1. El aviso de insumos por agotarse no cuenta igual que la pantalla de Insumos.**
- Cómo se repite: un insumo con 5 piezas y sin mínimo guardado. Insumos lo marca como bajo y el panel no avisa.
- Dónde: `app/api/dashboard/supplies/route.ts:26` usa 0 cuando no hay mínimo. En la rama de costos, Insumos usa 10
  (`app/supplies/components/supply-row.ts:4`).
- Cambio: usar en la ruta el mismo `DEFAULT_MIN_STOCK`.

**2. El ROI promedio sale inflado cuando un servicio no tiene costo capturado.**
- Cómo se repite: dos servicios, uno sin costo. El promedio dice 1067% y el único ROI de la lista es 400%.
- Dónde: en la rama de cálculo, `lib/calc/service-roi.ts:228-234` divide la ganancia de todos entre el costo de algunos.
- Cambio: sumar solo los servicios con costo.

**3. Fuera del panel se siguen escribiendo pesos para una clínica en otra moneda.**
- Dónde: `lib/format.ts:8-23`, y `formatCompactCurrency` y `formatChartAxis` en `lib/money.ts`.
- Cambio: tomar la moneda de la clínica, como hace `components/dashboard/panel/PanelCurrency.tsx`.

**4. Con el teléfono acostado, el calendario del filtro queda muy apretado.**
- Cómo se repite: a 844x390, abrir el filtro de fechas. Sale la versión de computadora.
- Dónde: `components/ui/date-range-picker.tsx` solo mira el ancho. La rama de piezas ya dejó a la vista el botón
  Aplicar.
- Cambio: usar la versión de teléfono también cuando el alto es menor de 480 px.

**5. Quien puede ver el punto de equilibrio pero no los ajustes se queda sin la meta del mes.**
- Dónde: `app/api/settings/time/route.ts` pide `settings.view`, y de ahí salen la meta y los días de trabajo.
- Cambio: que esa lectura acepte también `break_even.view`. Es un cambio de permisos, así que lleva su revisión.

**6. Una prueba de punta a punta quedó vieja.** `cypress/e2e/stage/19-reports-dashboard-oracles.cy.ts:223-237` espera 30
pacientes entre 31 días. La ruta divide entre los 26 días laborales.

**7. Textos sin uso.** En `messages/en-overrides.json` quedan 32 textos en español que solo existen ahí. Ninguna
pantalla los usa. Se pueden borrar.

**8. El filtro dice "Desglosar por" después de elegir Quincena.**
- Cómo se repite: en Resumen, elegir Quincena en los botones de la gráfica y mirar el filtro de arriba.
- Dónde: `components/ui/smart-filters.tsx:410-418`. En la rama de piezas, `components/ui/filter-controls.tsx:301`.
- Cambio: sumar `biweek` a la lista. El texto ya existe.

**9. Con el teclado, a 768 px o menos, abrir el filtro de fechas deja el foco en la página de atrás.**
- Cómo se repite: a 390, abrir el filtro con Enter y usar Tab. Recorre 24 controles que están detrás.
- Dónde: `components/ui/drawer.tsx`. La librería solo mueve el foco si se le pide.
- Cambio: pasar `autoFocus` en `Drawer`.

**10. Al imprimir, la barra de arriba del teléfono tapa números desde la segunda hoja.**
- Cómo se repite: imprimir el panel en carta. Tapa "$90,092.30". Las leyendas también pierden sus puntos de color.
- Dónde: `components/layouts/MobileHeader.tsx:24`.
- Cambio: ponerle a la barra, al menú de abajo y al botón flotante la clase `no-print`, que ya existe en
  `app/globals.css:122`, y `print-color-adjust: exact` a los puntos.

**11. Después de "Limpiar todo" el teclado pierde su lugar.** El botón desaparece y el foco regresa al inicio de la
página. Está en `components/ui/smart-filters.tsx:146-156`. Cambio: pasar el foco al primer filtro.

**12. La depreciación no resta el valor de rescate de un activo.** Está en
`app/api/analytics/profit-analysis/route.ts:149`. Ese valor solo existe en los datos de prueba, porque ninguna pantalla
lo pide.

**13. Nombres fijos en rutas que hoy ninguna pantalla pide.** "Servicio sin nombre" y "Unknown", en
`app/api/dashboard/charts/services`, `app/api/analytics/services/top`, `app/api/analytics/treatments/frequency`,
`app/api/analytics/patients/stats` y `app/api/analytics/expenses`.

**14. En modo claro, lo que se selecciona deja de leerse.** Queda blanco sobre azul muy claro, con un contraste de 1.27.
- Cómo se repite: en Punto de Equilibrio, tocar el campo de días de trabajo. El campo selecciona su número y el número
  desaparece. Pasa en cualquier texto de la app al seleccionarlo.
- Dónde: `app/globals.css:33`.
- Cambio: `text-foreground` en lugar de `text-primary-foreground`.

### Ya corregidos en otra rama, solo hay que verlos al juntar

- Un centavo de diferencia entre Desglose de Ganancias y Planeado vs Real, según el periodo.
- Comparar con el año pasado alrededor de un 29 de febrero.
- El botón flotante de Lara sobre la flecha de Actividad Reciente y la de Simular Escenarios.
- Textos cortados en los filtros, y la X de los diálogos de 16 px con su nombre en inglés.
- Con la app en inglés, quince títulos de Punto de Equilibrio en español. Vienen de `messages/en-overrides.json`.
- "1 campañas activas" en `/marketing`, y la clave `expenses.expenses.title` a la vista en `/expenses`.
- Los domingos "Esta semana", y el día 30 de un mes de 30 días "Este mes", pasan a llamarse "Ingresos del período".
- Al crear un espacio de trabajo nuevo no se guardaban los permisos de su dueña, y toda la app le decía "Acceso
  Denegado" (`app/api/workspaces/route.ts:171`, corregido en la rama de ajustes).
- Ajustes abría siempre el primer espacio de trabajo. Desde el aviso de un espacio sin clínicas, la clínica nueva podía
  quedar en el otro.
- Crear una clínica en Ajustes no le avisaba al resto de la app. El panel de esta rama vuelve a preguntar por su cuenta.

### Al juntar las ramas

- **Todo el tiempo.** Cuenta los días y los costos desde 2020 hasta que la ruta de ingresos de la rama de cálculo mande
  desde qué día hay datos. Mientras tanto dice "0.0/día" y "-99%", y al juntarlas se corrige solo.
- **Este año.** Llega hasta hoy en esta rama y hasta el 31 de diciembre en la de piezas. El panel lo va a tratar como un
  periodo en curso.
- **Quincenas.** La ruta de la rama de cálculo ya no manda las que quedan fuera del periodo. Entonces la etiqueta sale
  con el formato de la ruta y no con el del panel (`panel/chart-points.ts`).
- **Dos avisos para la misma falla.** La rama de plataforma enseña "Algunos datos no se pudieron cargar" además del
  aviso de cada bloque del panel.
- **Textos de Ajustes.** Las ramas de piezas y de ajustes cambiaron los mismos 52 textos de `messages/es.json`. Conviene
  la de ajustes, que los escribió para esas pantallas.
- **Textos de esta zona que chocan con la de cálculo.** Son once llaves en `messages/es.json` y `messages/en.json`, con
  los mismos datos adentro, así que cualquiera de las dos versiones funciona. Conviene la de esta rama en
  `equilibrium.summary` (`gapBadge`, `gapBadgeAtRisk`, `daysLabel`, `atRiskWarning`), en
  `dashboardComponents.breakEvenProgress` (`projection`, `suggestion.message`) y en las fórmulas de `avgTicket` y
  `patientsNeeded`. En `reports.advanced.revenuePredictions.insufficientData` conviene decir "meses completos con
  ingresos", que es lo que cuenta la ruta nueva.
- **Hooks sin uso.** Con el panel nuevo, ninguna pantalla llama a `hooks/use-dashboard.ts` ni al hook de
  `hooks/use-equilibrium.ts`.
- **Actividad reciente.** La ruta de cálculo ya manda los títulos traducidos. Sobran `TITLE_KEYS` en
  `components/dashboard/RecentActivity.tsx` y las llaves `recentActivity.titles`.
- **Lara y el panel darían dos capacidades.** En el mes en curso, Lara divide entre todos los días laborales del mes
  (`lib/ai/snapshot/overview.ts`, rama de Lara) y el panel entre los que ya pasaron (`app/api/reports/summary/route.ts`,
  rama de cálculo). El día 10 Lara diría mucho menos.
- **Lo planeado en Todo el tiempo daría dos montos.** Gastos lo cuenta hasta hoy (`app/api/expenses/plan-period.ts`,
  rama de costos) y el panel hasta el fin del mes en curso (`lib/calc/period.ts`, rama de cálculo).
- **Días de trabajo.** Una migración vieja puso lunes a sábado a todas las clínicas. La rama de costos ignora esa semana
  si nadie la eligió (`app/api/settings/time/time-settings-record.ts`) y la de cálculo la usa
  (`lib/calc/time-settings.ts`). Con 20 días escritos, mayo tendría 20 en la meta y 26 en la capacidad.
- **Horas por día.** La ayuda dice de 1 a 16 en la rama de piezas y la de costos acepta hasta 24.
- **Paciente nuevo.** En la rama de pacientes, la primera visita sale del primer tratamiento completado o de la fecha
  escrita. En la de cálculo, de la primera cita sin cancelar hasta hoy. El filtro de Pacientes y la tarjeta Nuevos
  pueden no coincidir.
- **Hoy.** La rama de cálculo usa la fecha de Ciudad de México, y el selector de fechas y este panel la del aparato.
  Solo se nota cerca de la medianoche en otra zona horaria.

## 12. Decisiones para Ismael

Son números o comportamientos que se pueden defender de dos maneras. La app quedó funcionando con lo que dice "Hoy". Los
ejemplos son inventados.

La zona de cálculo preguntó algunas de estas mismas cosas en su documento, `2026-12-23-debug-calculo.md`, y recomienda
lo mismo. Basta contestar una vez:

- Las 1 y 2 de aquí son su 9, la 17 es su 10 y la 18 es su 3.
- Su 6 habla de dos tarjetas de ROI por campaña con reglas distintas. En esta rama las dos ya enseñan los mismos
  números, los de la tabla. Queda por decidir si una campaña cuenta a todos sus pacientes o solo a los nuevos del
  periodo.
- Su 11 habla de una meta menor al punto de equilibrio. En esta rama las dos pantallas usan el punto de equilibrio y
  explican por qué.
- Su 12, la conversión sin prospectos, ya dice N/D aquí. Su 13, los insumos bajos, es la 12 de esta lista.

### Las que más cambian lo que ve la doctora

**1. ¿Contra qué se compara un periodo que va a la mitad?**
Es jueves y la doctora compara esta semana con la pasada. Lleva 6 pacientes en cuatro días. La semana pasada tuvo 4 en
esos cuatro días y 7 en total.
- a) Contra los mismos días: sube 50%.
- b) Contra la semana completa: baja 14%, en rojo, aunque va mejor.
- Hoy: b). **Recomiendo a)**. El cambio es en `hooks/use-date-filter.ts`, que es de otra zona.

**2. ¿El presupuesto se compara completo o hasta el día de hoy?**
El presupuesto del mes es de $46,800. Es día 10 y se han gastado $9,400.
- a) Contra el mes completo: "$37,400 menos de lo planeado", que es normal porque faltan veinte días.
- b) Contra lo que tocaba hasta el día 10, $15,600: "$6,200 menos de lo planeado", que sí dice algo.
- Hoy: a), con un texto que aclara que es el presupuesto de todo el periodo. **Recomiendo b)**, siempre que las rentas
  que se pagan de golpe el día 1 no asusten.

**3. ¿Cuánto vale un paciente?**
Una paciente pagó $800 en enero y $6,000 en mayo. La tarjeta LTV quiere decir cuánto deja un paciente mientras lo es.
- a) Con toda su historia: $6,800, sin importar el filtro de fechas.
- b) Solo con el periodo elegido: en mayo dice $6,000 y en enero $800.
- Hoy: b), y la ayuda lo explica. **Recomiendo a)**. También mueve la relación LTV/CAC y el costo objetivo por paciente.

**4. ¿Qué se hace con la publicidad que no se ligó a una campaña?**
Se gastaron $6,000 en una campaña de Facebook y $3,000 en volantes, capturados sin campaña.
- a) Mostrarlos aparte: "Sin campaña: $3,000".
- b) Repartirlos entre las campañas según sus pacientes.
- Hoy: la tabla no los enseña, y el costo por paciente nuevo sí los cuenta. **Recomiendo a)**, porque repartirlos hace
  que una campaña gratis aparezca con gasto.

**5. ¿Cuánto debe costar como máximo un paciente nuevo?**
La app usa un tercio de lo que factura por paciente. Si cada uno deja $3,000, el objetivo es $1,000.
- a) Dejar esa regla. b) Que la clínica escriba su propio objetivo. c) Quitar el objetivo.
- Falta decidir desde cuándo avisar. Hoy avisa desde 1% arriba, y un documento viejo del proyecto habla de 10%.
- **Recomiendo a)** con aviso desde 10%.

**6. ¿Qué ve al entrar alguien que no puede ver el dinero?**
La asistente entra y todas las cuentas llegan al panel.
- a) Mandarla a Tratamientos, que es donde trabaja.
- b) Un panel con lo que sí puede ver, por ejemplo 30 pacientes y 31 tratamientos.
- Hoy: un aviso de permiso y las tarjetas tapadas con asteriscos. **Recomiendo a)**, porque es la pantalla que necesita.

### Las menores

**7. Desglose de servicios: cobrado o facturado.** Una resina de $1,250 que se pagó a la mitad suma $625 o $1,250. Hoy
dice lo cobrado, igual que Ingresos. **Recomiendo dejarlo.**

**8. Ingreso por paciente: cobrado o facturado.** Hoy es lo facturado, y su etiqueta lo dice. **Recomiendo cobrado**,
para que cuadre con Ingresos. El cambio es en `lib/analytics.ts`.

**9. Menú de categorías del desglose de servicios.** No cambiaba nada, porque el servidor no mandaba la categoría de
cada servicio, y se quitó. Los botones Cobrado, Ganancia y Cantidad, que tampoco hacían nada, ahora sí funcionan. La
zona de cálculo ya hizo que el servidor mande la categoría, así que al juntar las ramas el menú se puede regresar.
**Recomiendo dejarlo fuera por ahora**, porque la tarjeta ya enseña cada servicio por su nombre.

**10. Pacientes necesarios en un periodo terminado.** Hoy dice cuántos por día habrían hecho falta en ese periodo, con
un decimal. La otra opción es esconder la tarjeta. **Recomiendo dejarlo**, porque sirve para comparar con los que sí
llegaron.

**11. Limpiar todo.** Hoy regresa a Este mes, que es como abre el panel. La otra opción es Todo el tiempo, que es lo que
hace la X del mismo filtro. **Recomiendo Este mes en los dos.**

**12. Aviso de insumos por agotarse.** Una clínica que no lleva inventario tiene todo en cero. Hoy no se le avisa. La
otra opción es avisar siempre. **Recomiendo dejarlo.**

**13. ROI Total de las campañas.** Facebook costó $6,000 y trajo $12,000. Los volantes no costaron y trajeron $8,000.
Con todas da 233%, solo con las que costaron da 100%. Hoy suma todas. **Recomiendo solo las que costaron.**

**14. Desde cuándo una campaña es un problema.** Hoy se marca en ámbar solo si perdió dinero. Otras partes de la app
usan 50% y 100%.
**Recomiendo dejarlo en pérdida.**

**15. Crecimiento de pacientes nuevos.** Hoy compara la segunda mitad del periodo con la primera, y pide al menos cinco
pacientes nuevos para no alarmar por uno. La otra opción es contra el periodo anterior completo. **Recomiendo el periodo
anterior** cuando exista esa consulta.

**16. Categorías de servicios.** La app los separa por ganancia y cantidad, no por ROI, y con dos o tres servicios casi
todos salen Estrella. Un servicio con un solo tratamiento dice Bajo volumen en la lista por ganancia y Estrella en la
matriz. **Recomiendo no clasificar con menos de cinco ventas** y decir que hay pocos datos.

**17. Capacidad.** Hoy se mide contra las 8 horas de la jornada. La clínica ya captura que 75% de ese tiempo es
productivo. Con 1 hora 12 minutos de trabajo al día da 15% o 20%. **Recomiendo contra el tiempo productivo**, porque es
el que usa el costo por minuto.

**18. Cuándo se vuelve nuevo un paciente.** En mayo se atendió a una persona y otras dos no llegaron a su primera cita,
que se quedó en Pendiente. Se gastaron $3,000 en publicidad. Contando la fecha de la cita son 3 nuevos y cada uno costó
$1,000. Contando solo citas completadas es 1 y costó $3,000. Hoy cuenta la fecha, y el panel deja fuera las que aún no
llegan. **Recomiendo contar solo las completadas**, porque es el dinero que de verdad trajo a alguien.

**19. ¿Hoy cuenta como día trabajado desde la mañana?** Son las 9 del día 11. Entraron $50,000 en nueve días y hoy
todavía no llega nadie. Contando hoy son $5,000 por día. Sin contarlo son $5,556, y la meta se alcanza un día antes. Hoy
cuenta desde la mañana. La zona de cálculo lo cuenta desde el primer tratamiento, y al juntar las ramas manda su regla.
**Recomiendo la de cálculo.**

Siguen abiertas las dos que ya estaban en `tasks/2026-12-23-convex-only-gaps.md`: si un pago parcial cuenta como ingreso
del mes y si el promedio de pacientes por día divide entre todos los días del mes.

### Ideas que no se hicieron

- Cambiar de clínica tocando su nombre en el encabezado. La rama de ajustes ya regresó el botón por renglón en Ajustes.
- Recordar el periodo y la pestaña al volver atrás o recargar.
- Un bloque de primeros pasos para la clínica vacía.
- Con menos de diez tratamientos, "Pacientes necesarios" usa el precio promedio de los servicios. Un servicio caro que
  casi no se hace lo sube mucho. Se podría pesar cada precio por las veces que se hizo.
- En la barra de abajo del teléfono, que hoy no está puesta, Reportes abre lo mismo que Inicio.

## 13. Para después

Son detalles que se vieron y se dejaron. Ninguno pierde datos ni calcula mal un monto.

- Un ROAS de 3.996 se escribe "4.0x" y se clasifica como menor de 4. Pasa igual con la relación entre valor y costo por
  paciente. La clasificación está en `lib/calc/marketing.ts:138`, de la zona de cálculo.
- Una respuesta lenta de insumos detiene la meta y las cuatro tarjetas de arriba. Se hizo a propósito, para que el aviso
  de insumos no empuje los números al aparecer. Se podría esperar solo un tiempo corto.
- Con la letra del teléfono al 130%, "Semana" se encima 7 px sobre "Quincena" a 320, y se salen "Oportunidades", "Por
  Tratamiento" y "Tratamientos Totales".
- Los porcentajes y promedios se escriben con punto decimal también en una clínica con otro formato de números. En
  México no se nota. Son los que usan `toFixed` en esta zona.
- Con 400 días agrupados por día, las flechas del teclado llegan a 343 puntos de la gráfica. Es un límite de la
  librería.
- Una clínica con costos y sin horario usa 20 días laborales al mes sin decir que es un supuesto
  (`panel/break-even.ts:58`).
- Varias campañas que empiezan con las mismas palabras se leen igual en el eje de su gráfica. El nombre completo está en
  el globo y en la lista de abajo.
- Los porcentajes enteros de las rebanadas a veces suman 99 o 101.
- Las cantidades grandes de pacientes y tratamientos no llevan separador de miles.
- Una clínica en otra moneda lee "$1" y "peso" en los ejemplos de las ayudas.
- Si falla `/api/services`, las listas de Pacientes y Capacidad dicen "Servicio" y un código en lugar del nombre.
- El texto de las pestañas sin elegir tiene un contraste de 4.40 y el rojo de los errores 3.76, y lo recomendado es 4.5.
  Vienen del tema de toda la app.
- A 360, la gráfica de ROI no enseña todas las marcas de su eje.
- A 320 con pesos colombianos y la letra al 130%, el monto de cada servicio en Rentabilidad pasa 5 px el borde de su
  tarjeta.
- A 320 con la letra al 130%, en Marketing: el signo de ayuda de Tasa de crecimiento queda sobre la P de "Promedio por
  día", los montos de ocho cifras bajan a 10.8 px y, con pesos colombianos, uno de nueve cifras pierde medio dígito en
  el globo de la gráfica de ROI. En Resumen, el globo de Ingresos vs Gastos sale hasta 19 px de la pantalla algunos
  días.
- Al imprimir el panel puede salir una última hoja vacía. Con los datos de prueba pasó de 3 a 4 hojas, porque el
  desglose de ganancias tiene más renglones. Conviene verlo junto con la barra de arriba, el punto 10 de la sección 11.
- Si a alguien se le negó el permiso cuando todavía no tenía clínica y la crea en menos de dos segundos, ve el aviso
  rojo. Reintentar lo arregla.

## 14. Cómo quedó comprobado

Los cinco usos se hicieron dos veces, con la app de antes y con la final. Las dos compiladas para producción, con la
misma clínica inventada y el reloj en el 20 de mayo de 2026.

### Los cinco usos

**1. Abrir el panel en un teléfono de 360 con red lenta y saber cómo va el mes.** Tres veces cada versión. Se anota la
medida de en medio.

| Al abrir | Antes | Ahora |
|---|---|---|
| Ingreso del mes a la vista | 5.7 s | 4.3 s |
| Meta del mes a la vista | 5.7 s | 4.6 s |
| Todo listo | 5.7 s | 4.9 s |
| Peticiones | 48 | 23 |

Antes, en dos de las tres veces salieron montos en $0.00 antes de los verdaderos. Ahora en ninguna. Se lee que el mes va
en 86%, con $77,750.00 de $90,092.30, y "Bien encaminado". Los segundos son menores que en 9.1, que se midió en otro
momento. La comparación vale dentro de cada medida.

**2. Cambiar del mes a un rango propio y volver.** Del 10 al 14 de mayo, las dos versiones dicen $8,500.00 de ingresos,
$1,500.00 de gastos, 5 pacientes y $7,000.00 de ganancia real. "Pacientes necesarios" pedía 4 por día y ahora dice 0.9
por día laboral, con el precio promedio que usa escrito abajo. Los nombres de dos servicios se salían del recuadro de su
gráfica y ahora no se sale nada. Al volver a Este mes, la pantalla dice exactamente lo mismo que al principio.

**3. Comparar dos periodos en reportes e imprimir.** `/reports` abre el panel. En mayo contra abril, que está vacío, las
tarjetas no decían nada y ahora dicen "Sin datos del período anterior para comparar". La semana del 18 al 24 contra la
anterior da $32,500.00 de ingresos, +209.5%. Pacientes atendidos pasó de 7 a 3, porque ya no cuenta las cuatro citas que
todavía no llegan. No hay botón de exportar ni de imprimir, y no se agregó. Al imprimir desde el navegador salen todas
las tarjetas, con la barra de arriba encima desde la segunda hoja, igual que antes.

**4. Mover los controles del simulador y regresarlos.** Con 20 días, 50% de costo variable y 10% de colchón, el punto de
equilibrio da $97,600.00, la meta $107,360.00 y cada día $5,368.00. Son los mismos números que antes, y coinciden con la
cuenta a mano. Ahora la pantalla avisa "Estás viendo una simulación", con un botón para regresar. Al regresarlos dice
exactamente lo mismo que al principio.

**5. Entrar con una clínica sin ningún dato.** Se creó una segunda clínica, como lo hace Ajustes. Antes decía "Vas bien
encaminado", "Estás en punto de equilibrio", "¡Meta Alcanzada!" con $0.00 de $0.00, "Crítico" en Marketing y dos frases
en inglés. Ahora pide registrar los costos fijos, con su botón. Lo que no se puede calcular dice N/D y cada gráfica
vacía lo explica.

### Las pantallas lado a lado

Se compararon las capturas de antes y de ahora de las cuatro pestañas del panel, Mercadotecnia y Punto de Equilibrio, a
360 y a 1280 en modo claro y a 360 en modo oscuro. No hubo errores en la consola del navegador.

Con la letra normal del teléfono se midieron también 154 combinaciones de pantalla, tamaño e idioma, sin nada fuera de
lugar. Con los montos multiplicados por 100, en siete anchos, ninguno se partió ni se salió de su tarjeta. Lo que pasa
con la letra al 130% está en la sección 13.

### Pruebas automáticas con el código final

- Las de esta zona: 261 en 38 archivos, todas pasan.
- Tipos: 187 errores, los mismos que ya trae `main`. Ninguno está en esta zona.
- Textos: 5169 llaves en cada idioma, sin faltantes.
- Las pruebas de toda la app las corre quien junte las ramas.

### Lo que no se pudo comprobar

- Teléfonos de verdad, Safari, el teclado en pantalla y lectores de pantalla. Todo se vio en Chrome, con el tamaño y la
  velocidad de un teléfono.
- El cambio de horario en una clínica de Madrid o de Tijuana.
- Cambiar de periodo cinco veces seguidas con respuestas que llegan en desorden.
- Montos de siete cifras a 320 en modo oscuro, los pronósticos con el teléfono acostado y las ayudas a 1920.
- Cambiar de espacio de trabajo con el panel abierto, y que se publique una versión nueva mientras alguien lo usa.

## 15. Archivos, riesgos y cómo regresar

- **Archivos:** `app/page.tsx`, `app/reports`, `app/marketing`, `app/equilibrium` y `components/dashboard`, con las
  piezas nuevas en `components/dashboard/panel`. De los compartidos, solo `messages/es.json`, `messages/en.json` y
  `messages/reports.*.json`.
- **Datos:** ningún dato guardado se reescribió. Solo cambió cómo se guarda la meta del mes, en `b14ef1f7` y `fac75257`.
- **Convex:** no hay nada que desplegar.
- **Riesgo principal:** `messages/es.json` y `messages/en.json` los tocan varias ramas. Los choques que se vieron están
  en "Al juntar las ramas".
- **Para regresar algo:** cada corrección va en su commit y se quita con `git revert`. Las primeras pueden chocar con
  las que vinieron después. Ninguna cambió lo guardado, así que quitarla no deja datos a medias.
