# Decisiones

- Next.js App Router con TypeScript estricto para poder desplegar la aplicación en Vercel. Supabase concentra Auth, datos, Storage, Realtime y ejecución del pipeline.
- La prioridad de diseño indicada por el usuario es la referencia oscura. Se conserva el acento verde y se adapta el diseño de catálogo a una comunidad de objetos perdidos.
- El flujo funciona con zonas de referencia y fechas civiles de El Salvador. Solo se exponen las zonas aproximadas en el tablón.
- El modo demo queda separado del modo live. La aplicación indica el modo demo al configurar `AI_MODE=demo` tanto en Next.js como en la Edge Function.
- Las funciones protegidas validan el JWT en la aplicación. La verificación del gateway se desactiva para admitir claves publicables y JWT de firma vigente.
- Vercel recibe imágenes de hasta 4 MiB desde el navegador, mediante reducción local de fotos grandes. El servidor valida formato real, tamaño y dimensiones y vuelve a codificarlas antes de almacenarlas.
