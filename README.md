# Bioinstituto Erik Arias · Plataforma de alumnos

Plataforma académica privada en **alumnos.bioinstitutoerikarias.com**:
- clases grabadas (YouTube "no listado", reproducidas dentro de la plataforma);
- enlace permanente a Zoom para cursos en vivo;
- **venta de cursos y eventos (en línea y presenciales) desde la propia plataforma**: Stripe (tarjeta, Apple Pay, Google Pay, OXXO), Mercado Pago y PayPal;
- **pagos de tu sitio Wix (erikarias.com) y de Hotmart sincronizados solos**;
- eventos presenciales con folio, lugar privado para quien pagó y correo de confirmación;
- descarga de alumnos e inscritos en Excel/CSV (lista para importar en Wix → Contactos);
- control de acceso por pago de mensualidad;
- panel de administración.

| Pieza | Herramienta |
|---|---|
| Aplicación web | Next.js 15 (en `src/`) |
| Base de datos, usuarios y seguridad | Supabase (`supabase/migrations/`) |
| Alojamiento | Netlify (`netlify.toml`) |

## Cómo funciona el acceso

Cada inscripción (alumno + curso) tiene un **tipo de acceso**:

| Tipo | Regla |
|---|---|
| **Mensualidades** | Acceso mientras `acceso hasta` no haya vencido. Cada pago registrado suma 1 mes. **Sin días de gracia.** Al completar todas las mensualidades del curso, el acceso queda **de por vida**. |
| **Pago completo** | Acceso de por vida. No depende de mensualidades. |
| **Beca / Cortesía** | Sin fecha = permanente. Con fecha = hasta esa fecha. |
| **Retirado** | Sin acceso, sin importar pagos. |

La regla vive en la base de datos (`public.enrollment_active`). Aunque alguien manipule la página, Supabase no le entrega las clases ni el enlace de Zoom si su acceso no está vigente.

## Cursos y eventos

En *Admin → Cursos y eventos → + Crear* eliges el **tipo**:

| Tipo | Al pagar |
|---|---|
| **En línea · en vivo** | Entra a la academia: enlace permanente de Zoom, grabaciones y materiales. |
| **En línea · grabado** | Entra a la academia: grabaciones y materiales. |
| **Presencial** | Recibe por correo su **folio**, el lugar, la dirección, el mapa y las indicaciones. Todo queda también en su cuenta. La dirección exacta solo la ven quienes pagaron. |
| **Membresía** | Acceso mientras siga pagando (mensual con cobro automático, o pago anual = 12 meses). Nunca se vuelve "de por vida". |

Cada uno tiene precio completo (o boleto) y/o mensualidad, moneda, fechas, ciudad, **cupo** (al llenarse se cierra la venta) y la casilla **A la venta**. La página pública es **alumnos.bioinstitutoerikarias.com/inscripcion**, con filtros *En línea* / *Presencial*.

En la ficha de cada evento ves a los inscritos con folio y teléfono, puedes **descargar la lista** y **reenviar la información a todos** (por ejemplo, si cambia el salón).

## Cómo funcionan los pagos

Hay tres entradas y todas terminan igual: se crea la cuenta (con correo de invitación), se inscribe al alumno y se extiende su acceso.

```
1. Esta plataforma: /inscripcion/<curso> → Stripe / Mercado Pago / PayPal → aviso a /api/webhooks/<procesador>
2. Wix (erikarias.com): Planes de precios vinculados al curso → /api/webhooks/wix (al instante y cada 15 min)
3. Hotmart: producto vinculado al curso → /api/webhooks/hotmart
```

- **Mensualidad:** se cobra sola cada mes.
  - El acceso llega hasta el fin del periodo pagado, más un margen técnico de 12 h (`SUBSCRIPTION_MARGIN_HOURS`).
  - Si el cobro falla, **no hay días de gracia**: el acceso vence solo.
  - Al completar las mensualidades del curso, el acceso queda **de por vida** (y en Stripe/Mercado Pago/PayPal la suscripción se cancela sola).
