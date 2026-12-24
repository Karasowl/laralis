# Panel, reportes, marketing y punto de equilibrio: errores corregidos

**Zona**: panel (`app/page.tsx`, `app/reports`, `app/marketing`, `app/equilibrium`, `components/dashboard`)
**Rama**: `claude/ismael-cloud-rules-yz1zlb`
**Versión**: la pone quien junte las ocho ramas de esta tanda.

## Contexto

Ismael pidió revisar toda la app usándola, como la doctora, hasta que deje de tener errores. Esta es la parte del
panel. Cada error se repitió primero en la app con la clínica ficticia de mayo de 2026 y se arregló después. Los
números de los ejemplos salen de esa clínica inventada.

Palabras que se repiten abajo:

- **Punto de equilibrio**: lo que hay que cobrar en el mes para cubrir todos los costos. En la clínica de prueba son
  $75,076.92.
- **Meta sugerida**: el punto de equilibrio más un colchón de 20%. Son $90,092.30.
- **CAC**: lo que cuesta en publicidad cada paciente nuevo.
- **ROAS**: pesos que regresan por cada peso de publicidad.
- **Red lenta**: la app abierta con el procesador cuatro veces más lento y la velocidad de un 4G malo.

## 1. Números del resumen

### 1.1 Un periodo sin cobros enseñaba el dinero de otros días
- **Qué veía la persona:** el lunes 1 de junio, la tarjeta Ingresos de esta semana decía $5,750.00 con 0 pacientes. En
  Mes pasado, abril, decía $2,500.00 que en realidad eran del 1 de mayo.
- **Causa:** `hooks/use-dashboard.ts` tomaba un cero como una falla, bajaba todos los tratamientos de la clínica y
  volvía a sumar con otras fechas.
- **Qué cambió:** el panel ya no usa ese hook. Pide cada número una vez y un cero es un cero.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-1).

### 1.2 "Pacientes necesarios" pedía 2743 pacientes por día
- **Qué veía la persona:** en Todo el tiempo decía 2743 por día, en abril 181 y en la semana pasada 7. Con menos de
  cinco tratamientos usaba un precio de $500 sin avisar.
- **Causa:** en un periodo terminado no quedan días, y la pantalla repartía todo lo que faltó en un solo día.
- **Qué cambió:** un periodo terminado reparte su punto de equilibrio entre sus días laborales. El que sigue en curso
  reparte lo que falta entre los días que quedan. Con menos de diez tratamientos usa el precio promedio de los servicios
  de la clínica y la tarjeta lo dice, que es la regla de `docs/AI-KNOWLEDGE-GAPS.md` y la que ya usa Lara. La cuenta vive
  en `panel/monthly-goal.ts` con pruebas.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-6).

### 1.3 El mismo ingreso con dos valores a la vez
- **Qué veía la persona:** a los cinco minutos el panel se actualizaba a medias. Ingresos decía $84,250.00 y la meta, los
  cobros y la ganancia seguían con $77,750.00.
- **Causa:** solo uno de los cinco grupos de datos se volvía a pedir.
- **Qué cambió:** todos los datos de la pestaña se actualizan juntos, en silencio.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-5).

### 1.4 Números de un periodo bajo la etiqueta de otro
- **Qué veía la persona:** al elegir Este año y enseguida Hoy, el filtro decía Hoy y la tarjeta $77,750.00, que es el mes.
- **Causa:** se pintaba la respuesta que llegara al final, aunque fuera de un periodo que ya no estaba elegido.
- **Qué cambió:** `panel/use-panel-query.ts` descarta la respuesta de un periodo que ya se dejó.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-4).

### 1.5 El filtro cambiaba solo las fechas elegidas
- **Qué veía la persona:** marcaba del 14 al 20 de mayo y el panel enseñaba del 18 al 24. Limpiar todo la llevaba a Todo
  el tiempo y desaparecía la meta. Una tableta abierta de un día para otro seguía en ayer.
- **Causa:** la página adivinaba un atajo a partir de las fechas, traducía una fecha vacía como Todo el tiempo y
  calculaba "hoy" una sola vez.
- **Qué cambió:** las fechas elegidas se usan tal cual, Limpiar todo regresa a Este mes y el día se vuelve a mirar a
  medianoche y al regresar a la pestaña. Rentabilidad, Pacientes y Marketing solo enseñan el filtro de fechas, porque
  los otros dos no cambiaban nada ahí.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-20).

### 1.6 Comparar con un periodo vacío no decía nada
- **Qué veía la persona:** elegía comparar con el periodo anterior y las tarjetas quedaban iguales, sin explicación.
- **Causa:** `ComparisonIndicator` no pintaba nada cuando el periodo anterior era cero.
- **Qué cambió:** cada tarjeta dice que no hay datos con qué comparar.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-19).

### 1.7 Planeado vs Real no sumaba y aconsejaba gastar a mitad de mes
- **Qué veía la persona:** los renglones sumaban $44,000.00 y arriba decía $46,800.00. El día 10 del mes ya felicitaba por
  gastar menos y aconsejaba reinvertir.
- **Causa:** la lista se cortaba en cinco categorías sin avisar, y el consejo salía aunque el mes no hubiera terminado.
- **Qué cambió:** las categorías que no caben se juntan en un último renglón, así la suma cuadra. El consejo de reinvertir
  sale cuando el periodo terminó. Mientras tanto la tarjeta dice que el presupuesto es de todo el periodo.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-12).

### 1.8 Felicitaciones sin un solo cobro
- **Qué veía la persona:** en una clínica nueva, "Vas bien encaminado" y "Estás en punto de equilibrio", con todo en cero.
- **Causa:** cero contra cero se tomaba como bien.
- **Qué cambió:** sin movimientos la tarjeta lo dice, y los márgenes solo salen cuando hubo ingresos.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-27).

### 1.9 El aviso de insumos por agotarse nunca salía
- **Qué veía la persona:** nada, aunque hubiera insumos en cero.
- **Causa:** el panel buscaba el dato en un lugar distinto al que usa el servidor para mandarlo.
- **Qué cambió:** el aviso lee el dato correcto y dice cuántos artículos son.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-17).

### 1.10 Ayudas que explicaban otra cuenta
- **Qué veía la persona:** la ayuda de Ticket promedio decía ingresos entre tratamientos y el número salía de lo facturado
  entre los completados, $2,633.33. La de pacientes decía días del periodo y dividía entre días laborales.
- **Causa:** textos que no seguían a la fórmula del servidor.
- **Qué cambió:** cada ayuda dice la cuenta que se hace, con sus números.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-15).

## 2. Cargar, fallar y estar vacío se veían igual

### 2.1 Ceros antes de los datos
- **Qué veía la persona:** al abrir, entre uno y tres segundos de $0.00 en todo. En Punto de Equilibrio, además, "¡Meta
  Alcanzada!". En Marketing, "Crítico" y "Crea tu primera campaña". En Rentabilidad, "no hay tratamientos".
- **Causa:** mientras no se sabía qué clínica era, los hooks decían que ya habían terminado de cargar.
- **Qué cambió:** hay bloques grises del tamaño final hasta tener el dato.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-23).

### 2.2 Una falla se convertía en un número inventado
- **Qué veía la persona:** si fallaba o tardaba más de 8 segundos la consulta de costos fijos, "Meta alcanzada 100%" con una
  meta de $3,692.30. Si fallaba la de gastos, Gastos $0.00. Si fallaba la de campañas, "Aún no tienes campañas". Ningún
  aviso, y el botón Reintentar solo repetía una de las consultas.
- **Causa:** los hooks compartidos convierten una falla en un dato vacío, y el panel lo leía como cero.
- **Qué cambió:** el panel usa `panel/use-panel-query.ts`, que distingue cargando, falló y vacío. Una falla enseña un aviso
  con Reintentar en su lugar y nunca un número calculado con lo que falta. Si se cae todo, sale un solo aviso.
- **Cómo se comprobó:** pendiente de repetir en la app (NUM-2).

