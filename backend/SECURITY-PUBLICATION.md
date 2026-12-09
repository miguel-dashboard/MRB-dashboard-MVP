# Acceso de operadores

El panel compilado se sirve desde Express en /panel. Una visita sin sesión redirige a /login. La API y el navegador usan el mismo origen. El rol administrador accede a las operaciones y a Recruit. El rol reclutador accede al panel y a las fichas de Recruit. El servidor consulta la cuenta y su rol en MongoDB en cada petición privada. El POST público exacto /api/recruit/applicants sigue disponible desde la landing VIALO.

Configurar MONGODB_URI, PANEL_ORIGIN (origen HTTPS exacto, sin barra final), SESSION_SECRET (secreto aleatorio de al menos 32 bytes) y NODE_ENV=production. Conservar VIALO_IDEMPOTENCY_SECRET. Compilar frontend con npm ci y npm run build antes de iniciar backend/server.js. El navegador recibe una cookie de sesión HttpOnly, SameSite=Strict y Secure. Solo test y development permiten HTTP en localhost o 127.0.0.1. Tras un proxy TLS, restringir el acceso directo a Express y configurar PANEL_TRUSTED_PROXY con la dirección o subred exacta del proxy que sobrescribe X-Forwarded-Proto. Mantener la API y el panel en el mismo origen.

El límite absoluto predeterminado de sesión es ocho horas. SESSION_TTL_SECONDS acepta entre 1 y 86400. El cierre elimina la sesión de MongoDB. Las escrituras con sesión y el login exigen el Origin configurado. El límite de login es de diez intentos fallidos por IP cada quince minutos por proceso. Para múltiples réplicas, configurar un limitador compartido en el ingreso o un almacén compartido antes de habilitarlas.

Aprovisionar desde un proceso privado con acceso a MongoDB. Pasar la contraseña por una tubería desde el gestor de secretos a `node backend/scripts/provision-operator.js USUARIO administrador` o usar el rol `reclutador`. El comando crea una cuenta única. Se requieren al menos 12 caracteres y como máximo 72 bytes. Usar cuentas individuales y retirar el acceso eliminando la cuenta o cambiando su rol en el almacén privado.

INTERNAL_API_TOKEN es opcional y solo autoriza integraciones servidor a servidor de operaciones en las familias de rutas enumeradas en internalAccess.js. El acceso privado de Recruit requiere sesión individual. Mantener las credenciales fuera de VITE, URLs y bundles.
