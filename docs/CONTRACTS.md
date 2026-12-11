# Contratos P0

Los DTO públicos y las rutas siguen las secciones 9.1 y 9.2 de AGENTS.md. El BFF usa la identidad verificada de Supabase Auth y responde con `{data}` o `{error:{code,message}}`. El navegador consulta las APIs desde el mismo origen y usa Postgres Changes para alertas y chat.

El endpoint adicional `POST /api/reports/:id/process` invoca `process-report` con el JWT autenticado. La conversación devuelve `id`, `matchId`, `otherDisplayName`, `closedAt`, `myConfirmed`, `otherConfirmed` y `createdAt`.

Las RPC usan argumentos con prefijo `p_`. Las operaciones de reporte aceptan un payload camelCase y devuelven una fila `reports`. `claim_analysis` devuelve estado y, con lease adquirido, token, revisión y campos públicos mínimos. `finish_analysis_and_match` recibe el vector serializado, el modelo y el modo, y devuelve el número de nuevos candidatos. Las mutaciones de match y mensajes devuelven sus filas respectivas. PostgREST transporta los errores de negocio mediante códigos `PT404`, `PT409` y `PT429`.