### 2.3 Cada cambio de filtro borraba la pestaña
- **Qué veía la persona:** todo se volvía gris, la página brincaba y se cerraban las secciones abiertas. Lo mismo pasaba
  solo cada cinco minutos, y si estaba escribiendo la meta la perdía.
- **Causa:** cinco cargas compartían un solo interruptor que cambiaba toda la pestaña por el esqueleto.
- **Qué cambió:** cada bloque espera por su cuenta y con su altura final, así que la página se queda donde estaba. Al cambiar
  de Día a Semana o Mes, la gráfica anterior se queda dibujada hasta que llega la nueva. La actualización automática no toca
  nada de lo que la persona está haciendo.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-10).

### 2.4 "Acceso denegado" a la dueña por una falla de internet
- **Qué veía la persona:** si se caía la consulta de permisos, la app le negaba el panel a la dueña de la clínica. Si se caía la
  de su sesión, el panel se quedaba en ceros o cargando para siempre.
- **Causa:** una consulta fallida se leía como un "no", y la de la sesión no avisaba a nadie.
- **Qué cambió:** esas fallas enseñan el aviso con Reintentar.
- **Cómo se comprobó:** pendiente de repetir en la app (ACCESO).

## 3. Meta mensual

### 3.1 La meta guardada no se veía
- **Qué veía la persona:** guardaba $150,000, salía el aviso de éxito y la tarjeta seguía en 86% de $90,092.30.
- **Causa:** la tarjeta y la página tenían cada una su copia de los ajustes, y solo se actualizaba una.
- **Qué cambió:** hay una sola copia. La tarjeta cambia al guardar.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-1).

### 3.2 Prometía llegar en 3 días cuando faltaban 27
- **Qué veía la persona:** con una meta propia de $200,000, "alcanzarás la meta en 3 días".
- **Causa:** los días se contaban contra la meta sugerida y no contra la que la persona escribió.
- **Qué cambió:** se cuentan contra la meta vigente y al ritmo real. Si no alcanza, lo dice.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-2).

### 3.3 Llamaba punto de equilibrio a una cifra 20% más alta
- **Qué veía la persona:** "Para equilibrio $12,342.30", cuando ya lo había pasado por $2,673.08.
- **Causa:** la tarjeta solo recibía la meta sugerida y la usaba con los dos nombres.
- **Qué cambió:** recibe las dos cifras y cada una lleva su nombre.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-3).

### 3.4 Una meta más baja que la sugerida se guardaba y no hacía nada
- **Qué veía la persona:** guardaba $80,000 y la tarjeta seguía en $90,092.30, con la etiqueta Calculada.
- **Causa:** siempre se tomaba la mayor de las dos.
- **Qué cambió:** se respeta mientras cubra el punto de equilibrio, que es la regla de `tasks/issues/ISSUE-015-monthly-goal-config.md`.
  Si no lo cubre, el diálogo lo avisa antes de guardar y la tarjeta explica que por eso usa el punto de equilibrio.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-4).

### 3.5 Un texto mal escrito borraba la meta
- **Qué veía la persona:** con letras en el campo, "Meta actualizada correctamente" y la meta quedaba borrada.
- **Causa:** un texto que no es número se convertía en cero.
- **Qué cambió:** `panel/goal-amount.ts` solo acepta un monto. Con cualquier otra cosa el diálogo avisa y no guarda.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-5).

### 3.6 Un doble toque la guardaba dos veces
- **Qué veía la persona:** con internet lento el botón seguía diciendo Guardar, y un segundo toque mandaba otro guardado.
- **Causa:** el botón miraba si se estaba leyendo, no si se estaba guardando.
- **Qué cambió:** dice Guardando y no acepta otro toque hasta terminar. Sale un solo aviso.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-7).

### 3.7 Detalles del diálogo
- **Qué veía la persona:** lo cancelado reaparecía al abrir otra vez, Enter no guardaba, la rueda del ratón cambiaba el monto
  y al cerrar se perdía el lugar del teclado.
- **Causa:** el campo solo se llenaba una vez, era de tipo número y no estaba dentro de un formulario.
- **Qué cambió:** al abrir enseña la meta guardada, Enter guarda, la rueda no hace nada y el foco vuelve al lápiz.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-9).

### 3.8 En el teléfono casi no había barra
- **Qué veía la persona:** a 360 la barra medía 80 px y a 320 medía 40. La etiqueta Meta manual se salía de la tarjeta.
- **Causa:** la barra compartía renglón con los montos.
- **Qué cambió:** en pantallas angostas los montos van en su propio renglón y la etiqueta baja de línea.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-23).

## 4. Gráficas del resumen

### 4.1 Ingresos vs Gastos dejaba un tercio de su tarjeta vacío y no decía qué color era cada cosa
- **Qué veía la persona:** un dibujo de 200 px dentro de una caja de 300, dos áreas sin leyenda y botones de 24 px de alto.
- **Causa:** el alto estaba fijo y la leyenda no estaba puesta.
- **Qué cambió:** el dibujo llena su caja, tiene leyenda y los botones miden 44 px al tacto. Si el periodo no tiene
  movimientos, lo dice. Los cambios de Día, Semana y Mes solo vuelven a pedir esta gráfica.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-15).

### 4.2 Desglose de servicios no servía con más de ocho servicios
- **Qué veía la persona:** a 360 el pastel bajaba a 50 px, los porcentajes se encimaban, los colores se repetían y la leyenda
  decía "Rehabilit..." dos veces. Un servicio con la mitad de los cobros ocupaba un tercio del pastel. Tocar una rebanada, o
  el porcentaje que lleva encima, no abría su detalle. Con el ratón la tarjeta crecía 122 px.
- **Causa:** la leyenda vivía dentro del mismo alto que el pastel, cada rebanada tenía un tamaño mínimo que le quitaba lugar a
  las grandes, y pasar el ratón y tocar compartían el mismo estado.
- **Qué cambió:** el pastel tiene su propio espacio y sus proporciones son las reales. Los servicios que no caben se juntan en
  un renglón que dice cuántos son, los nombres van completos y un toque deja abierto el detalle sin mover la página.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-8).

### 4.3 "Facturación" sumaba lo cobrado, y con todo en cero salía "NaN%"
- **Qué veía la persona:** Facturación de Resina $33,750.00, cuando lo facturado son $35,000.00.
- **Causa:** el servidor suma lo cobrado y el botón le ponía otro nombre. El porcentaje dividía entre cero.
- **Qué cambió:** la tarjeta dice que es lo cobrado por cada servicio. Sin cobros enseña un texto. Los botones Ganancia, Cantidad y el menú de
  categorías no cambiaban nada, porque el servidor no manda esos datos, y se quitaron.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-11).

### 4.4 Actividad reciente no se abría sin ratón
- **Qué veía la persona:** con el teclado no recibía el foco.
- **Causa:** el clic estaba en un bloque que no es un botón.
- **Qué cambió:** el encabezado es un botón, dice si está abierto y mide 44 px.
- **Cómo se comprobó:** pendiente de repetir en la app (IN-26).

### 4.5 Las ayudas no se abrían con el dedo
- **Qué veía la persona:** en el teléfono, ninguna de las 9 ayudas del resumen, las 4 de Marketing ni las 4 de Punto de
  Equilibrio se podía leer. Varias salían cortadas por el borde de su tarjeta.
- **Causa:** el globo compartido solo responde al ratón y se dibuja dentro de la tarjeta.
- **Qué cambió:** `panel/HelpTip.tsx` se abre con un toque, con el teclado o con el ratón, y siempre cabe en la pantalla.
- **Cómo se comprobó:** pendiente de repetir en la app (MK-22).

### 4.6 Pesos y euros en la misma pantalla
- **Qué veía la persona:** con la clínica en euros, unas tarjetas en euros y otras en pesos.
- **Causa:** cerca de veinte archivos usaban una función que siempre escribe pesos.
- **Qué cambió:** toda la zona usa la moneda de la clínica.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-21).