- **Pago completo / boleto:** un cobro. En cursos en línea, acceso de por vida.
- **Reembolso o contracargo:** se retira el acceso. Puedes restaurarlo desde la ficha del alumno.
- **Cambio de forma de pago:** si se reinscribe con otro medio o paga completo teniendo mensualidad, la suscripción anterior se cancela para no cobrar doble.
- **Pedidos de Wix:** cada cobro de un plan recurrente cuenta como una mensualidad; un pago único por N meses cuenta como N; un pago único sin vencimiento o un plan gratis es curso completo.
- Todo es **idempotente** (un pago que llega dos veces no cuenta doble). Lo que falla aparece en *Admin → Pagos* con botón **Reprocesar**.

## Tu base de alumnos en Wix

- *Admin → Alumnos → Descargar todos* genera un CSV (abre en Excel) con nombre, apellido, correo, teléfono y una etiqueta por curso.
  Para pasarlo a Wix: **Contactos → Importar → archivo CSV** y relaciona las columnas.
- En cada curso o evento: *Descargar lista* (con folio, forma de pago y estado).

## Membresías

Puedes crear todas las membresías que quieras (*Admin → Cursos y eventos → + Crear → Tipo: Membresía*). Cada una incluye lo que tú elijas:

- **Videos exclusivos:** se agregan como clases en la misma membresía (YouTube no listado).
- **Cursos completos:** marca en *“Solo si es membresía: qué incluye”* los cursos grabados o en vivo que da.
- **Chat con el clon de Erik:** casilla *“Incluye el clon de Erik”*.

Precio **mensual** (cobro automático; el miembro puede cancelar la renovación desde *Mi cuenta* y conserva el acceso hasta el fin del mes pagado) y/o **anual** (campo *“Precio completo / boleto / anual”*: un pago = 12 meses, sin renovación automática). Si deja de pagar, pierde el acceso a todo lo incluido, sin días de gracia.

Ejemplo: *Membresía Clon* (solo chat) · *Membresía Alumno* (chat + 2 cursos grabados) · *Membresía Total* (chat + todos los cursos + videos exclusivos).

## Clon de Erik (chat con IA)

En la página pública se llama **Pregúntale a Erik (Clon IA de Erik Arias)**; en el panel de administración sigue apareciendo como *Clon de Erik*.

Un chat donde las personas le preguntan al “clon” de Erik sobre síntomas y situaciones, y responde con su enfoque, en primera persona. Funciona con **Claude** (Anthropic, modelo Claude Opus 5.5).

> **Estado actual: preparado pero oculto.** Mientras no esté la llave de IA y no lo marques como *Abierto al público*, ningún alumno ve enlaces al clon y `/consulta` muestra “Muy pronto”.

