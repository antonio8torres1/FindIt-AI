# Estado del MVP

| Entrega | Propietario | Estado | Evidencia |
|---|---|---|---|
| Fundaciones y contratos | A0 | DONE | Next.js App Router, DTO, configuración de Vercel y Node 22 |
| Modelo, RLS y matching | A1 | DONE | Cinco migraciones aplicadas en Supabase. RLS activa en nueve tablas, bucket privado, extensiones PostGIS y pgvector |
| Backend, Auth y Edge Function | A2+A3 | DOING | `process-report` desplegada. Procesamiento live y confirmación de correo pendientes de verificación |
| Interfaz y Realtime | A4+A5 | DOING | Pantallas P0, suscripciones de notificaciones y chat. Prueba con dos sesiones pendiente |
| Demo y pruebas | A6 | DOING | Seed, smoke y pruebas Playwright/pgTAP en el repositorio. Evaluación de texto demo ejecutada y documentada |
| Producción en Vercel | A0 | DOING | Proyecto `finditai` con Node 22 y las cinco variables de producción configuradas |

Supabase aloja el esquema desplegado y registra las migraciones con las versiones de este repositorio. Los tipos de `src/types/database.generated.ts` se generaron desde ese esquema. La publicación Realtime expone `messages` y `notifications` con las políticas de sus tablas.

La evaluación offline de `demo-hash-v1` encontró 15 de 15 pares positivos entre los primeros cinco resultados. De 25 sugerencias, 10 fueron falsos positivos. El conjunto incluye 20 distractores. La evaluación cubre la etapa de similitud de texto.

La ejecución local de npm se bloquea por acceso restringido al registro. Vercel resolvió las dependencias al usar npm 11.21.3. El ensayo de punta a punta requiere los secretos de IA, las redirecciones de Auth y cuentas de prueba en un entorno autorizado.
