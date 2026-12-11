# Demostración de FindIt AI

## Preparación

Arranca la aplicación, Supabase y `process-report` siguiendo el [README](../README.md). Confirma que la interfaz y la función usan el mismo `AI_MODE`. Para ensayar sin credenciales de un proveedor, usa `demo` en el entorno aislado. Para una ejecución live, verifica con una foto sintética que el proveedor de visión responda antes de presentar.

```bash
ALLOW_DEMO_SEED=1 npm run seed:demo
```

Abre tres perfiles de navegador separados para conservar las sesiones individuales.

| Cuenta | Correo de prueba predeterminado | Participación |
| --- | --- | --- |
| Ana Demo | `findit-ana@demo.example.com` | Tiene un reporte perdido activo |
| Diego Demo | `findit-diego@demo.example.com` | Publica el objeto encontrado en vivo |
| Visitante Demo | `findit-visitante@demo.example.com` | Comprueba el aislamiento |

Las contraseñas generadas están en `.env.demo.local`. El seed añade nueve distractores sintéticos. Para repetir la presentación el mismo día después de cerrar la devolución, vuelve a correr el seed con las mismas cuentas para restaurar un reporte perdido activo. Si queda una coordinación abierta de un ensayo incompleto, cancélala desde el chat antes de comenzar.

## Guion de tres minutos

1. **0:00–0:30**. Muestra el reporte de Ana, «Audífonos inalámbricos negros». Indica que la descripción pública, la fecha y la zona ayudan a encontrar el objeto. Abre sus notificaciones y conserva la pestaña.
2. **0:30–1:10**. En la sesión de Diego, publica «Auriculares Bluetooth negros» como encontrado, en Electrónica. Usa la descripción «Auriculares Bluetooth negros grandes con diadema y estuche», color negro, fecha de hoy y zona Biblioteca del campus. Espera a que termine el análisis.
3. **1:10–1:40**. Vuelve a la pestaña de Ana para mostrar la alerta. Abre la comparación y lee las razones de coincidencia. Presenta el puntaje como similitud. Muestra que el chat aparece al aceptar desde ambas cuentas.
4. **1:40–2:20**. En el chat, acuerda un encuentro en la recepción. Confirma la entrega desde cada sesión. Muestra que ambos reportes pasan a recuperados y el historial queda disponible para los participantes.
5. **2:20–3:00**. Abre la misma URL de chat con Visitante Demo. Muestra la denegación y explica cómo Supabase combina Auth, RLS, PostGIS, pgvector, Storage, Realtime y la Edge Function.

En modo demo, el hash de texto produce el vector y Supabase ejecuta los filtros, transacciones y eventos. Si usas una grabación, indica la fecha y el modo de la ejecución grabada.

## Evaluación sintética del vector de texto

`node scripts/evaluate-demo.mjs` usa el extractor de vocabulario y el vector del modo demo directamente. Compara 15 búsquedas con 35 candidatos, incluidos 20 distractores independientes del par usado en el pitch. Propone hasta cinco resultados por búsqueda con similitud de coseno de al menos `0.55`.

| Métrica | Resultado observado |
| --- | --- |
| Recall@5 | 15 de 15 pares |
| Precisión entre sugerencias | 15 de 25 sugerencias |
| Falsos positivos | 10 sugerencias |
| p50 de cada vector | 0.224 ms sobre 50 observaciones |
| p95 de cada vector | 1.659 ms sobre 50 observaciones |

La medición cubre el componente de texto de `demo-hash-v1` en Node.js 22.23.1. La latencia se refiere a la preparación y generación del vector. La evaluación del puntaje SQL completo, la latencia extremo a extremo y el modo live requieren un stack Supabase en ejecución. [Estado de verificación](STATUS.md)
