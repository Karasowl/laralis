# El origen del paciente se guarda completo

**TASK**: TASK-20261123-patient-acquisition
**Versión**: 0.8.1

## Contexto

Lara informó que 9 de 20 pacientes nuevos no tenían "ningún dato de origen". La ficha ofrece cuatro formas de llegada, así que se revisó cómo se guarda cada una.

## Problema y causa raíz

1. **Orgánico se perdía.** El formulario enviaba `platform_id`, pero `POST` y `PUT /api/patients` arman el registro campo por campo y no lo incluían. El historial no muestra que lo hayan incluido nunca.
2. **Directo no era un dato.** No guardaba nada, y el formulario lo marcaba solo. "Llegó directo" y "nadie llenó esto" eran iguales, y la lista mostraba ambos como "Directo".
3. **No se podía cambiar de origen.** `body.campaign_id && {...}` descarta las cadenas vacías, así que elegir otro origen dejaba el anterior.
4. **Lara no veía la plataforma.**
5. En inglés faltaba `patients.acquisition.direct`.

## Qué cambió

- Campo nuevo `patients.acquisition_type`: `campaign`, `referral`, `organic`, `direct`. Vacío significa sin registrar. Solo existe en Convex.
- `lib/patients/acquisition.ts` concentra la regla:
  - Con tipo: guarda su detalle y borra los demás.
  - Sin tipo (alta rápida, entrada por voz, conversión de leads): guarda lo recibido y no borra nada.
  - Los registros anteriores se leen por su detalle.
- El formulario no marca ningún origen si no hay uno guardado. Volver a tocar el mismo no borra su detalle.
- La lista muestra "Sin registrar" en vez de "Directo" cuando no hay dato.
- Lara agrupa por los cuatro orígenes, con el nombre de campaña, referido o plataforma, en pacientes y tratamientos.
- `app/patients/page.tsx` deja de repetir tres veces la carga del formulario y dos veces la etiqueta de origen.

## Antes vs Después

| | Antes | Después |
|---|---|---|
| Orgánico + Facebook | No se guardaba | Se guarda |
| Directo | Sin dato | `direct` |
| Ficha sin origen | Se mostraba "Directo" | "Sin registrar" |
| Cambiar de campaña a referido | Quedaban los dos | Queda referido |

## Cómo probar

1. `npx vitest run lib/patients app/patients app/api/patients lib/ai --coverage.enabled=false`.
2. Crear un paciente con "Redes orgánico" y una plataforma. Reabrir: debe conservarla.
3. Cambiar un paciente de campaña a referido. Reabrir: solo referido.

Verificado con pruebas de la regla, de las rutas y del formulario real con los textos reales, y con Fable sobre datos inventados. **No verificado en el navegador**: el usuario de prueba no existe en el Convex de desarrollo.

## Riesgos y rollback

- Lo que se perdió no se recupera. Los pacientes anteriores sin origen pueden ser orgánicos, directos o sin llenar.
- Los pacientes que la lista mostraba como "Directo" sin dato pasan a "Sin registrar". Los datos no cambian.
- Un registro viejo con dos orígenes los conserva hasta que alguien elija uno.
- Rollback: revertir. El campo sobrante no afecta a la versión anterior.

## Siguientes pasos

- TASK-20261123-patient-clear-fields
- TASK-20261123-import-acquisition
- TASK-20261123-source-filter