### 4.7 Textos que casi no se leían
- **Qué veía la persona:** blanco sobre verde claro, gris sobre gris en modo oscuro y rojo sobre rosa, con contrastes de 1.04
  a 3.7 cuando el mínimo para leer es 4.5.
- **Causa:** cada archivo escogía su tono, casi siempre sin versión para el modo oscuro.
- **Qué cambió:** `panel/tones.ts` tiene un solo juego de tonos para los dos modos.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-19).

### 4.8 Con el teclado no se podía leer el monto de cada día
- **Qué veía la persona:** ninguna gráfica recibía el foco, y el monto de cada día no está escrito en otro lugar.
- **Causa:** la librería de gráficas sabe moverse con las flechas, pero esa opción estaba apagada.
- **Qué cambió:** Ingresos vs Gastos, Tendencias de Adquisición y Evolución del CAC reciben el foco y las flechas pasan de un día
  al siguiente. `panel/KeyboardChart.tsx` cuida que un toque no regrese el globo al primer día, y que el globo se quite al salir.
- **Cómo se comprobó:** pendiente de repetir en la app (RS-35).

### 4.9 Montos fuera de su tarjeta a 1024 y en teléfonos angostos
- **Qué veía la persona:** a 1024, "$10,900.00" salía de su tarjeta y en Punto de Equilibrio "$15,015.38 (20.0%)" la cruzaba. A 320
  los montos de Desglose de Ganancias salían 10 px, y con siete cifras la meta quedaba escrita sobre Días trabajados.
- **Causa:** el menú lateral aparece justo a 1024 y se queda con 256 px, y en ese mismo ancho se pasaba a cuatro columnas. En el
  teléfono los renglones no podían partirse.
- **Qué cambió:** las cuatro columnas empiezan a 1280. En el teléfono, el monto que no cabe baja completo a su propio renglón.
- **Cómo se comprobó:** pendiente de repetir en la app (RS-16).

## 5. Rentabilidad

### 5.1 Un servicio que pierde dinero salía como "Estrella, ¡Mantener!"
- **Qué veía la persona:** la pérdida en verde y dentro de los más rentables.
- **Causa:** el servidor clasifica por la mitad de la lista, así que con pocos servicios el que pierde también puede quedar
  arriba, y la pantalla lo pintaba tal cual.
- **Qué cambió:** en pantalla, lo que no gana va siempre a Revisar, en rojo y fuera de los más rentables.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-12).

### 5.2 "Si duplicas ventas" calculaba siempre dos ventas más
- **Qué veía la persona:** con 4 ventas, duplicar sumaba la ganancia de 2.
- **Causa:** el dos estaba escrito en la cuenta.
- **Qué cambió:** duplicar suma otra vez la ganancia que el servicio ya tuvo, y el año sigue los días que ya pasaron del periodo. Con
  menos de siete días no se calcula el año, porque un buen día por 365 no es un pronóstico.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-1).

### 5.3 Etiquetas que decían otra cosa
- **Qué veía la persona:** "Alto potencial" con todos los servicios y su ganancia promedio. Un ROI de 500% "debajo de lo
  esperado" junto a otro de 481% Estrella. "1 ventas".
- **Causa:** el texto no correspondía al dato que trae el servidor.
- **Qué cambió:** cada etiqueta dice lo que mide, y el motivo es el verdadero, la ganancia por venta.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-11).

### 5.4 Tarjetas en blanco y barras siempre llenas
- **Qué veía la persona:** subpestañas vacías sin explicación, y tres ROI distintos con la barra igual de llena.
- **Causa:** no había texto para la lista vacía y la barra se cortaba en 100.
- **Qué cambió:** cada lista vacía dice por qué, y las barras se comparan entre sí.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-19).

### 5.5 Etiquetas que se borraban al pasar el ratón
- **Qué veía la persona:** con el ratón encima, la etiqueta del ROI cambiaba a un fondo oscuro con letra oscura.
- **Causa:** el tipo de etiqueta usado trae su propio color para el ratón.
- **Qué cambió:** usan el tipo de solo contorno, que no cambia.
- **Cómo se comprobó:** pendiente de repetir en la app (RATON).

### 5.6 En el teléfono
- **Qué veía la persona:** cuatro iconos sin nombre, nombres cortados que hacían iguales a dos servicios, y el ROI partido en
  dos líneas.
- **Causa:** el nombre se escondía bajo 640 px y los renglones no podían bajar de línea.
- **Qué cambió:** las cuatro subpestañas llevan nombre, los servicios se leen completos y el ROI cabe en una línea.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-20).

## 6. Pacientes y capacidad

### 6.1 Capacidad explicada con otra medida
- **Qué veía la persona:** "Horas trabajadas 1h 12m" en un mes con 31 horas, y una recomendación que no decía que era por día.
- **Causa:** el dato es un promedio diario y el texto no lo decía.
- **Qué cambió:** los textos dicen por día y las horas salen completas.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-16).

### 6.2 Un periodo sin pacientes daba porcentajes y consejos
- **Qué veía la persona:** "Sin repetición: 100%" y "Podrías atender 0 pacientes más" sin un solo paciente.
- **Causa:** el complemento de cero se pintaba como dato.
- **Qué cambió:** la tarjeta dice que no hubo pacientes.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-18).

### 6.3 Textos ilegibles o encimados
- **Qué veía la persona:** el porcentaje de capacidad verde sobre azul, el nombre del servicio en declive invisible en modo
  oscuro, y montos fuera de su tarjeta a 320.
- **Causa:** tonos sin versión oscura y renglones que no bajaban de línea.
- **Qué cambió:** mismos tonos que el resto y renglones que se acomodan.
- **Cómo se comprobó:** pendiente de repetir en la app (RC-14).

## 7. Marketing

### 7.1 El ROAS contaba los ingresos de toda la clínica
- **Qué veía la persona:** 12.0x en la tarjeta y, abajo, ingresos y gasto que dan 9.5x. Una campaña que perdió todo decía
  ROAS 3.8x, Bueno.
- **Causa:** la página mandaba el ingreso total de la clínica como si viniera de las campañas.
- **Qué cambió:** usa el dinero de las propias campañas, el mismo de la tabla. La regla escrita está en
  `docs/qa/numeric-oracles.md`.
- **Cómo se comprobó:** pendiente de repetir en la app (MK-1).

### 7.2 El mismo CAC con cuatro valores
- **Qué veía la persona:** $220.00 en la tarjeta, $0.00 actual, $235.71 objetivo y $212.90 promedio.
- **Causa:** se promediaban los días, también los vacíos y los que no han llegado, y el objetivo era otro promedio de la
  misma clínica.
- **Qué cambió:** hay un CAC del periodo, gasto entre pacientes nuevos. La gráfica se acumula y termina en ese número. El
  objetivo es un tercio de lo que se factura por paciente, la regla que ya estaba en el código, y su ayuda lo explica.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-1).

### 7.3 Avisos falsos
- **Qué veía la persona:** "Adquisición en declive, -100%" en un mes con 30 pacientes nuevos. CAC $0.00 "Excelente" sin que
  llegara nadie. "Crítico, no es sostenible" sin haber gastado. "Conversión 100%, leads a pacientes" sin leads.
- **Causa:** los días futuros contaban como cero y la falta de un dato se convertía en 0.
- **Qué cambió:** toda la pestaña cuenta hasta hoy. El crecimiento compara dos mitades iguales del
  periodo. Lo que no se puede calcular dice N/D y qué falta para calcularlo, sin etiqueta ni consejo. La conversión solo
  sale cuando hay prospectos registrados, porque sin ellos el servidor manda otra cuenta, los pacientes atendidos entre
  todos los registrados.
- **Cómo se comprobó:** pendiente de repetir en la app (MK-4).

### 7.4 El pronóstico hundía la línea de pacientes reales
- **Qué veía la persona:** en Todo el tiempo la línea real caía a 0 en los meses que son pronóstico, con el mismo color.
- **Causa:** el servidor manda cero en esos meses y la gráfica lo pintaba.
- **Qué cambió:** la línea real termina en el mes actual y el pronóstico tiene su color y su lugar en la leyenda.
- **Cómo se comprobó:** pendiente de repetir en la app (MK-14).