- **Página pública:** `alumnos.bioinstitutoerikarias.com/consulta` → la persona escribe nombre y correo, recibe un enlace y entra (se crea su cuenta sola).
- **Gratis:** **1 consulta** por persona (por correo), de hasta N mensajes (tú eliges, por defecto 6). Lo garantiza la base de datos.
- **Ilimitado:** con cualquier membresía o curso vigente que tenga marcada la casilla *“Incluye el clon de Erik”* (con un tope diario anti-abuso, por defecto 60 mensajes).
- Al terminarse la consulta gratis, aparece el botón **“Obtener la membresía”** que lleva a la membresía que elijas.
- **Admin → Clon de Erik:** abrir/cerrar al público, pegar el **documento maestro** de Erik (identidad, método PEA, voz y jerarquía de fuentes), subir su **biblioteca**, ver todas las consultas y el **costo aproximado** del mes.
- **Biblioteca con buscador:** libros, diccionarios y transcripciones (PDF con texto, .txt, .md, .srt, .vtt; muchos archivos a la vez) se parten en fichas y el clon busca solo las que necesita en cada pregunta (búsqueda en español de la base de datos, sin otro servicio ni llave). Cada archivo se marca como *Obra de Erik*, *Clases y videos de Erik*, *Nueva Medicina Germánica* u *Otros autores (solo apoyo)*; los resultados siempre traen primero lo de Erik. Las **sesiones personales y familiares y las clases con alumnos sí entran**, pero antes de guardarse se les quitan los nombres y datos personales de los consultantes (Claude Haiku 5.5, ~1 centavo de dólar por sesión): el clon aprende cómo Erik lleva una consulta, no la historia de la persona.
- **Se actualiza solo desde Google Drive:** cada día a las 00:00 (centro de México) revisa las carpetas que elijas (con subcarpetas): lo nuevo entra, lo modificado se vuelve a leer y lo borrado sale. Lee PDF con texto, Google Docs, .txt, .md, .srt y .vtt. Se omiten solo los archivos que empiezan con `_`.
- **Textos siempre presentes:** para avisos cortos o preguntas frecuentes que el clon debe tener siempre a la mano.
- **Seguridad incluida (no se puede quitar):** dice que es una IA y no Erik en persona; no da diagnósticos médicos; nunca sugiere dejar o cambiar un tratamiento; ante señales de urgencia manda al 911; ante crisis o ideas de hacerse daño da la Línea de la Vida (800 911 2000). Antes de la primera consulta, la persona acepta estas condiciones.
- **Costo:** se paga a Anthropic por uso. Como referencia, cada mensaje cuesta de 5 a 8 centavos de dólar (instrucciones en caché + las fichas encontradas + la respuesta); el tamaño de la biblioteca no cambia el costo. Lo ves en *Admin → Clon de Erik*.

## Fases

- [x] **Fase 1:**
  - inicio de sesión, invitación por correo y recuperación de contraseña;
  - mis cursos, clases grabadas con progreso, Zoom y mi cuenta;
  - admin: resumen de vencimientos, alumnos, inscripciones, registro de pagos, cursos, clases y Zoom.
- [x] **Fase 2 (código listo; falta conectar tus cuentas):**
  - venta propia de cursos y eventos (Stripe, Mercado Pago, PayPal), página pública con cupo;
  - eventos presenciales con folio, lugar privado y correo de confirmación;
  - sincronización automática con Wix (Planes de precios) y Hotmart;
  - descargas CSV para Excel / Wix;
  - admin de pagos con estado de la sincronización y reprocesos.
- [x] **Clon de Erik y membresías** (código listo; falta la llave de Anthropic y el material de Erik):
  - chat con IA con 1 consulta gratis y consultas ilimitadas con membresía;
  - membresías mensuales o anuales que incluyen videos, cursos y/o el chat.
- [ ] Enviar alumnos a Wix Contactos automáticamente (sin descargar/importar).
- [ ] Correos de aviso (pago fallido, acceso por vencer).
- [ ] Pago incrustado en la página (sin pasar a la ventana del procesador).
- [ ] **Fase 3:** documentos y tareas (entregas y calificación).
- [ ] **Fase 4:** foro por curso y blog / avisos del director.
- [ ] **Fase 5:** marca final, revisión en celular y migración de alumnos actuales.

---

## Puesta en marcha (una sola vez)

### 1. Supabase (base de datos y usuarios)

1. Crea una cuenta en https://supabase.com y un proyecto nuevo:
   - nombre: `bioinstituto-alumnos`;
   - región: la más cercana a tus alumnos (p. ej. *East US*);
   - guarda la contraseña de la base de datos.
