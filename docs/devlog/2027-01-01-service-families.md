# Archivo y familias de servicios

TASK-20270101-service-families · [Cambios de la rama](https://github.com/Karasowl/laralis/compare/main...feat/service-families-archive) · 0.14.0

## Qué cambió

Una clínica que divide un servicio en varios niveles necesitaba retirar el original y seguir consultando su historial. En Servicios ahora se puede asignar una familia al crear o editar, archivar desde el menú y volver a activar desde Archivados. El descuento general solo afecta a los activos.

La API de servicios guarda la familia y el estado en el servicio de la clínica. La API de tratamientos rechaza las nuevas selecciones de un servicio archivado. Mantiene los tratamientos existentes y reconoce los reintentos de una solicitud guardada. El [esquema v13](../database/schemas/SCHEMA-v13-2027-01-01.md) conserva los identificadores y los importes históricos. Convex admite el campo opcional sin migración.

El gráfico del panel permite comparar cobros, ganancias y cantidad. Rentabilidad suma los importes y los minutos del período antes de calcular los promedios y el rendimiento. El detalle muestra cada servicio de la familia. La familia actual se aplica a todos los períodos y un servicio sin familia se mantiene por separado.

## Cómo comprobarlo

Asignar la misma familia a un servicio anterior y tres niveles nuevos. Archivar el primero y buscarlo en Archivados. Verificar que ya no se ofrezca para tratamientos nuevos y se pueda consultar el anterior. En Rentabilidad elegir "Por familia", desplegar sus integrantes y comparar el total con "Por servicio". Reactivar el servicio y comprobar que los totales se mantienen.

Las pruebas cubren las rutas de servicios y tratamientos, el editor, las listas y los cálculos de `service-roi` y `service-breakdown`. Las traducciones incluyen `services.familyLabel`, `services.archive` y `dashboardComponents.serviceGrouping`.

Al volver a la versión anterior, se conserva el campo de familia y el selector de tratamientos sigue filtrando los archivados. La versión anterior carece de la opción para reactivarlos.