### 7.5 ROI por campaña
- **Qué veía la persona:** en el teléfono quedaban 58 px para la barra y el globo se salía de la pantalla. Los nombres largos
  se encimaban. Si todas perdían, la barra no partía de cero. Una campaña con 150% de ROI salía como "Requiere
  optimización", y una que perdió todo como "Mejor canal".
- **Causa:** márgenes fijos de 190 px, el eje sin cero y dos recuadros que siempre nombraban a la primera y a la última.
- **Qué cambió:** la barra usa el ancho de la tarjeta, el eje incluye el cero y los recuadros salen cuando hay dos campañas que
  comparar. La de mayor ROI va en verde solo si ganó, y la de menor en ámbar solo si perdió.
- **Cómo se comprobó:** pendiente de repetir en la app (GR-7).

### 7.6 Montos encimados y frases cortadas
- **Qué veía la persona:** a 1024 "$2,633.33" salía de su tarjeta, en la tableta los tres montos del CAC se tapaban y las
  frases terminaban en "Cada...".
- **Causa:** cinco columnas a un ancho donde el menú ya ocupa 256 px, y textos cortados a dos líneas.
- **Qué cambió:** las columnas dependen del espacio que hay y las frases salen completas.
- **Cómo se comprobó:** pendiente de repetir en la app (MK-17).

### 7.7 Una cita futura ya contaba como paciente nuevo
- **Qué veía la persona:** el 20 de mayo, con $3,000.00 de publicidad, un paciente atendido y dos citas para el 28 y el 29, el panel
  decía 3 pacientes nuevos y un CAC de $1,000.00.
- **Causa:** el panel pedía el mes completo, y el servidor toma la fecha de la primera cita aunque no haya llegado.
- **Qué cambió:** las tarjetas, la tabla y las gráficas de Marketing se piden hasta hoy, igual que los pacientes nuevos del resumen.
  La fecha límite está en `panel/panel-period.ts`, con pruebas.
- **Cómo se comprobó:** pendiente de repetir en la app (MV-5).

### 7.8 Archivar una campaña borraba sus resultados
- **Qué veía la persona:** mayo tenía una campaña con $3,000.00 de gasto y $7,500.00 de ingresos. Al archivarla, el mes decía que no
  hubo campañas y ofrecía crear la primera.
- **Causa:** la consulta deja fuera las archivadas si no se piden, y el panel no las pedía.
- **Qué cambió:** las archivadas siguen en los meses donde gastaron o trajeron a alguien, con la etiqueta Completada. El botón de crear
  la primera solo sale en una clínica que nunca tuvo una. En la gráfica cada campaña dice su plataforma, para distinguir dos que
  se llaman igual.
- **Cómo se comprobó:** pendiente de repetir en la app (MV-3).

## 8. Punto de equilibrio

### 8.1 "¡Meta Alcanzada!" con $0.00 de $0.00
- **Qué veía la persona:** una clínica sin costos capturados recibía felicitaciones. Con 100% de costo variable también.
- **Causa:** se tomaba como cumplida cualquier meta sin brecha, y con meta cero nunca hay brecha.
- **Qué cambió:** sin costos dice que faltan y lleva a capturarlos. Si todo lo que se cobra se va en materiales, dice que el
  punto de equilibrio no se alcanza.
- **Cómo se comprobó:** pendiente de repetir en la app (EQ-4).

### 8.2 El último día del mes borraba los ingresos
- **Qué veía la persona:** desde las 6 de la tarde del 31, $0.00 de ingresos.
- **Causa:** el mes lo decidía el reloj del servidor, que ya iba en el día siguiente.
- **Qué cambió:** la pantalla manda las fechas del mes de la clínica.
- **Cómo se comprobó:** pendiente de repetir en la app (EQ-6).

### 8.3 Dos metas distintas en dos pantallas
- **Qué veía la persona:** $120,000.00 en el panel y $90,092.30 aquí.
- **Causa:** esta pantalla no leía la meta guardada.
- **Qué cambió:** las dos usan la misma cuenta, `panel/break-even.ts`.
- **Cómo se comprobó:** pendiente de repetir en la app (EQ-7).

### 8.4 El simulador
- **Qué veía la persona:** después de Aplicar nada decía que los números eran una simulación, y en el teléfono parecía que no
  había pasado nada. Dejar un campo vacío valía 0% sin avisar. Aplicar sin tocar nada movía el punto de equilibrio.
  Cerrado, el teclado entraba en seis controles invisibles. Con letra grande desaparecían los botones. Enter no hacía nada.
- **Causa:** la simulación pisaba los números reales, los campos redondeaban a un decimal y el panel cerrado solo era
  transparente.
- **Qué cambió:** un aviso fijo dice que es una simulación y trae el botón para regresar. Al aplicar sale el resultado. Un
  campo vacío avisa. Lo que no se toca conserva su valor exacto. Cerrado sale del teclado, y abierto mide lo que necesita.
- **Cómo se comprobó:** pendiente de repetir en la app (EQ-8).

### 8.5 "Al ritmo actual necesitas 26 días" sin un solo cobro
- **Qué veía la persona:** días calculados con un ritmo que no existe, y con 5 días de trabajo al mes "solo quedan 9".
- **Causa:** sin ingresos se usaba el ritmo ideal, y simular no volvía a contar los días.
- **Qué cambió:** sin cobros dice cuánto hace falta por día. Al simular se cuentan los días de ese escenario.
- **Cómo se comprobó:** pendiente de repetir en la app (EQ-15).

### 8.6 Una meta menor al punto de equilibrio sin explicación
- **Qué veía la persona:** "Meta manual activa: $30,000.00" junto a un objetivo de $51,046.03.
- **Causa:** la cuenta sube la meta y la pantalla no lo decía.
- **Qué cambió:** explica que esa meta no cubre los costos y que por eso usa el punto de equilibrio.
- **Cómo se comprobó:** pendiente de repetir en la app (EQ-14).

### 8.7 En el teléfono
- **Qué veía la persona:** textos fuera de su botón, "65" en lugar de "65.0%" a 320, "Faltan 1 días", y sin permiso una franja
  pegada a los bordes y sin título.
- **Causa:** botones de alto fijo, renglones sin salto, plurales fijos y un aviso que reemplazaba toda la página.
- **Qué cambió:** todo se acomoda desde 320, los plurales están bien y el título se queda.
- **Cómo se comprobó:** pendiente de repetir en la app (EQ-21).

## 9. Velocidad

### 9.1 El panel pedía todo de las cuatro pestañas
- **Qué veía la persona:** en un teléfono con red lenta, (pendiente de medir: segundos) hasta ver los ingresos del mes.
- **Causa:** `app/page.tsx` tenía 893 líneas y cargaba al abrir los datos y las gráficas de las cuatro pestañas. La lista de
  clínicas se pedía 14 veces, los permisos 4 y los costos fijos 4.
- **Qué cambió:** cada pestaña pide lo suyo cuando se abre, cada dato se pide una vez y las gráficas se bajan después de los
  números, en un hueco del tamaño final. `app/page.tsx` quedó en 122 líneas. El código que se baja al abrir pasó de 437 a 307 kB.
- **Cómo se comprobó:** pendiente de repetir en la app (VELOCIDAD).

### 9.2 /reports se quedaba en blanco
- **Qué veía la persona:** de medio segundo a siete segundos de pantalla vacía antes de llegar al panel.
- **Causa:** la redirección se hacía en el navegador, después de bajar todo el código.
- **Qué cambió:** la hace el servidor, sin pasar por la pantalla de carga.
- **Cómo se comprobó:** pendiente de repetir en la app (MK-33).

### 9.3 Las pestañas brincaban en el teléfono
- **Qué veía la persona:** al pasar de Resumen a otra pestaña, los filtros bajaban de dos renglones a uno y las pestañas subían
  40 px, justo bajo el dedo.