2. **SQL Editor → New query:** pega todo el contenido de `supabase/migrations/0001_init.sql` y pulsa **Run**.
   Luego, en otra consulta nueva, pega `supabase/migrations/0002_grants.sql` y pulsa **Run**. Da los permisos sobre las tablas, que los proyectos nuevos de Supabase ya no ponen solos.
   Por último, en otra consulta nueva, pega `supabase/migrations/0003_salon.sql` y pulsa **Run**. Crea módulos, materiales, bienvenidas, página de venta y los espacios de archivos (`publico` y `materiales`). Se puede volver a correr sin problema.
   Y en otra consulta nueva, `supabase/migrations/0004_cupones.sql`: cupones de descuento. Luego `0005_legal.sql`: textos legales editables (Admin → Textos legales). Y `0006_imagenes.sql`: imágenes adicionales del curso. Y `0007_pesos.sql` + `0008_tipo_cambio.sql`: cobro en pesos de los cursos en dólares (el precio en pesos se calcula con el tipo de cambio de Admin → Pagos). Y `0009_clon_biblioteca.sql` + `0010_clon_drive.sql` + `0011_clon_anonimizar.sql`: biblioteca, buscador, sincronización con Drive y sesiones sin datos de consultantes del clon de Erik. Y `0012_codigo_alumno.sql`: botón “Próximos eventos” y código de descuento de alumno en el inicio (Admin → Bienvenida general). Y `0013_comunidad.sql`: comunidad privada de cada curso (Admin → Comunidades). Y `0014_renovar.sql`: el alumno paga su mensualidad vencida desde la plataforma y se respeta su día de pago. Y `0015_clon_candado.sql`: evita que dos sincronizaciones del clon con Drive corran a la vez.
3. **Authentication → Sign In / Providers:**
   - desactiva **"Allow new users to sign up"** (solo tú das de alta alumnos);
   - deja *Email* activado.
4. **Authentication → URL Configuration:**
   - Site URL: `https://alumnos.bioinstitutoerikarias.com`
   - Redirect URLs: agrega `https://alumnos.bioinstitutoerikarias.com/**` y `http://localhost:3000/**`
5. **Correo (obligatorio antes de invitar alumnos):** el correo de fábrica de Supabase solo envía unos pocos correos y no deja editar las plantillas. Usa tu Gmail (`contacto@erikarias.com`):
   1. En tu cuenta de Google (myaccount.google.com → *Seguridad*) activa la **Verificación en 2 pasos** y crea una **Contraseña de aplicación** (nombre: "Academia"). Copia las 16 letras.
   2. En Supabase → **Authentication → Emails → Set up SMTP**: Host `smtp.gmail.com`, Port `465`, Username `contacto@erikarias.com`, Password = la contraseña de aplicación, Sender email `contacto@erikarias.com`, Sender name `Bioinstituto Erik Arias`.
6. **Authentication → Emails** (ya con SMTP): en *Invite user* y *Reset Password* cambia el asunto y, en *Body → Source*, pega `supabase/email-templates/invitacion.html` y `recuperar.html`.
7. **Tu usuario administrador:**
   1. En **Authentication → Users → Add user → Create new user**, escribe tu correo y una contraseña y marca *Auto confirm*.
   2. En **SQL Editor** ejecuta:
      ```sql
      update public.profiles set role = 'admin' where email = 'TU-CORREO@ejemplo.com';
      ```
8. **Project Settings → API:** copia *Project URL*, la llave `anon public` y la llave `service_role`. Esta última es secreta.

### 2. Netlify (publicar la página)

1. Netlify → **Add new site → Import an existing project → GitHub** → elige este repositorio.
2. Netlify detecta Next.js solo. No cambies los comandos.
3. **Site configuration → Environment variables:** agrega las variables de `.env.example` con los valores del paso 1.8.
4. **Deploy.** Te dará una dirección tipo `bioinstituto-alumnos.netlify.app`. Prueba ahí primero.

### 3. Conectar los pagos y el correo

Pon cada valor en Netlify (*Site configuration → Environment variables*) y vuelve a publicar (*Deploys → Trigger deploy*). **Nunca pegues estas llaves en un chat ni en GitHub.** Un medio de pago sin llaves no aparece como opción.

**Stripe** (tarjetas, Apple Pay, Google Pay, OXXO)
1. *Developers → API keys:* copia la **Secret key** → `STRIPE_SECRET_KEY`.
2. *Developers → Webhooks → Add endpoint:*
   - URL: `https://alumnos.bioinstitutoerikarias.com/api/webhooks/stripe`;
   - eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `charge.refunded`, `charge.dispute.created`;
   - copia el **Signing secret** → `STRIPE_WEBHOOK_SECRET`.
