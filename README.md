# Bioinstituto · Plataforma de alumnos

Plataforma académica privada en **alumnos.bioinstitutoerikarias.com**:
- clases grabadas (YouTube "no listado", reproducidas dentro de la plataforma);
- enlace permanente a Zoom para cursos en vivo;
- **pagos de tu sitio Wix (erikarias.com) y de Hotmart sincronizados solos**: quien paga entra a la academia sin que hagas nada;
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

Los cobros se siguen haciendo **en tu sitio Wix** (Planes de precios: Stripe, Mercado Pago, PayPal, Google Pay…) y en **Hotmart**. Los contactos se quedan en Wix como siempre. La academia solo **lee** esos pagos y da el acceso:

```
Wix · Planes de precios ──► (aviso al instante desde Wix Automations + revisión cada 15 min)
                            ─► /api/webhooks/wix ─► consulta los pedidos en Wix con la API key
Hotmart ──► aviso ─► /api/webhooks/hotmart
        ─► se crea la cuenta (correo de invitación), se inscribe al curso y se extiende el acceso
```

En *Admin → Cursos → (curso)* marcas **qué planes de Wix** dan acceso a ese curso (y el ID de producto de Hotmart). Luego:

| Pedido en Wix | En la academia |
|---|---|
| Plan **mensual recurrente** | Cada cobro = 1 mensualidad. Acceso hasta el fin del mes pagado (+ margen técnico de `SUBSCRIPTION_MARGIN_HOURS`, 12 h). Si el cobro falla, **no hay días de gracia**: el acceso vence solo. |
| **Pago único por un periodo** (p. ej. 12 meses) | Cuenta como esas N mensualidades de golpe; acceso hasta la fecha de fin. |
| **Pago único sin vencimiento** o plan gratis | Curso completo: acceso de por vida. |
| Completa las mensualidades del curso | Acceso **de por vida** (igual que con pagos manuales). Configura el plan de Wix con ese mismo número de cobros. |
| Reembolso | Se retira el acceso (puedes restaurarlo en la ficha del alumno). |
| Cancelación inmediata o pausa | Se corta el acceso de esa mensualidad. Si cancela "al final del periodo", conserva lo que ya pagó. |

- Todo es **idempotente**: si un pago llega dos veces no se cuenta dos veces.
- Los pedidos que no se pudieron aplicar (p. ej. contacto sin correo, producto de Hotmart sin curso) aparecen en *Admin → Pagos* con botón **Reprocesar**.
- *Admin → Pagos → Importar historial completo* revisa también los pedidos antiguos de los planes vinculados: así los alumnos que ya terminaron de pagar quedan con acceso de por vida y reciben su invitación.

## Fases

- [x] **Fase 1:**
  - inicio de sesión, invitación por correo y recuperación de contraseña;
  - mis cursos, clases grabadas con progreso, Zoom y mi cuenta;
  - admin: resumen de vencimientos, alumnos, inscripciones, registro de pagos, cursos, clases y Zoom.
- [x] **Fase 2 (código listo; falta conectar tus cuentas):**
  - sincronización automática con Wix (Planes de precios) y Hotmart;
  - admin de pagos con estado de la sincronización y reprocesos.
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

### 3. Conectar los pagos

Pon cada valor en Netlify (*Site configuration → Environment variables*) y vuelve a publicar (*Deploys → Trigger deploy*). **Nunca pegues estas llaves en un chat ni en GitHub.**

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
- **Abrir inscripciones:** crea o reactiva el plan en Wix (*Planes de precios*), compártelo como siempre y márcalo en *Admin → Cursos → (curso)*.
- **Pagos de Wix y Hotmart:** se aplican solos. Revísalos en *Admin → Pagos*. Los contactos siguen en Wix.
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