- **Causa:** el resumen tiene tres filtros y las demás pestañas uno.
- **Qué cambió:** en el teléfono los filtros guardan siempre el lugar de dos renglones.
- **Cómo se comprobó:** pendiente de repetir en la app (BRINCO).

## 10. Permisos

### 10.1 Cada parte del panel pide el permiso de sus números
- **Qué veía la persona:** alguien con permiso para ver costos y sin permiso para ver finanzas entraba al panel y encontraba
  todas las tarjetas en $0.00.
- **Causa:** para entrar bastaba uno de cinco permisos, y cada consulta pide el suyo.
- **Qué cambió:** `panel/use-panel-access.ts` enseña cada parte a quien puede leer sus números. A nadie se le abre nada que el
  servidor no le diera ya.
- **Cómo se comprobó:** pendiente de repetir en la app (ACCESO).

### 10.2 Mercadotecnia le ofrecía crear la primera plataforma a quien no tiene permiso
- **Qué veía la persona:** alguien con acceso de solo lectura abría `/marketing` y leía "No se encontraron plataformas, agrega tu
  primera plataforma", con dos avisos de error, en una clínica que tiene ocho.
- **Causa:** la pantalla no miraba el permiso, y el rechazo del servidor se leía como una lista vacía.
- **Qué cambió:** pide el mismo permiso que sus listas y, sin él, lo dice. También espera a saber qué clínica es, así que ya no
  dice que no hay plataformas mientras carga.
- **Cómo se comprobó:** pendiente de repetir en la app (MARKETING).

## 11. Errores que están en archivos de otra zona

Ninguno de estos se tocó. Los archivos se cuentan desde `apps/dental`. Donde dice "sin confirmar" el error se vio en el código
y con funciones reales sobre datos inventados, pero no se pudo repetir dentro de la app.

### Se pierden datos o se guardan mal

Hay además un hueco al borrar que va descrito solo en el mensaje de entrega, porque este repositorio es público.

**A1. Guardar la meta borra los días de trabajo de la clínica.**
- Cómo se repite: clínica con lunes a sábado guardado. En el panel, lápiz de la meta, escribir un monto y Guardar. El envío lleva
  `working_days_config` en null y el servidor lo escribe encima.
- Dónde: `app/api/settings/time/route.ts:63-77` no devuelve ese campo al leer, `hooks/use-time-settings.ts:130,157-184` lo reenvía
  vacío y `route.ts:49,101` lo guarda.
- Cambio: devolver `working_days_config` en `normalizeTimeSettingsRecord` y, al guardar, completar lo que no venga con el registro
  guardado antes de validar. Hoy lo que falta se vuelve 0 y la línea 234 lo rechaza. Así también se evita que una ventana abierta
  desde antes regrese los días y las horas viejos. Desde el diálogo de la meta no se puede, porque tampoco recibe el dato.

**A2. En Configuración de Tiempo, Guardar no hace nada y no dice por qué.**
- Cómo se repite: `/time`, Ajustar Configuración, cambiar Horas por Día y Guardar sin tocar los días de la semana. No sale ningún
  envío ni aviso. Si se marcan lunes, miércoles y viernes sí guarda, pero al volver a abrir salen marcados de lunes a sábado.
- Dónde: el mismo campo que falta en A1, más `app/time/page.tsx:49`, que acepta que falte pero no que venga en null.
- Cambio: el de A1 y `workingDaysConfigSchema.nullable().optional()`.

**A3. Con dos o más clínicas, la app a veces abre otra clínica sin que nadie lo pida.**
- Cómo se repite: cuenta con cuatro clínicas y respuestas de 40 a 120 ms. En 35 de 46 cargas abrió la primera de la lista y cambió la
  clínica guardada, así que lo que se capture después cae en la clínica equivocada. Con respuestas de 300 ms no pasó. Medido con la
  versión de desarrollo.
- Dónde: `hooks/use-current-clinic.ts:8,11,28-33`. Si la lista llega antes de leer la clínica guardada, toma la primera y la guarda
  encima. Después `contexts/workspace-context.tsx:304-342` adopta esa elección. Lo montan `hooks/use-clinic-currency.ts:45`,
  `components/ui/category-select.tsx:52` y las piezas de `components/ai-assistant`.
- Cambio: en la línea 8, `useState<string | null>(() => getCookie('clinicId'))`. Probado en el navegador: 0 de 23 cargas. Va con una
  prueba donde la lista llega antes que el estado. Hay que hacerlo antes de compartir la respuesta de `/api/clinics`, porque con la
  lista lista desde el inicio pasaría siempre.

**A4. En `/marketing`, Eliminar borra la campaña o la plataforma al primer toque.**
- Cómo se repite: `/marketing`, tres puntos de una campaña, Eliminar. El borrado sale sin preguntar.
- Dónde: `app/settings/marketing/MarketingSettingsClient.tsx:452,571`.
- Cambio: pasar los dos borrados por `components/ui/ConfirmDialog.tsx`, con los textos traducidos, porque sus líneas 56 y 57 traen
  Confirmar y Cancelar fijos en español.

### Acceso y cuenta

**B1. La contraseña puede quedar escrita en la barra de direcciones.**
- Cómo se repite: `/auth/login` con red lenta, escribir correo y contraseña y tocar Iniciar Sesión antes de que baje el código de la
  página. El navegador manda el formulario por la dirección.
- Dónde: `components/auth/AuthForm.tsx:48,60-65` y `app/auth/reset-password/page.tsx:49`.
- Cambio: `method="post"` en los dos formularios y botón activo solo cuando la página ya responde.

**B2. Una falla de internet manda a la dueña a crear su clínica desde cero.**
- Cómo se repite: abrir `/` con `/api/workspaces?list=true` respondiendo 500 una vez.
- Dónde: `contexts/workspace-context.tsx:271-275,433-464` redirige cuando la lista está vacía, sin mirar si hubo error.
- Cambio: si hay error, no redirigir y enseñar un aviso con Reintentar.

**B3. Quien tiene varias clínicas no puede pasar de una a otra.**
- Cómo se repite: tocar el nombre de la clínica en el encabezado y elegir otra de la lista. No hay acción para elegirla.
- Dónde: `components/layouts/ContextIndicator.tsx:42-43` y `app/settings/workspaces/WorkspacesClinicsSettingsClient.tsx:424-447`. El
  commit `6b3ac39` quitó el botón Usar como actual.
- Cambio: volver a poner ese botón. Dónde ponerlo está en las decisiones.

**B4. "Acceso denegado" cuando lo que falló fue internet.**
- Cómo se repite: `/api/permissions/my` en 500 y abrir cualquier pantalla con `PermissionGate`.
- Dónde: `hooks/use-permissions.ts:37-46` y `components/auth/PermissionGate.tsx:81-83`, que además deja la pantalla en blanco mientras
  revisa.
- Cambio: enseñar un aviso con Reintentar cuando hay error, y un esqueleto mientras carga. En el panel ya se hace así.

**B5. El menú enseña Mercadotecnia a quien no puede verla, y dentro se ofrecen botones que el servidor rechaza.**
- Cómo se repite: entrar con acceso de solo lectura y mirar el menú, o entrar sin permiso de crear campañas y guardar una.
- Dónde: `components/layouts/NavigationConfig.tsx:86-90` y `app/settings/marketing/MarketingSettingsClient.tsx:612`.
- Cambio: ocultar el enlace sin `campaigns.view` y mostrar cada botón según `campaigns.create`, `edit` y `delete`. La página ya
  avisa cuando falta el permiso.

**B6. Invitar a alguien al equipo funciona, pero la pantalla dice "refetch is not a function".**
- Cómo se repite: Equipo, Invitaciones, Invitar Miembro y Enviar, con la respuesta interceptada para no mandar correo. Sale el aviso
  rojo, el formulario sigue abierto y la persona lo repite. Las listas de invitaciones y de roles nunca se cargan, y `/invite/`
  enseña "invite.roles.undefined".
