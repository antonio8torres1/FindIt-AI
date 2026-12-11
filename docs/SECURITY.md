# Privacidad y seguridad

## Acceso y verificación

Supabase Auth verifica la identidad en el servidor. Las mutaciones del BFF usan el origen configurado en `APP_ORIGIN`, comprueban el tipo y tamaño de los cuerpos que leen y usan RPC privadas para transiciones de estado. Las API devuelven proyecciones explícitas y encabezados `no-store`.

Las políticas de Postgres permiten consultar el perfil, los reportes y las alertas propias, además de las conversaciones y mensajes en que participa la cuenta. Las mutaciones se procesan con comprobación de actor en el servidor y las RPC de negocio quedan restringidas a `service_role`. Realtime publica únicamente mensajes y alertas, sujetos a las mismas políticas. La función `process-report` verifica el JWT en Supabase Auth y reclama cada reporte por identidad, revisión y lease. El gateway usa `verify_jwt=false` para que la comprobación viva en un solo flujo compatible con las claves modernas. [Autorización de Edge Functions](https://supabase.com/docs/guides/functions/auth-headers)

El BFF limita los datos públicos de documentos a una descripción genérica, rechaza patrones comunes de información personal y guarda coordenadas redondeadas a dos decimales. Esos controles complementan las indicaciones del formulario. Los detalles privados de un reporte quedan fuera de las proyecciones de terceros y del análisis.

## Fotos y proveedor

Las fotos se decodifican y recodifican como WebP sin EXIF. El bucket privado admite únicamente la salida WebP del servidor. El BFF verifica propiedad o visibilidad y consentimiento vigentes antes de emitir una URL con 60 segundos de vigencia. Los enlaces emitidos pueden seguir funcionando hasta que venzan. Cambiar o retirar una foto actualiza primero la referencia del reporte y después elimina el objeto anterior.

La función de Edge envía a OpenAI la imagen saneada cuando hay consentimiento en modo live. Para el embedding descarta el texto libre y selecciona vocabulario de objetos y atributos. Las respuestas del análisis visual se validan y sus atributos se filtran antes de persistir. El vocabulario limitado puede omitir rasgos útiles, en especial marcas y términos poco frecuentes. El filtro automático puede pasar por alto información personal visible. La solicitud de visión usa `store: false`, una opción de la API sujeta a la configuración y condiciones de retención de la cuenta. [Controles de datos de OpenAI](https://developers.openai.com/api/docs/guides/your-data)

## Operación del piloto

Las denuncias quedan disponibles para revisión manual del equipo autorizado. Un reporte denunciado se oculta de la vista Explorar de la cuenta que lo denunció. La coordinación puede cancelarse y el chat permanece como historial de los participantes. Para la entrega se recomienda usar una recepción o punto público, verificar un rasgo que no figura en los reportes y evitar compartir datos personales.

Antes de abrir el piloto, el operador debe definir el canal de solicitud de borrado, aprobar plazos de retención y configurar una tarea de purga. Como punto de partida operativo, revisar reportes activos a los 90 días y eliminar fotos, chats e historiales cerrados tras 30 días, salvo denuncias pendientes que requieran una revisión con plazo documentado. La versión del hackathon tiene archivado y retiro de fotos por interfaz. La eliminación de cuenta y el vencimiento automático quedan a cargo del operador.

En una eliminación de cuenta autorizada, localizar las fotos vinculadas al usuario y sus archivos huérfanos y borrarlos con la API de Storage. Después, borrar la cuenta en Auth. Las claves foráneas propagan la eliminación a los reportes, candidatos, chats, alertas y denuncias relacionados. Aplicar la retención configurada a copias de seguridad según el entorno. Revisar alertas de `STORAGE_CLEANUP_FAILED` y reconciliar periódicamente las rutas de Storage con las filas de reportes, con margen de tiempo para cargas en curso.