3. *Settings → Payment methods:* activa Apple Pay, Google Pay y OXXO.
4. *Settings → Branding:* sube tu logo y colores (así se ve la ventana de pago).
5. *Settings → Billing → Customer portal:* guarda la configuración y permite actualizar el método de pago (botón "Actualizar tarjeta").

**Mercado Pago**
1. *Tus integraciones → Crear aplicación* (Checkout Pro + Suscripciones) → *Credenciales de producción* → **Access token** → `MP_ACCESS_TOKEN`.
2. *Webhooks:* URL `https://alumnos.bioinstitutoerikarias.com/api/webhooks/mercadopago`; eventos **Pagos** y **Planes y suscripciones**; copia la **clave secreta** → `MP_WEBHOOK_SECRET`.

**PayPal**
1. developer.paypal.com → *Apps & Credentials* → modo **Live** → *Create App* → **Client ID** y **Secret** → `PAYPAL_CLIENT_ID` y `PAYPAL_CLIENT_SECRET`.
2. En la app → *Add Webhook*: URL `https://alumnos.bioinstitutoerikarias.com/api/webhooks/paypal`; eventos `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.SALE.COMPLETED`, `PAYMENT.SALE.REFUNDED`, `PAYMENT.SALE.REVERSED`, `CUSTOMER.DISPUTE.CREATED`; copia el **Webhook ID** → `PAYPAL_WEBHOOK_ID`.

**Correo de confirmación** — para enviar folio, lugar e indicaciones (usa la misma contraseña de aplicación de Gmail del paso 1.5)
- `SMTP_HOST` = `smtp.gmail.com`, `SMTP_PORT` = `465`, `SMTP_USER` = `contacto@erikarias.com`, `SMTP_PASSWORD` = la contraseña de aplicación.
- `EMAIL_FROM` = `Bioinstituto Erik Arias <contacto@erikarias.com>`, `EMAIL_REPLY_TO` = `contacto@erikarias.com`.
- Gmail permite unos 2,000 correos al día. Si algún día necesitas más, se puede cambiar a Resend (`RESEND_API_KEY`) sin tocar el código.
Sin esto la plataforma funciona igual, pero la información solo se ve en la cuenta del alumno.

**Antes de vender:** revisa y completa los textos de `src/app/legal/[slug]/page.tsx` (términos, privacidad, reembolsos).

**Wix (erikarias.com)**
1. Entra a **https://manage.wix.com/account/api-keys** (Administrador de API keys de tu cuenta Wix) → *Generar API key*.
   - Nombre: `Academia`.
   - Sitio: solo **Erik Arias**.
   - Permisos: **Planes de precios (Pricing Plans)** y **Contactos**, ambos de lectura si te da la opción.
   - Copia la key → variable `WIX_API_KEY`.
2. `WIX_SITE_ID` = `c04e3ad0-3bc2-4819-9e44-82c9faad97db` (el ID de tu sitio erikarias.com).
3. Inventa una clave larga (por ejemplo, 40 letras y números al azar) → `WIX_SYNC_SECRET`.
4. Publica. La revisión cada 15 minutos arranca sola (`netlify/functions/sync-wix.mts`).
5. *(Opcional, para que sea instantáneo)* En Wix → **Automatizaciones → + Crear automatización → Empezar desde cero**:
   - Disparador: **Planes de precios → se compra un plan** (puedes repetir con "se cancela un plan").
   - Acción: **Enviar solicitud HTTP** · método **POST** · URL `https://alumnos.bioinstitutoerikarias.com/api/webhooks/wix?key=<tu WIX_SYNC_SECRET>`.
   - Cuerpo: cualquiera (la academia vuelve a consultar a Wix; no confía en el contenido del aviso). **Activa.**
6. En *Admin → Cursos → (curso) → Datos del curso* marca los planes de Wix de ese curso y pon el enlace de pago/renovación (la página del plan en erikarias.com).
7. *Admin → Pagos → Sincronizar ahora*. La primera vez usa **Importar historial completo**.