- Dónde: `hooks/use-api.ts:142-150` no devuelve `refetch`, y lo usan `use-invitations.ts:66,94,122`, `use-custom-roles.ts:53,83,108`,
  `use-clinic-members.ts:68,101,129` y `use-workspace-members.ts:63,96,124`. Además `use-invitations.ts:44,173` y
  `use-custom-roles.ts:36` no piden que la lista se cargue sola.
- Cambio: devolver `refetch: get` y pasar `{ autoFetch: true }` en esos tres lugares.

### Números

**C1. Una falla o una respuesta de más de 8 segundos se convierte en cero.**
- Cómo se repite: hacer que `/api/fixed-costs` tarde 9 segundos. Los hooks reciben un objeto vacío y calculan con 0.
- Dónde: `hooks/use-api.ts:165` corta a los 8000 ms y la línea 208 cambia la falla por `{}`.
- Cambio: devolver null y que quien lo usa marque error. El panel ya no pasa por ahí, quedan los demás usos de `useParallelApi`.

**C2. Una respuesta vieja pisa a la nueva.**
- Cómo se repite: cambiar dos veces seguidas de periodo con red lenta.
- Dónde: `hooks/use-api.ts:85,135-140`. `hooks/use-crud-operations.ts:63,81,140` ya lo resuelve con `lastFetchIdRef`.
- Cambio: lo mismo en `use-api.ts`, contando solo las lecturas, porque el mismo hook guarda y borra. Si además se cancelan peticiones, hay que descartarlas, porque la línea 208 las vuelve cero.

**C3. Todo el tiempo cobra costos fijos desde enero de 2020.**
- Cómo se repite: Todo el tiempo en una clínica que empezó en mayo de 2026. Planeado $3,586,993.56 contra $30,193.55 si se cuenta
  desde su primer registro.
- Dónde: `hooks/use-date-filter.ts:124-134`.
- Cambio: empezar en el tratamiento o gasto más antiguo de la clínica.

**C4. La capacidad y los pacientes por día dividen entre días que no han llegado.**
- Cómo se repite: el 10 de mayo, Este mes dice 15% y Este año 1%, con los mismos tratamientos.
- Dónde: `app/api/reports/summary/route.ts:277` usa todos los días laborales del filtro.
- Cambio: antes de contar días, recortar el rango a lo que va del primer tratamiento a hoy. Los meses cerrados no cambian. La prueba
  `cypress/e2e/stage/19-reports-dashboard-oracles.cy.ts:220-240` todavía espera 30 entre 31 días y la ruta ya divide entre 26.

**C5. "Servicios en declive" avisa por cualquier cosa.**
- Cómo se repite: una clínica con un solo tratamiento recibe "Limpieza -100.0%, requiere atención".
- Dónde: `lib/analytics.ts:322-325,345-349,376-384`.
- Cambio: no comparar cuando la primera y la última fecha son la misma, y pedir un mínimo de tratamientos. Desde qué baja avisar está
  en las decisiones.

**C6. El pronóstico toma el mes en curso como completo y suma otros años en el cierre.**
- Cómo se repite: clínica que factura $100,000 al mes y lleva $20,000 el día 6. Dice "Próximo mes $20,000.00, confianza 90%".
- Dónde: `lib/analytics.ts:257-290`. La confianza solo cuenta tratamientos. Además `app/api/reports/summary/route.ts:64` recorta los
  datos al filtro, así que con Este mes el pronóstico no puede salir nunca (`lib/analytics.ts:243` pide 3 meses).
- Cambio: dejar fuera el mes en curso en "último mes" y en el promedio, sumar en el cierre solo el año actual y calcular con toda la
  historia. Las dos cosas van juntas: con toda la historia y sin lo primero, el error se vería cada mes.

**C7. El ingreso por paciente sale $0.00 si nadie es nuevo.**
- Cómo se repite: un mes con $79,000.00 facturados a pacientes que ya venían de antes.
- Dónde: `lib/analytics.ts:394` y `app/api/reports/summary/route.ts:102`.
- Cambio: borrar esa salida temprana de `lib/analytics.ts:394-396`.

**C8. Un tratamiento devuelto sigue contando como ingreso y ganancia.**
- Cómo se repite: se corrió la ruta real de reembolso y las de reportes sobre una copia en memoria, sin guardar nada. Con cuatro
  endodoncias devueltas la ganancia sigue en $66,260.00. Falta verlo en la app con un reembolso guardado.
- Dónde: `app/api/treatments/[id]/refund/route.ts:86-93` deja el estado en completado. `lib/calc/metrics.ts:101-119`,
  `lib/analytics.ts:469-475`, `app/api/analytics/service-roi/route.ts:280` y `app/api/reports/summary/route.ts:84-100` no miran
  `is_refunded`. La regla ya está escrita en `lib/calc/summary-configs.ts:63-92`, que usa Tratamientos: ingreso cero y el costo como
  pérdida.
- Cambio: que `completedBilledRevenueCents` (`lib/calc/metrics.ts:108`) dé 0 si hubo devolución corrige lo cobrado en las quince rutas
  que la usan. En `service-roi` y `reports/summary`, precio 0, sin contar la venta y conservando el costo. En `reports/summary` hay que
  copiar `is_refunded` en los dos lugares donde arma sus filas, y excluirlo en `lib/analytics.ts:469-475`.

**C9. Con más de 50 costos fijos se quedan fuera los más antiguos.**
- Cómo se repite: una renta de $20,000 y después 50 gastos de $100. El costo por minuto de `/time` usa $5,000.
- Dónde: `app/api/fixed-costs/route.ts:26,57` entrega 50 y `hooks/use-time-settings.ts:71` no pide más.
- Cambio: pedir `limit=1000`. El panel y Punto de Equilibrio ya lo piden.

**C10. ROI promedio inflado por servicios sin costo.**
- Dónde: `app/api/analytics/service-roi/route.ts:218-219` suma la ganancia de todos y la divide entre el costo de algunos. Se vio
  1067% cuando el único ROI de la lista era 400%.
- Cambio: sumar solo los servicios con costo.

**C11. Los prospectos del último día no cuentan en la conversión.**
- Cómo se repite: con el código real de la ruta y tres prospectos repartidos en el periodo cuenta uno, y el último día ninguno.
- Dónde: `app/api/analytics/marketing-metrics/route.ts:100-103,264-265,283-289` corta en la medianoche UTC del último día.
- Cambio: comparar por la fecha local en los dos extremos. Hoy un prospecto de la noche anterior entra en el periodo siguiente.

**C12. `channel-roi` reparte dos veces el gasto de marketing.**
- Dónde: `app/api/analytics/channel-roi/route.ts:112-115,182-186`. La pantalla ya no la usa, toma los datos de la tabla.
- Cambio: corregirla o borrarla.

**C13. Una cita que aún no ocurre cuenta como primera visita.**
- Cómo se repite: el 20 de mayo, un paciente atendido y dos con cita Pendiente el 28 y el 29. La ruta dice 3 pacientes nuevos.
- Dónde: `app/api/reports/summary/route.ts:76`, `app/api/dashboard/patients/route.ts:53`, `acquisition-trends:49`,
  `marketing-metrics:38`, `channel-roi:32` y `cac-trend:35` solo descartan las canceladas.
- Cambio: no contar fechas posteriores a hoy, en una función compartida. El panel ya pide pacientes nuevos y Marketing hasta hoy, falta
  el promedio de nuevos por día. Qué pasa con quien no llegó y se quedó en Pendiente está en las decisiones.

### Piezas que usa toda la app

**D1. Los avisos de `use-toast` nunca aparecen.**
- Cómo se repite: en Notificaciones, guardar con el servidor respondiendo 500. No sale nada.
- Dónde: `app/layout.tsx:3,36` monta los avisos de sonner. `components/ui/toaster.tsx` no se monta. Lo usan 11 archivos, entre ellos
  `hooks/use-api.ts`, Recetas, Perfil, Eliminar cuenta y cinco pantallas de Ajustes.
- Cambio: que `hooks/use-toast.ts` llame a sonner, con un identificador fijo por mensaje para que diez fallas no den diez avisos, sin
  avisar los 403 de lecturas de fondo, y con el texto traducido (`use-api.ts:109,203` manda el mensaje del servidor en inglés). Quitar
  de paso la suscripción de `use-toast.ts:168-187`, que con cada aviso vuelve a pintar todo lo que usa `useApi`.

