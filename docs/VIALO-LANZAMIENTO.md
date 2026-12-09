# VIALO — lanzamiento urgente

Requerimientos iniciales confirmados: Starken 10 (Pudahuel, Las Condes, San Bernardo, Príncipe de Gales); Chilexpress 15 (ENEA y San Bernardo). Furgones y camiones propios. Pago por entrega; sin inventar montos. Son metas iniciales, no vacantes en tiempo real.

## Publicar hoy, sin landing pública
Facebook/Instagram: Meta Business Suite > Crear publicación > elegir VIALO y vialo.cl > pegar texto > añadir pieza gráfica propia > publicar/programar. CTA temporal: mensaje privado. Difusión manual en grupos de transporte que lo permitan. No usar logotipos de clientes sin permiso ni insinuar representación oficial. Sin anuncios pagados.

## Landing
Reutiliza mrb-recruit-landing; Vite/React y POST /api/recruit/applicants. Para Starken se conserva Starken - Hub Las Condes y se identifican los demás hubs por separado. Para Chilexpress se mantiene el nombre de operación existente y se incluye el centro en observacion. El formulario distingue origen declarado; las UTM no prueban la fuente ni una campaña pagada. El POST acepta solo cuatro etiquetas de campaña de texto (Source, Medium, Campaign, Content), hasta 160 caracteres después de quitar espacios extremos, con letras y números y separadores de etiqueta seguros. Descarta cada etiqueta inválida por separado, no la postulación. Estas etiquetas no determinan permisos, consentimiento ni seguimiento interno, y el alta de Red no las guarda. Consentimiento de contacto registrado en observacion; no autoriza envíos masivos. El formulario no pide RUT ni documentos.

Configuración: crear .env.local con VITE_RECRUIT_API_URL apuntando a endpoint HTTPS real de producción; nunca exponer INTERNAL_API_TOKEN en frontend. Sin URL válida el formulario falla de forma explícita. La marca usa un wordmark temporal y favicon provisional hasta incorporar archivos originales.

Prueba local: en mrb-recruit-landing ejecutar npm ci, npm run lint, npm run build, npm run dev. Usar backend de pruebas, no producción. Verificar los seis centros, UTM, teléfono, consentimiento, respuesta 201 con identificador, aparición en Recruit, y mensajes de error con API caída. Confirmar que GET/PUT/PATCH administrativos requieren autenticación y que no hay acceso público a registros; configurar protección contra abuso, deduplicación, CORS/orígenes y política de privacidad antes de publicar. Revisar compatibilidad de filtros y seguimiento. Revisar branding y condiciones con operador autorizado. No despliegue hasta completar pruebas.

## n8n
Importar automation/vialo/01-borradores-n8n.json. Ejecutar manualmente. Genera dos borradores sin publicar, active=false, horario 08:00 America/Santiago. Los cupos pendientes son null hasta verificar; el flujo no afirma números actuales. Para producción añadir fuente real de cupos confirmados, cola persistente con clave única draftId + canal, revisión/aprobación, conexión autorizada a Meta, registro de publicación, manejo de errores y cancelación cuando se cubra cada operación. Nunca almacenar credenciales en el repo. TikTok requiere integración autorizada separada.

## Cierre
No se ha desplegado ni activado ningún workflow; no se ha publicado contenido desde este cambio. Revisar estado de la rama candidata y PR de Control Tower antes de fusionar. Probar desde un celular externo antes de compartir la URL.