> **Importante:** al vincular un plan, todos sus compradores con pago vigente (o que ya completaron) reciben la invitación a la academia. Revisa bien qué planes vinculas.
> En los planes recurrentes de Wix, si activaste un *periodo de gracia* para pagos fallidos, la academia no lo respeta: corta el acceso al terminar el mes pagado (como pediste, sin días de gracia).

**Hotmart**
1. *Herramientas → Webhook (API y notificaciones) → Configuración:*
   - URL: `https://alumnos.bioinstitutoerikarias.com/api/webhooks/hotmart`;
   - versión **2.0.0**;
   - eventos: compra aprobada, compra completa, reembolso, contracargo.
2. Copia tu **Hottok** → `HOTMART_HOTTOK`.
3. En *Admin → Cursos → (curso)* escribe el **ID de producto Hotmart** de ese curso.
4. En productos de suscripción, configura en Hotmart el número de cobros igual al número de mensualidades del curso.

#### Clon de Erik — Anthropic (Claude)

1. Crea una cuenta en **console.anthropic.com** (es distinta de claude.ai) y agrega un método de pago en *Billing*. Recomendado: pon un **límite de gasto mensual** en *Limits*.
2. *API Keys → Create Key* → copia la llave → en Netlify: `ANTHROPIC_API_KEY`. **No la pegues en ningún chat.**
3. Vuelve a publicar el sitio (Netlify → *Deploys → Trigger deploy*).
   Nota: Netlify puede poner por su cuenta `ANTHROPIC_API_KEY` (su *AI Gateway*, cobrado en créditos de Netlify). Si usas tu propia llave, la tuya tiene prioridad. Mientras el clon esté cerrado al público, nadie más que el admin lo ve.
4. En Supabase → *SQL Editor*, corre `supabase/migrations/0009_clon_biblioteca.sql` (crea la biblioteca y el buscador).
5. En *Admin → Clon de Erik*: pega tu documento maestro, sube la biblioteca (tu diccionario y libros como *Obra de Erik*, las transcripciones como *Clases y videos*, los textos de Hamer como *NMG*, los demás diccionarios como *Otros autores*), pruébalo tú (funciona aunque esté cerrado al público) y cuando te guste marca **Abierto al público**.
6. Correo del enlace de acceso: si ya configuraste el correo (Gmail o Resend), sale con el diseño de Bioinstituto Erik Arias. Si no, Supabase manda su correo estándar; en ese caso, en Supabase → *Authentication → URL Configuration → Redirect URLs* agrega `https://alumnos.bioinstitutoerikarias.com/auth/confirm**`.

#### Clon de Erik — Google Drive (para que se actualice solo)

Con esto el clon lee tus carpetas de Drive cada día a las 00:00 (centro de México): lo que subas entra solo a la biblioteca, lo que cambies se vuelve a leer y lo que borres sale.

1. Entra a **console.cloud.google.com** con tu cuenta de Google → crea un proyecto (p. ej. “Clon Erik”).
2. *APIs y servicios → Biblioteca* → busca **Google Drive API** → **Habilitar**.
3. *IAM y administración → Cuentas de servicio → Crear cuenta de servicio* (nombre: “clon”). No necesita roles.
4. Entra a la cuenta creada → *Claves → Agregar clave → Crear clave nueva → JSON*. Se descarga un archivo.
5. En Netlify → *Environment variables* → `GOOGLE_SERVICE_ACCOUNT_JSON` → pega **todo** el contenido de ese archivo. **No lo pegues en ningún chat.** Vuelve a publicar el sitio.
6. En Supabase → *SQL Editor*, corre `supabase/migrations/0010_clon_drive.sql`.
7. En *Admin → Clon de Erik → Actualización automática desde Google Drive* aparece el correo de la cuenta (termina en `iam.gserviceaccount.com`). En Drive, **comparte** cada carpeta con ese correo como *Lector* y pega el enlace de cada carpeta en su casilla: *Obra de Erik*, *Clases y videos* (p. ej. tu carpeta “Transcripciones”), *Nueva Medicina Germánica* y *Otros autores*.
8. Espera unos minutos. La tarea programada `clon-drive` corre una vez al día, a las 00:00 del centro de México (06:00 UTC), la hora de menos tráfico: correr cada minuto saturó la base de datos. Lanza `clon-drive-background` (hasta ~13 minutos) si el plan de Netlify permite funciones de fondo; si no, trabaja ~22 s. **Sincronizar ahora** lanza la misma vuelta larga a mano. Para apagarla: variable `CLON_DRIVE_AUTO` = `off` en Netlify. Las sesiones con consultantes tardan más porque se les quitan los datos personales con IA. Si un archivo falla, se reintenta a las 3 horas y no detiene a los demás.