**D2. En teléfonos de 320 y 360 el botón del menú queda fuera de la pantalla.**
- Cómo se repite: abrir cualquier pantalla a 360 con "QA Dental Centro". La página no se desplaza, así que no hay forma de alcanzarlo.
- Dónde: `components/layouts/MobileHeader.tsx:28-33` y `components/layouts/AppLayout.tsx:102-114`.
- Cambio medido: `min-w-0` al bloque del nombre y al enlace, `shrink-0` a los botones y al cuadro del logo. Con eso cabe en 320, 360,
  390 y 430.

**D3. El calendario se sale de la pantalla en una laptop baja o con el teléfono acostado.**
- Cómo se repite: abrir el filtro de fechas a 844x390, 1024x600 o 1366x650. Aplicar queda fuera.
- Dónde: `components/ui/date-range-picker.tsx:172,425-432`.
- Cambio: limitar el alto a `--radix-popover-content-available-height`, dar desplazamiento y dejar fijo el pie. A 844x390 no alcanza
  para elegir días y ahí conviene la versión de teléfono. De paso, la X de 14 px de las líneas 366-374, que manda Todo el tiempo
  mientras Limpiar todo regresa a Este mes, y las flechas sin nombre de `components/ui/calendar.tsx`.
- En una tableta de 768 se ven 4 de los 11 atajos, porque las líneas 310 y 313 usan clases `md` dentro de la versión de teléfono.
  Quitar esas clases cuando `isMobile` es verdadero.

**D4. Las ayudas (i) no se abren con el dedo y salen cortadas.**
- Dónde: `components/ui/metric-tooltip.tsx:27-33` y `components/ui/tooltip.tsx:10-27`, sin `Portal`.
- Cambio: abrir con el toque y dibujar fuera de la tarjeta. En la zona del panel ya se usa `components/dashboard/panel/HelpTip.tsx`.

**D5. En oscuro, los bordes de las tarjetas salen casi blancos.**
- Dónde: `app/styles/base.css:94-96` queda antes del reinicio de Tailwind y pierde.
- Cambio: mover `* { @apply border-border }` al `@layer base` de `app/globals.css`. En la misma hoja, `base.css:173-178` pinta de gris
  cualquier botón al pasar el ratón o tocarlo, así que la pestaña activa pierde su marca y el botón azul se apaga. Se arregla
  borrando esa regla.

**D6. "No hay datos" mientras todavía carga.**
- Cómo se repite: `/marketing` a 360 con 1.5 segundos por respuesta dice que no hay plataformas.
- Dónde: `hooks/use-crud-operations.ts:144-149` apaga la carga cuando se cancela la petición anterior. Lo usan también activos,
  insumos y costos fijos.
- Cambio: apagarla solo si es la última petición.

**D7. Este año llega hasta diciembre, y Hoy sigue siendo ayer al pasar la medianoche.**
- Dónde: `hooks/use-date-filter.ts:41-140,114-122`. El selector termina el año hoy (`date-range-picker.tsx:114-118`), así que el
  botón pierde su nombre.
- Cambio: que los dos terminen el 31 de diciembre, y volver a calcular cuando cambia el día. En el panel ya está resuelto.
- El último día de un mes de 30 días, el botón dice Últimos 30 días en lugar de Este mes, y los domingos Últimos 7 días en lugar de
  Esta semana. En `date-range-picker.tsx:131-158` hay que probar primero la semana y el mes.

**D8. No hay página para direcciones que no existen ni para fallas de pantalla.**
- Dónde: faltan `app/not-found.tsx`, `app/error.tsx` y `app/global-error.tsx`. `components/ui/error-boundary.tsx` tiene textos fijos.
- Cambio: crearlas con textos en los dos idiomas y un botón para volver.

**D9. La pestaña del navegador no tiene nombre.**
- Dónde: `app/layout.tsx` no exporta `metadata`.
- Cambio: título por defecto "Laralis" ahí, y que `components/ui/PageHeader.tsx` escriba `document.title` con el título que ya recibe.
  Casi todas las pantallas son de cliente y no pueden exportar el suyo.

**D10. El aviso de insumos por agotarse abre la lista completa.**
- Dónde: `app/supplies/page.tsx` no lee `filter=low-stock`. Insumos cuenta como bajo desde 10 y el panel desde 0.
- Cambio: leer el filtro y usar el mismo mínimo.

**D11. Las etiquetas de color se vuelven azules al pasar el ratón y no se leen.**
- Dónde: `components/ui/badge.tsx:11-20` trae `hover:bg-primary/80`, que le gana al color de cada tarjeta. El contraste baja a 1.25.
- Cambio: quitar los colores del ratón, porque una etiqueta no es un botón, y pasarla a `forwardRef` para que su ayuda salga junto a
  ella. En el panel ya se usa la variante de contorno, que no cambia.

### Pantalla `/marketing`

**E1.** Las ocho plataformas de fábrica ofrecen Editar y Eliminar y el servidor siempre lo rechaza en inglés.
`MarketingSettingsClient.tsx:561-576`. Ocultar ese menú cuando `is_system`.

**E2.** La flecha de cada plataforma no responde y con el teclado no se puede abrir ninguna. `MarketingSettingsClient.tsx:528-537,553`.
Hacer un botón de la fila y dar nombre al menú.

**E3.** Si la lista de campañas falla o tarda, una plataforma enseña las campañas de otra. `MarketingSettingsClient.tsx:75-97`. Vaciar
la lista al cambiar, ignorar la respuesta vieja y avisar.

**E4.** En el teléfono la tarjeta de una campaña no dice cuántos pacientes trajo. `MarketingSettingsClient.tsx:638` se salta esa columna.

**E5.** El filtro de pacientes habla de dinero, "$5 - $∞". `components/ui/smart-filters.tsx:341-343` le pone el signo a todo rango.

### Textos

**F1. `/billing` enseña códigos como billing.trial.title.** `messages/es-overrides.json:487` y `messages/en-overrides.json:520` ponen
una palabra encima de todo el grupo. Borrar esas dos líneas.

**F2. Con la app en inglés, el panel y Punto de Equilibrio salen a medias en español.** En `messages/en-overrides.json`, 60 textos en
español tapan el correcto de `en.json` (24 de `dashboard`, 23 de `equilibrium`, 9 de `profile`, 3 de `treatments` y 1 de `patients`).
Esos se borran. Otros 32 solo existen ahí (30 de `dashboard` y 2 de `equilibrium`) y hay que traducirlos, porque si se borran sale la
clave.

**F3. Botones Cancel y Save en ventanas en español.** `components/ui/form-modal.tsx:60-61`. Tomar los textos de `common.cancel` y
`common.save`.

**F4. Códigos en pantalla:** `time.min_hours_help` (`app/time/components/TimeSettingsForm.tsx:66`), los textos de crear clínica
(`WorkspacesClinicsSettingsClient.tsx:463-464`) y la búsqueda de campañas del paciente (`PatientFormUnified.tsx:251-252,300-301`).
En los permisos al invitar, `permissions.actions.invite`, `edit_roles` y `remove`. Agregar esas llaves en los dos idiomas.

**F5. Avisos en español con nombres en inglés,** como "Error al cargar Fixed Cost". `hooks/use-fixed-costs.ts:41`,
`use-treatments.ts:195`, `use-services.ts:49`, `use-patients.ts:40`, `use-supplies.ts:30`, `use-medications.ts:48` y
`use-prescriptions.ts:60`. Pasar el nombre traducido, como `app/assets/page.tsx:43`.

**F6. Mensajes crudos del servidor en inglés** al fallar el guardado de los ajustes de tiempo. `hooks/use-time-settings.ts:188`. Usar
siempre `settings.save_error`.

