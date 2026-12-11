# FindIt AI

Tablón de objetos perdidos y encontrados para comunidades salvadoreñas. Publica un objeto, recibe posibles coincidencias y coordina su devolución en privado tras la aceptación de ambas partes.

Next.js aloja la interfaz y la API. Supabase guarda los reportes y las fotos, autentica usuarios y entrega alertas y mensajes en tiempo real. PostgreSQL compara embeddings con pgvector y zonas aproximadas con PostGIS. La Edge Function `process-report` gestiona el análisis de texto e imágenes.

## Desarrollo local

Usa Node.js 22, npm 11.21.3 y un runtime compatible con Docker. Los comandos fijan Supabase CLI 3.6.0. [Supabase CLI 3.6.0](https://github.com/supabase/cli/releases/tag/v3.6.0) · [Inicio local de Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started)

```bash
npm install
cp .env.example .env.local
npx supabase@3.6.0 start
npx supabase@3.6.0 status
```

Toma la URL de la API y las claves locales de `supabase status`. Usa la clave publishable en `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y la clave secret en `SUPABASE_SERVER_KEY`. Las claves heredadas anon y service_role también funcionan en sus respectivos campos. `APP_ORIGIN` debe coincidir con el origen usado en el navegador, por ejemplo `http://localhost:3000`. [Claves de Supabase](https://supabase.com/docs/guides/getting-started/api-keys)

Para trabajar con datos sintéticos, pon `AI_MODE=demo` en `.env.local` y en `supabase/functions/.env.local`. La aplicación muestra el modo de la interfaz. La Edge Function usa su propia variable para elegir el motor. El modo demo calcula similitud de texto con un vector determinista y conserva Auth, base de datos, archivos y Realtime.

```bash
npx supabase@3.6.0 functions serve process-report --env-file supabase/functions/.env.local
```

En otra terminal, inicia la aplicación en [localhost:3000](http://localhost:3000).

```bash
npm run dev
```

Auth requiere confirmación de correo para el registro normal. La bandeja de correo local se puede abrir en [localhost:54324](http://localhost:54324). El seed crea tres cuentas ficticias preconfirmadas para la demo.

```bash
ALLOW_DEMO_SEED=1 npm run seed:demo
```

El seed usa `.env.demo.local` para las contraseñas generadas. El archivo está excluido de Git. Puedes proporcionar `DEMO_ANA_PASSWORD`, `DEMO_DIEGO_PASSWORD` y `DEMO_VISITOR_PASSWORD` en el entorno y, opcionalmente, sus variables `*_EMAIL`. Para un destino remoto aislado, define también `DEMO_SUPABASE_PROJECT_REF` y, si la aplicación está desplegada, `DEMO_APP_ORIGIN` con su origen HTTPS. [Guion de la demo](docs/DEMO.md)

## Pruebas

```bash
npm run lint
npm run typecheck
npm run test
npm run build
node scripts/evaluate-demo.mjs
npx supabase@3.6.0 test db
npx playwright install chromium
npm run test:e2e
# Con Supabase, la Edge Function y el seed activos
E2E_SUPABASE=1 npm run test:e2e
ALLOW_DEMO_SMOKE=1 npm run smoke
```

Playwright prueba la portada a 360 px incluso sin Supabase. La opción de integración usa tres contextos de navegador con sesiones independientes. El smoke publica reportes sintéticos y comprueba el flujo hasta la devolución, incluyendo Realtime y acceso directo a PostgREST y Storage. Consulta el registro de ejecución y dependencias pendientes. [Estado de implementación](docs/STATUS.md)

En un stack local desechable, usa `npx supabase@3.6.0 db reset` para probar las migraciones desde cero. Para regenerar los tipos tras aplicar las migraciones, ejecuta `npx supabase@3.6.0 gen types typescript > src/types/database.generated.ts`.

## Despliegue en Supabase y Vercel

1. Crea o selecciona un proyecto Supabase autorizado. En Auth, configura la URL de tu sitio y permite la URL exacta `https://tu-dominio/auth/callback`. Configura SMTP para el registro público y usa un proyecto aparte para el demo. [Redirecciones de Auth](https://supabase.com/docs/guides/auth/redirect-urls)
2. Vincula el proyecto, revisa las migraciones y aplícalas al destino confirmado. CLI 3 distingue la base remota con `--remote`. [CLI v3 y destinos remotos](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3)

   ```bash
   npx supabase@3.6.0 login
   npx supabase@3.6.0 link --project-ref "<project-ref>"
   npx supabase@3.6.0 db push --remote --dry-run
   npx supabase@3.6.0 db push --remote
   ```

3. Para el entorno real, configura `AI_MODE=live`, `OPENAI_API_KEY`, `AI_VISION_MODEL` y `AI_EMBEDDING_MODEL=text-embedding-3-small` en un archivo local bajo `supabase/functions/`, cuyo nombre comience por `.env`. Elige un modelo de visión disponible que admita imagen y salida estructurada. Configura los secretos y despliega la función. La función verifica el JWT del usuario mediante Supabase Auth antes de consultar o escribir datos. [Secretos de Edge Functions](https://supabase.com/docs/guides/functions/secrets) · [Despliegue de la función](https://supabase.com/docs/guides/functions/deploy)

   ```bash
   npx supabase@3.6.0 secrets set --env-file supabase/functions/.env.production
   npx supabase@3.6.0 functions deploy process-report
   ```

4. Importa este repositorio en Vercel con el preset Next.js y Node.js 22. Configura `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVER_KEY`, `APP_ORIGIN` y `AI_MODE` de acuerdo con el entorno. Separa las variables de Production y Preview si tienen proyectos distintos. Usa el origen HTTPS exacto para cada entorno con formularios habilitados. La clave `OPENAI_API_KEY` vive en Supabase. [Variables de Vercel](https://vercel.com/docs/environment-variables)
5. Ejecuta el smoke con cuentas ficticias en el destino aislado. Prueba un análisis de foto consentida en modo live para comprobar permisos, modelo y tiempos con tu configuración.

Vercel limita por defecto los cuerpos de sus funciones a 4.5 MB, incluidos los campos del formulario. La interfaz reduce las fotos de más de 4 MB antes de enviarlas, con un máximo de entrada de 5 MiB. Para solicitudes directas a la API desplegada, envía fotos de hasta 4 MB. El servidor valida JPEG, PNG y WebP y recodifica las fotos para retirar metadatos. [Límites de Vercel Functions](https://vercel.com/docs/functions/limitations#request-body-size)
