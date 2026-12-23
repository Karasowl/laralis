# Entorno de nube de Claude Code para Laralis

> Preparado el 2026-12-23. Medido en la torre, dentro de una red cerrada que solo dejaba pasar los sitios de
> esta página, con Node 22 y npm 10. La primera sesión real en la nube tiene que confirmar los números.

## Cómo funciona

La nube no recibe ninguna llave ni datos de la clínica. Cada sesión levanta su propia base Convex local y la
llena con la clínica ficticia de `docs/qa/dataset.json`: 2 clínicas, 30 pacientes y 32 tratamientos.

```bash
npm run dev:cloud
```

- La app queda en `http://localhost:3000` y Convex en el puerto 3210. Los cambios en `convex/` se aplican solos.
- Se entra con `qa-owner@laralis.test`. La contraseña es `DEFAULT_PASSWORD` en
  `apps/dental/scripts/qa-stage-seed.mjs`.
- `npm run dev:cloud -- --reseed` deja los datos como al principio.
- El comando se niega a correr si `.env.local` apunta a un Convex real, así que no puede ensuciar datos reales.

## Crear el entorno

Hay que crearlo una vez en cada cuenta de Claude, en claude.ai/code. No existe forma de hacerlo por comando.

1. En la pantalla de sesión nueva, abre el primer control de la fila de abajo del cuadro de mensaje y elige
   **New environment**.
2. Nombre: `Laralis`.
3. **Network access**: `Limited`, con **Allow package managers** marcado. En **Allowed domains**:

   ```text
   *.convex.dev
   download.cypress.io
   cdn.cypress.io
   ```

4. **Setup script**:

   ```bash
   cd /home/user/laralis || true
   bash scripts/cloud-setup.sh || true
   ```

   El `|| true` deja que la sesión abra aunque algo falle o la rama no tenga todavía ese archivo.

5. **Environment variables**: vacío.
6. **Add environment**. Después elige el repositorio `Karasowl/laralis` y ese entorno.

Los datos reales viven en `*.convex.cloud`, que no está en la lista, así que una sesión no puede alcanzarlos.
Convex también intenta mandar sus errores a `sentry.io`. Está bloqueado y no hace falta.

## Qué se puede hacer

| Trabajo | En la nube |
| --- | --- |
| Pantallas, API y lógica, con la app corriendo | Sí |
| Funciones de Convex | Sí, contra la base local |
| Tipos, pruebas y compilación | Sí |
| Pruebas de Cypress | Sí, contra la app local |
| Subir rama y abrir PR | Sí, con `gh api`. `gh pr` y `gh issue` fallan ahí |
| Publicar la app | Vercel publica solo cuando un cambio llega a `main` |
| Publicar funciones de Convex en producción | No. Necesita una llave que la nube no tiene |
| Lara, WhatsApp y correo de verdad | No. Necesitan sus llaves |
| Registro de cuenta nueva | No. Necesita recibir el correo con el código |
| Revisar un problema con datos reales | No |

## Cypress

Con `npm run dev:cloud` corriendo, desde `apps/dental`:

```bash
CYPRESS_BASE_URL=http://localhost:3000 CYPRESS_TEST_EMAIL=qa-owner@laralis.test \
CYPRESS_TEST_PASSWORD='<DEFAULT_PASSWORD>' \
npx cypress run --spec cypress/e2e/stage/01-readonly-dental-flow.cy.ts
```

Las pruebas que cuentan registros no pueden correr al mismo tiempo que las que crean y borran.

## Fallos que ya estaban en `main`

No los causa la nube. Medidos el 2026-12-23 sobre `0720b97`:

- 187 errores de tipos.
- 10 pruebas en `tests/api/multitenancy.test.ts` y `tests/api/integration/complete-flow.test.ts`.
- `00-auth-and-shell.cy.ts`, "existing-account error": busca el mensaje que daba Supabase al registrar un correo
  que ya existe.