> Las respuestas tardan unos segundos. Si en Netlify alguna respuesta larga se corta, aparece el botón **Reintentar**; si pasa seguido, avísame para ajustar.

### 4. Dominio `alumnos.bioinstitutoerikarias.com`

1. En Netlify: **Domain management → Add a domain → `alumnos.bioinstitutoerikarias.com`**.
2. Agrega este registro DNS en donde se administra `bioinstitutoerikarias.com`:

   | Tipo | Nombre / Host | Valor |
   |---|---|---|
   | CNAME | `alumnos` | `bioinstituto-alumnos.netlify.app` (tu dirección de Netlify) |

   - **Si el dominio está en Wix:** Wix → *Dominios* → ⋯ junto al dominio → *Administrar registros DNS* → *CNAME* → *Agregar registro*.
   - **Si el dominio usa Netlify DNS:** Netlify → *Domains* → `bioinstitutoerikarias.com` → *Add new record*.
3. En 10 minutos a unas horas el subdominio responde y Netlify activa el candado (HTTPS) automáticamente.

> El sitio principal (`bioinstitutoerikarias.com`) **no se toca**. Solo se agrega el subdominio `alumnos`.

---

## Uso diario (administrador)

- **Nuevo alumno:** *Admin → Alumnos → + Agregar alumno*. Puedes inscribirlo y registrar su primer pago en el mismo paso. Le llega un correo para crear su contraseña.
- **Nuevo curso o evento a la venta:** *Admin → Cursos y eventos → + Crear*, pon precio, cupo y marca **A la venta**. Comparte `alumnos.bioinstitutoerikarias.com/inscripcion/<nombre>`. En presenciales, llena *Lugar del evento*.
- **Si también lo vendes en Wix o Hotmart:** marca el plan de Wix o escribe el ID de producto de Hotmart en el mismo curso.
- **Pagos:** se aplican solos. Revísalos en *Admin → Pagos* (incluye quién empezó a pagar y no terminó).
- **Pasar alumnos a Wix:** *Admin → Alumnos → Descargar todos* e impórtalo en Wix → Contactos.
- **Pago fuera de línea (transferencia, efectivo):** en la ficha del alumno → *Registrar pago* (+1 mes).
- **Alguien pagó todo el curso:** en la ficha → *Editar acceso* → tipo **Pago completo**. Ya no depende de mensualidades.
- **Clases:**
  1. Sube el video a YouTube como **No listado**.
  2. En *Admin → Cursos → (curso) → Agregar clases*, pega `Título | enlace`, una clase por línea.
- **Clon de Erik:** *Admin → Clon de Erik*. Agrega material nuevo cuando grabes clases o respondas preguntas frecuentes; revisa de vez en cuando las consultas para afinar la personalidad.
- **Nueva membresía:** *Admin → Cursos y eventos → + Crear → Tipo: Membresía*, marca lo que incluye, pon precio mensual y/o anual y **A la venta**.
- **Zoom:** *Admin → Cursos → (curso) → Clase en vivo*. Si el enlace se filtra, cámbialo ahí y todos los alumnos con acceso ven el nuevo.

## Desarrollo local

```bash
cp .env.example .env.local   # y llena los valores
npm install
npm run dev                  # http://localhost:3000
```
