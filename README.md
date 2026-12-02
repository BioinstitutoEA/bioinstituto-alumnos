# Bioinstituto · Plataforma de alumnos

Plataforma académica privada en **alumnos.bioinstitutoerikarias.com**:
- clases grabadas (YouTube "no listado", reproducidas dentro de la plataforma);
- enlace permanente a Zoom para cursos en vivo;
- **cobro en línea dentro de la plataforma**: tarjeta, Apple Pay y Google Pay (Stripe), Mercado Pago y PayPal;
- **pagos de Hotmart** sincronizados;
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

## Cómo funcionan los pagos

```
/inscripcion/<curso> → elige mensual o completo → paga (Stripe / Mercado Pago / PayPal)
      → el procesador avisa a /api/webhooks/<procesador>
      → se crea la cuenta (correo de invitación), se inscribe y se extiende el acceso
Hotmart → avisa a /api/webhooks/hotmart → mismo proceso (el producto se vincula con "ID de producto Hotmart")
```

- **Mensualidad:** suscripción que se cobra sola cada mes.
  - El acceso llega hasta el fin del periodo pagado, más un margen técnico de 12 h (`SUBSCRIPTION_MARGIN_HOURS`) para que el cobro automático alcance a procesarse.
  - Si el cobro falla, el acceso vence solo.
  - Al pagar todas las mensualidades del curso, la suscripción se cancela automáticamente y el alumno queda con acceso de por vida.
- **Curso completo:** un cobro y acceso de por vida.
- **Reembolso o contracargo:** se retira el acceso automáticamente. Puedes restaurarlo desde la ficha del alumno.
- **Cambio de forma de pago:** si un alumno se reinscribe con otro medio, o paga el curso completo teniendo una mensualidad activa, la suscripción anterior se cancela para no cobrar doble.
- **Bitácora:** cada aviso queda registrado. Los que fallan aparecen en *Admin → Pagos*. Los de Hotmart se pueden reprocesar, por ejemplo después de vincular el producto.

## Fases

- [x] **Fase 1:**
  - inicio de sesión, invitación por correo y recuperación de contraseña;
  - mis cursos, clases grabadas con progreso, Zoom y mi cuenta;
  - admin: resumen de vencimientos, alumnos, inscripciones, registro de pagos, cursos, clases y Zoom.
- [x] **Fase 2 (código listo; falta conectar tus cuentas):**
  - cobro en la plataforma con Stripe (tarjeta, Apple Pay, Google Pay, OXXO), Mercado Pago y PayPal;
  - Hotmart;
  - página pública de inscripción;
  - admin de pagos;
  - borradores legales.
- [ ] Correos de aviso (pago fallido, acceso por vencer).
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
3. **Authentication → Sign In / Providers:**
   - desactiva **"Allow new users to sign up"** (solo tú das de alta alumnos);
   - deja *Email* activado.
4. **Authentication → URL Configuration:**
   - Site URL: `https://alumnos.bioinstitutoerikarias.com`
   - Redirect URLs: agrega `https://alumnos.bioinstitutoerikarias.com/**` y `http://localhost:3000/**`
5. **Authentication → Email Templates:**
   - en *Invite user* pega `supabase/email-templates/invitacion.html`;
   - en *Reset Password* pega `supabase/email-templates/recuperar.html`.
6. **Correo (importante antes de invitar alumnos reales):** el correo incluido en Supabase solo envía unos pocos correos por hora.
   1. Crea una cuenta en https://resend.com y verifica el dominio `bioinstitutoerikarias.com`.
   2. En **Authentication → Emails → SMTP Settings** pon los datos SMTP de Resend.
   3. Remitente: `alumnos@bioinstitutoerikarias.com`.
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

### 3. Medios de pago

Pon cada llave en Netlify (*Environment variables*) y vuelve a publicar (*Deploys → Trigger deploy*). Un medio sin llaves no aparece como opción.

**Stripe** (tarjetas, Apple Pay, Google Pay, OXXO)
1. *Developers → API keys:* copia la **Secret key** → `STRIPE_SECRET_KEY`.
2. *Developers → Webhooks → Add endpoint:*
   - URL: `https://alumnos.bioinstitutoerikarias.com/api/webhooks/stripe`;
   - eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `charge.refunded`, `charge.dispute.created`;
   - copia el **Signing secret** → `STRIPE_WEBHOOK_SECRET`.
3. *Settings → Payment methods:* activa Apple Pay, Google Pay y OXXO.
4. *Settings → Billing → Customer portal:* guarda la configuración y permite actualizar el método de pago. Lo usa el botón "Actualizar tarjeta".

**Mercado Pago**
1. *Tus integraciones → Crear aplicación* (Checkout Pro + Suscripciones) → *Credenciales de producción* → **Access token** → `MP_ACCESS_TOKEN`.
2. *Webhooks:*
   - URL: `https://alumnos.bioinstitutoerikarias.com/api/webhooks/mercadopago`;
   - eventos: **Pagos**, **Planes y suscripciones**;
   - copia la **clave secreta** → `MP_WEBHOOK_SECRET`.

**PayPal**
1. developer.paypal.com → *Apps & Credentials* → modo **Live** → *Create App* → **Client ID** y **Secret** → `PAYPAL_CLIENT_ID` y `PAYPAL_CLIENT_SECRET`.
2. En la app → *Add Webhook*:
   - URL: `https://alumnos.bioinstitutoerikarias.com/api/webhooks/paypal`;
   - eventos: `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.SALE.COMPLETED`, `PAYMENT.SALE.REFUNDED`, `PAYMENT.SALE.REVERSED`, `CUSTOMER.DISPUTE.CREATED`;
   - copia el **Webhook ID** → `PAYPAL_WEBHOOK_ID`.

**Hotmart**
1. *Herramientas → Webhook (API y notificaciones) → Configuración:*
   - URL: `https://alumnos.bioinstitutoerikarias.com/api/webhooks/hotmart`;
   - versión **2.0.0**;
   - eventos: compra aprobada, compra completa, reembolso, contracargo.
2. Copia tu **Hottok** → `HOTMART_HOTTOK`.
3. En *Admin → Cursos → (curso)* escribe el **ID de producto Hotmart** de ese curso.
4. En productos de suscripción, configura en Hotmart el número de cobros igual al número de mensualidades del curso.

**Antes de abrir inscripciones:** revisa y completa los textos de `src/app/legal/[slug]/page.tsx` (términos, privacidad, reembolsos).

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
- **Abrir inscripciones:**
  1. En *Admin → Cursos → (curso) → Datos del curso*, pon el precio mensual o el precio completo (o ambos) y marca *Inscripciones abiertas*.
  2. Comparte el enlace `alumnos.bioinstitutoerikarias.com/inscripcion/<curso>`.
- **Pagos en línea y de Hotmart:** se aplican solos. Revísalos en *Admin → Pagos*.
- **Pago fuera de línea (transferencia, efectivo):** en la ficha del alumno → *Registrar pago* (+1 mes).
- **Alguien pagó todo el curso:** en la ficha → *Editar acceso* → tipo **Pago completo**. Ya no depende de mensualidades.
- **Clases:**
  1. Sube el video a YouTube como **No listado**.
  2. En *Admin → Cursos → (curso) → Agregar clases*, pega `Título | enlace`, una clase por línea.
- **Zoom:** *Admin → Cursos → (curso) → Clase en vivo*. Si el enlace se filtra, cámbialo ahí y todos los alumnos con acceso ven el nuevo.

## Desarrollo local

```bash
cp .env.example .env.local   # y llena los valores
npm install
npm run dev                  # http://localhost:3000
```