**F7. Fechas y títulos fijos en español en la app en inglés:** calendario (`components/ui/smart-filters.tsx:196` no pasa el idioma),
pantalla de carga (`app/loading.tsx`), títulos de Actividad reciente (`app/api/dashboard/activities/route.ts:77,90,152,170`) y
etiquetas de fecha (`lib/calc/buckets.ts:103-146`, `charts/revenue/route.ts:39-56`, que tampoco ponen el año cuando el rango cruza
años).

**F8. Faltan acentos en 46 textos de `messages/es.json` y 18 de `es-overrides.json`.** Los que más se ven: "Ultimos 7 dias"
(`es.json:111-113`), "Configuracion guardada con exito" (`es.json:2311`) y "Campanas" (`es-overrides.json:85-110`). Además el subtítulo
de `app/settings/workspaces/page.tsx:17` es la palabra "Descripción".

### Peticiones de más

**G1.** `hooks/use-permissions.ts:33-36` pide los permisos otra vez en cada lugar que lo usa. Compartir la respuesta.

**G2.** `hooks/use-dashboard.ts` y el hook de `hooks/use-equilibrium.ts` ya no los usa ninguna pantalla. Se pueden reducir a
`DashboardAggregator.processActivities` y a la clase `EquilibriumCalculator`.

## 12. Decisiones para Ismael

Son números o comportamientos que se pueden defender de dos maneras. La app quedó funcionando con lo que dice "Hoy". Los
ejemplos son inventados.

### Las que más cambian lo que ve la doctora

**1. ¿Contra qué se compara un periodo que va a la mitad?**
Es jueves y la doctora compara esta semana con la pasada. Lleva 6 pacientes en cuatro días. La semana pasada tuvo 4 en esos cuatro
días y 7 en total.
- a) Contra los mismos días: sube 50%.
- b) Contra la semana completa: baja 14%, en rojo, aunque va mejor.
- Hoy: b). **Recomiendo a)**. El cambio es en `hooks/use-date-filter.ts`, que es de otra zona.

**2. ¿El presupuesto se compara completo o hasta el día de hoy?**
El presupuesto del mes es de $46,800. Es día 10 y se han gastado $9,400.
- a) Contra el mes completo: "$37,400 menos de lo planeado", que es normal porque faltan veinte días.
- b) Contra lo que tocaba hasta el día 10, $15,600: "$6,200 menos de lo planeado", que sí dice algo.
- Hoy: a), con un texto que aclara que es el presupuesto de todo el periodo. **Recomiendo b)**, siempre que las rentas que se pagan
  de golpe el día 1 no asusten.

**3. ¿Cuánto vale un paciente?**
Una paciente pagó $800 en enero y $6,000 en mayo. La tarjeta LTV quiere decir cuánto deja un paciente mientras lo es.
- a) Con toda su historia: $6,800, sin importar el filtro de fechas.
- b) Solo con el periodo elegido: en mayo dice $6,000 y en enero $800.
- Hoy: b), y la ayuda lo explica. **Recomiendo a)**. También mueve la relación LTV/CAC y el costo objetivo por paciente.

**4. ¿Qué se hace con la publicidad que no se ligó a una campaña?**
Se gastaron $6,000 en una campaña de Facebook y $3,000 en volantes, capturados sin campaña.
- a) Mostrarlos aparte: "Sin campaña: $3,000".
- b) Repartirlos entre las campañas según sus pacientes.
- Hoy: la tabla no los enseña, y el costo por paciente nuevo sí los cuenta. **Recomiendo a)**, porque repartirlos hace que una campaña
  gratis aparezca con gasto.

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

**7. ¿Dónde se elige la clínica cuando hay varias?**
Hoy no se puede cambiar de clínica (error B3 de la lista anterior).
- a) Tocando el nombre en el encabezado, desde cualquier pantalla.
- b) Con un botón por renglón en Ajustes, como estaba antes.
- **Recomiendo b) ahora**, porque es regresar un botón, y a) cuando se toque el encabezado.

### Las menores

**8. Desglose de servicios: cobrado o facturado.** Una resina de $1,250 que se pagó a la mitad suma $625 o $1,250. Hoy dice lo
cobrado, igual que Ingresos. **Recomiendo dejarlo.**

**9. Ingreso por paciente: cobrado o facturado.** Hoy es lo facturado, y su etiqueta lo dice. **Recomiendo cobrado**, para que cuadre
con Ingresos. El cambio es en `lib/analytics.ts`.

**10. Botones Ganancia, Cantidad y el menú de categorías del desglose.** No cambiaban nada porque el servidor no manda esos datos, y se
quitaron. Se pueden regresar cuando el servidor los mande. **Recomiendo hacerlo solo con Cantidad**, que es la que más se pregunta.

**11. Pacientes necesarios en un periodo terminado.** Hoy dice cuántos por día habrían hecho falta en ese periodo. La otra opción es
esconder la tarjeta. **Recomiendo dejarlo**, porque sirve para comparar con los que sí llegaron.

**12. Limpiar todo.** Hoy regresa a Este mes, que es como abre el panel. La otra opción es Todo el tiempo, que es lo que hace la X del
mismo filtro. **Recomiendo Este mes en los dos.**

**13. Aviso de insumos por agotarse.** Una clínica que no lleva inventario tiene todo en cero. Hoy no se le avisa. La otra opción es
avisar siempre. **Recomiendo dejarlo.**

**14. ROI Total de las campañas.** Facebook costó $6,000 y trajo $12,000. Los volantes no costaron y trajeron $8,000. Con todas da
233%, solo con las que costaron da 100%. Hoy suma todas. **Recomiendo solo las que costaron.**

**15. Desde cuándo una campaña es un problema.** Hoy se marca en ámbar solo si perdió dinero. Otras partes de la app usan 50% y 100%.
**Recomiendo dejarlo en pérdida.**

**16. Crecimiento de pacientes nuevos.** Hoy compara la segunda mitad del periodo con la primera. La otra opción es contra el periodo
anterior completo. **Recomiendo el periodo anterior** cuando exista esa consulta.

**17. Servicio en declive.** Una limpieza que pasó de 93 a 92 ya sale como "requiere atención". **Recomiendo avisar desde 20% de baja y
con al menos 4 tratamientos.**

**18. Categorías de servicios.** La app los separa por ganancia y cantidad, no por ROI, y con dos o tres servicios casi todos salen
Estrella. **Recomiendo no clasificar con menos de cinco ventas** y decir que hay pocos datos.

**19. Capacidad.** Hoy se mide contra las 8 horas de la jornada. La clínica ya captura que 75% de ese tiempo es productivo. Con 1 hora
12 minutos de trabajo al día da 15% o 20%. **Recomiendo contra el tiempo productivo**, porque es el que usa el costo por minuto.

**20. Confianza del pronóstico.** El "90% de confianza" sale solo de contar tratamientos, no de qué tan parejos son los meses.
**Recomiendo quitar el porcentaje** y dejar Alta, Media o Baja.

**21. Cuándo se vuelve nuevo un paciente.** En mayo se atendió a una persona y otras dos no llegaron a su primera cita, que se quedó en
Pendiente. Se gastaron $3,000 en publicidad. Contando la fecha de la cita son 3 nuevos y cada uno costó $1,000. Contando solo citas
completadas es 1 y costó $3,000. Hoy cuenta la fecha, y el panel deja fuera las que aún no llegan. **Recomiendo contar solo las
completadas**, porque es el dinero que de verdad trajo a alguien.

Siguen abiertas las dos que ya estaban en `tasks/2026-12-23-convex-only-gaps.md`: si un pago parcial cuenta como ingreso del mes y si el
promedio de pacientes por día divide entre todos los días del mes.

### Ideas que no se hicieron

- Recordar el periodo y la pestaña al volver atrás o recargar.
- Un bloque de primeros pasos para la clínica vacía.
- Con menos de diez tratamientos, "Pacientes necesarios" usa el precio promedio de los servicios. Un servicio caro que casi no se hace
  lo sube mucho. Se podría pesar cada precio por las veces que se hizo.
- En la barra de abajo del teléfono, que hoy no está puesta, Reportes abre lo mismo que Inicio.
