# Fix P0: Lara fallaba en cada consulta porque Moonshot retiró Kimi K2 Thinking

**TASK**: TASK-20261122-lara-openrouter-model
**Commit**: 7b990d1 (directo a main, desplegado y verificado en producción)
**Versión**: 0.7.4

## Contexto

En el modo consulta de Lara (el chat de análisis), cualquier pregunta terminaba en "Error al procesar la consulta". Daba igual lo que se preguntara, hasta un saludo fallaba.

## Problema

Los logs de producción de Vercel del 2026-11-23 01:30 a 01:34 UTC muestran el mismo error en las tres peticiones a `POST /api/ai/query`:

```
[KimiLLM] Function calling error: Error: Kimi API error: 404 - Not found the model kimi-k2-thinking or Permission denied
```

## Causa raíz

Moonshot marcó `kimi-k2-thinking` como obsoleto y lo retiró de su API. Laralis lo tenía como modelo por defecto en `DEFAULT_MODELS.llm.kimi`. La ruta convertía el 404 en un error no reintentable y la UI mostraba el mensaje genérico.

Detalle importante: el selector "Razonamiento Profundo / Rápido" del chat nunca cambiaba el modelo en este camino. `KimiLLM.chatWithFunctions` lee `config.llm.defaultModel` e ignora `context.model`, así que elegir "Rápido" también fallaba.

## Qué cambió

- Nuevo proveedor `openrouter` (`lib/ai/providers/llm/openrouter.ts`), compatible con OpenAI. El modelo por defecto es `anthropic/claude-fable-5.2` con `reasoning.effort = high`, cobrado a las claves BYOK de Anthropic que Ismael tiene en OpenRouter (créditos de la API de los planes Max, OpenRouter cobra 0). Antes se probaron `openai/gpt-6.1-terra` y `anthropic/claude-opus-5.5` y los dos funcionaban, pero Ismael eligió Fable 5.2 con razonamiento alto.
  - No manda `temperature` ni `top_p`, porque los modelos de razonamiento los rechazan.
  - Reintenta los errores 429, 502 y 503 con backoff (2 s y 4 s).
  - Lee `tool_calls` igual que antes y guarda `message.reasoning` en `thinkingProcess` si viene.
- `config.ts`: `openrouter` pasa a ser el proveedor por defecto, con su clave `OPENROUTER_API_KEY`. Nueva variable `AI_LLM_REASONING_EFFORT` (minimal, low, medium o high; por defecto high).
- `route.ts`: la regex que saca el status ahora reconoce cualquier `"<Proveedor> API error: NNN"`, no solo Kimi. Así un 429 de OpenRouter se sigue mostrando como "sobrecargado".
- `.env.example` actualizado.

## Archivos tocados

- `apps/dental/lib/ai/providers/llm/openrouter.ts` (nuevo)
- `apps/dental/lib/ai/providers/llm/openrouter.test.ts` (nuevo, 4 tests)
- `apps/dental/lib/ai/config.ts`
- `apps/dental/lib/ai/factory.ts`
- `apps/dental/app/api/ai/query/route.ts`
- `apps/dental/.env.example`
- Bump de versión: `package.json`, `VersionBadge.tsx`, `messages/version.{es,en}.json`

## Antes vs Después

| | Antes | Después |
|---|---|---|
| Modelo | `kimi-k2-thinking` (retirado, 404) | `anthropic/claude-fable-5.2` por OpenRouter BYOK, razonamiento alto |
| Pacientes desde octubre por campaña | Error | Tabla correcta por origen en 3.2 s |
| Acción "sube el precio de Resina a $750" | Error | `update_service_price` con `new_price_cents: 75000` en 1.6 s |
| Coste en OpenRouter | n/a | 0 (`is_byok: true`). Anthropic cobra de los créditos unos 0.03 USD por cada 3 mil tokens de prompt, y el prompt real de Lara es más grande |

## Cómo probar

1. `npx vitest run lib/ai/providers/llm/openrouter.test.ts --coverage.enabled=false` (4/4).
2. En producción, con `AI_LLM_PROVIDER=openrouter` y `OPENROUTER_API_KEY` en Vercel: abrir Lara, modo consulta, preguntar "¿cuántos pacientes tengo?" y luego "sube el precio de Resina a $750". La primera debe responder con números y la segunda debe mostrar la tarjeta de acción.

## Despliegue (requisito)

El código no basta por sí solo. En Vercel (proyecto `laralis`, entorno Production) hace falta:

- `AI_LLM_PROVIDER=openrouter`
- `OPENROUTER_API_KEY=<clave del espacio de trabajo de OpenRouter que tiene el BYOK de Anthropic>`

Ese espacio de trabajo tiene un guardrail que excluye a OpenAI, así que con esa clave `openai/*` responde 404. Para Anthropic sí funciona y las claves BYOK están en "My keys only".

## Riesgos y rollback

- Rollback: poner `AI_LLM_PROVIDER` en otro proveedor que funcione. El código de Kimi sigue ahí, pero su modelo ya no existe.
- El texto del prompt y la extracción de datos no cambiaron. Las respuestas pueden sonar algo distintas por el cambio de modelo.

## Siguientes pasos

- TASK-20261122-lara-model-selector: el selector "Razonamiento Profundo / Rápido" no hace nada. Hay que quitarlo o conectarlo al esfuerzo de razonamiento.
- TASK-20261122-lara-query-history: `queryDatabase` solo le manda al modelo el prompt de sistema y la pregunta actual, y descarta el `conversationHistory` que envía la UI. Por eso Lara pierde el hilo entre mensajes.
