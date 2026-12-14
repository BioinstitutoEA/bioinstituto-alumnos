/**
 * Textos legales sugeridos (borradores para México). El administrador los completa y edita en
 * Admin → Textos legales. Las marcas {{...}} se reemplazan con los datos del responsable.
 * Revísalos con tu abogado o contador antes de vender.
 */

export const LEGAL_DOCS = ["terminos", "privacidad", "reembolsos"] as const;
export type LegalDoc = (typeof LEGAL_DOCS)[number];

export const LEGAL_TITLE: Record<LegalDoc, string> = {
  terminos: "Términos y condiciones",
  privacidad: "Aviso de privacidad",
  reembolsos: "Política de reembolsos y cancelaciones",
};

export type LegalInfo = {
  responsable: string;
  domicilio: string;
  rfc: string;
  correo: string;
  telefono: string;
  ciudad: string;
};

export type LegalSettings = {
  info?: Partial<LegalInfo>;
  texts?: Partial<Record<LegalDoc, string>>;
  updated?: Partial<Record<LegalDoc, string>>;
};

export const INFO_FIELDS: { key: keyof LegalInfo; label: string; hint: string; required: boolean }[] = [
  { key: "responsable", label: "Nombre completo o razón social", hint: "Quien factura y responde legalmente (persona física o empresa).", required: true },
  { key: "domicilio", label: "Domicilio", hint: "Calle, número, colonia, código postal, ciudad y estado. El aviso de privacidad lo exige.", required: true },
  { key: "rfc", label: "RFC", hint: "Opcional, pero recomendado.", required: false },
  { key: "correo", label: "Correo de contacto", hint: "Donde recibes dudas, reembolsos y solicitudes sobre datos personales.", required: true },
  { key: "telefono", label: "Teléfono o WhatsApp", hint: "Opcional.", required: false },
  { key: "ciudad", label: "Ciudad para resolver controversias", hint: "p. ej. Ciudad de México.", required: true },
];

const DEFAULTS: Record<LegalDoc, string> = {
  terminos: `Estos términos regulan la compra y el uso de los cursos, talleres, diplomados, eventos y membresías de **Bioinstituto Erik Arias** (en adelante, "Bioinstituto"), ofrecidos por **{{responsable}}**{{rfc_texto}}, con domicilio en {{domicilio}}. Contacto: {{correo}}{{telefono_texto}}.

Al inscribirte o pagar aceptas estos términos, el aviso de privacidad y la política de reembolsos y cancelaciones.

## 1. Tu cuenta
- Al completar tu pago se crea tu cuenta con el correo que escribiste. Ahí recibes tu acceso y los avisos de tus cursos.
- Tu cuenta es **personal e intransferible**. No compartas tu usuario, tu contraseña, el enlace de las clases en vivo ni las grabaciones.
- Si detectamos que una cuenta se comparte, podemos suspender o cancelar el acceso sin reembolso.
- Es tu responsabilidad escribir un correo correcto y mantener tu contraseña segura.

## 2. Precios y pagos
- Los precios están en la moneda que se indica en la página de cada curso (normalmente pesos mexicanos) e incluyen los impuestos que correspondan.
- Los pagos se procesan con Stripe, Mercado Pago o PayPal. Bioinstituto **no guarda** los datos de tu tarjeta.
- **Pago completo:** un solo cobro por el curso, taller o evento.
- **Pago mensual:** se cobra automáticamente cada mes con el medio de pago que elegiste, hasta completar el número de mensualidades indicado.
- **No hay días de gracia:** si un cobro mensual no se realiza, el acceso se suspende hasta que se registre el pago. Puedes actualizar tu tarjeta desde "Mi cuenta".
- Si necesitas factura, solicítala a {{correo}} dentro del mes en que pagaste, con tus datos fiscales.

## 3. Acceso a los cursos
- **Pago completo, o al terminar de pagar todas las mensualidades:** conservas acceso a las grabaciones y materiales del curso mientras la plataforma esté en operación. Si algún día se cerrara, avisaremos con al menos 60 días de anticipación para que puedas descargar tus materiales.
- **Mientras pagas por mes:** tienes acceso mientras tus mensualidades estén al corriente.
- **Diplomados por módulos:** cada módulo se abre en su fecha. Las clases y materiales de un módulo aparecen cuando el módulo inicia.
- **Clases en vivo:** se imparten por Zoom con el enlace que aparece en tu salón. Las grabaciones se publican cuando estén listas.
- Podemos cambiar fechas u horarios de las sesiones en vivo por causas justificadas. Te avisaremos con anticipación por correo y en la plataforma.

## 4. Membresías
- La membresía mensual se renueva sola cada mes. Puedes cancelarla cuando quieras desde "Mi cuenta" y conservas el acceso hasta el final del mes ya pagado.
- El pago anual da 12 meses de acceso y no se renueva solo.
- Lo que incluye cada membresía se describe en su página de venta y puede actualizarse con el tiempo.

## 5. Eventos presenciales
- Tu boleto es personal. Puedes ceder tu lugar a otra persona avisando a {{correo}} al menos 48 horas antes del evento.
- La dirección exacta y las indicaciones se envían por correo al confirmar el pago y quedan en tu cuenta.
- Si por causas ajenas (fuerza mayor, disposiciones de autoridad, seguridad) debemos cambiar la fecha o la sede, podrás usar tu lugar en la nueva fecha o solicitar el reembolso.

## 6. Cupones de descuento
- Cada cupón tiene su porcentaje, vigencia y número de usos. Se aplica solo al curso para el que fue creado.
- Los cupones no se acumulan, no se cambian por dinero y no se aplican a compras ya realizadas.
- Si el cupón aplica a mensualidades, el descuento se aplica en cada mes.

## 7. Propiedad intelectual
- Los videos, textos, presentaciones, audios y demás materiales son propiedad de Bioinstituto o de sus autores y están protegidos por la Ley Federal del Derecho de Autor.
- Puedes usarlos solo para tu aprendizaje personal. Está prohibido grabar, copiar, descargar los videos, revender, publicar o compartir el contenido sin autorización por escrito.

## 8. Naturaleza educativa
- El contenido de Bioinstituto es **educativo e informativo**. No es un diagnóstico, tratamiento ni consulta médica o psicológica, y no sustituye la atención de un profesional de la salud.
- No suspendas ni cambies un tratamiento médico sin consultarlo con tu médico.
- Las constancias o diplomas que entrega Bioinstituto acreditan tu participación. No tienen reconocimiento de validez oficial de la SEP, salvo que en el curso se indique expresamente lo contrario.

## 9. Conducta
- Te pedimos trato respetuoso en clases y grupos. Podemos retirar del grupo, sin reembolso, a quien falte al respeto, comparta contenido ajeno al curso o haga publicidad no autorizada.

## 10. Disponibilidad del servicio
- Hacemos lo posible para que la plataforma funcione siempre, pero puede haber interrupciones por mantenimiento o por fallas de servicios externos (internet, Zoom, YouTube, procesadores de pago). En esos casos te daremos una alternativa razonable, como reponer la sesión o compartir la grabación.

## 11. Cambios a estos términos
- Podemos actualizar estos términos. La versión vigente siempre está en esta página, con su fecha de actualización. Los cambios no afectan las compras ya realizadas.

## 12. Ley aplicable
- Estos términos se rigen por las leyes de los Estados Unidos Mexicanos, incluida la Ley Federal de Protección al Consumidor.
- Para cualquier controversia puedes acudir a la Procuraduría Federal del Consumidor (PROFECO). En lo no resuelto ahí, las partes se someten a los tribunales competentes de {{ciudad}}.`,

  privacidad: `## Responsable
**{{responsable}}**{{rfc_texto}}, que opera la marca **Bioinstituto Erik Arias** ("Bioinstituto"), con domicilio en {{domicilio}}, es responsable del tratamiento de tus datos personales. Contacto para temas de privacidad: {{correo}}.

## Datos que recabamos
- **Identificación y contacto:** nombre completo, correo electrónico y teléfono o WhatsApp.
- **Académicos:** cursos en los que te inscribes, avance, asistencia y constancias.
- **De pago:** monto, fecha, forma de pago, folio y estado del pago. Los datos de tu tarjeta los capturan y guardan directamente Stripe, Mercado Pago o PayPal; Bioinstituto no los recibe.
- **Fiscales**, solo si pides factura: RFC, razón social, régimen y domicilio fiscal.
- **Técnicos:** dirección IP, tipo de navegador y la cookie que mantiene abierta tu sesión.

No te pedimos datos personales sensibles (por ejemplo, de salud). Te pedimos no escribirlos en los formularios de la plataforma.

## Para qué usamos tus datos
**Finalidades necesarias** (sin ellas no podemos darte el servicio):
1. Crear tu cuenta y darte acceso a tus cursos, clases en vivo, grabaciones y materiales.
2. Procesar tus pagos, mensualidades, reembolsos y, en su caso, facturas.
3. Enviarte tu acceso, enlaces de Zoom, recordatorios de inicio, cambios de horario y avisos de tus cursos.
4. Emitir constancias y llevar el control de tus inscripciones y del cupo de los eventos.
5. Atender tus dudas y solicitudes, y cumplir obligaciones legales y fiscales.

**Finalidades adicionales** (puedes negarte):
1. Enviarte información de nuevos cursos, eventos, promociones y cupones.
2. Pedirte tu opinión en encuestas para mejorar.

Si no quieres que usemos tus datos para las finalidades adicionales, escríbenos a {{correo}} en cualquier momento. Negarte no afecta tus cursos.

## Con quién compartimos tus datos
Para darte el servicio usamos proveedores que tratan tus datos por cuenta nuestra y bajo nuestras instrucciones:
- **Pagos:** Stripe, Mercado Pago y PayPal.
- **Plataforma y base de datos:** Supabase y Netlify.
- **Correo electrónico:** Google (Gmail).
- **Clases y videos:** Zoom y YouTube.

Algunos de estos proveedores guardan información fuera de México, con medidas de seguridad.

Solo entregaremos tus datos a autoridades cuando una ley o una orden de autoridad competente lo exija. No vendemos tus datos.

## Tus derechos (ARCO)
Puedes **acceder** a tus datos, **rectificarlos**, **cancelarlos** u **oponerte** a su uso, así como **revocar tu consentimiento** o **limitar** el uso de tus datos.

Para hacerlo, escribe a {{correo}} con:
- tu nombre completo y el correo de tu cuenta;
- una identificación oficial (o la de tu representante y el documento que lo acredite);
- qué derecho quieres ejercer y sobre qué datos.

Te responderemos dentro de los plazos que marca la ley. Si procede, aplicaremos el cambio en los plazos legales. Puedes cambiar tu nombre y teléfono desde "Mi cuenta" en cualquier momento.

Hay datos que debemos conservar aunque canceles tu cuenta, por ejemplo los registros de pagos y facturas que exigen las leyes fiscales.

## Cookies
Usamos solo las cookies necesarias para mantener tu sesión abierta y que la plataforma funcione. No usamos cookies de publicidad.

## Seguridad
Tus datos se guardan en servidores con acceso restringido y conexión cifrada. Solo el personal autorizado de Bioinstituto puede consultarlos.

## Cambios a este aviso
Cualquier cambio se publicará en esta página con su fecha de actualización.

Si consideras que tus derechos no fueron atendidos, puedes acudir a la autoridad de protección de datos personales competente (actualmente, la Secretaría Anticorrupción y Buen Gobierno).`,

  reembolsos: `Queremos que estés contento con tu inscripción. Estas son las reglas para cancelar y pedir reembolsos.

## Cursos, talleres y diplomados en línea
- **Antes de que inicie** (antes de la primera sesión en vivo): reembolso completo de lo pagado.
- **Una vez iniciado:** no hay reembolso. Si no pudiste continuar, puedes pedir **una vez** el cambio a la siguiente edición del mismo curso, si la hay.
- **Cursos grabados:** reembolso completo si lo pides dentro de los **7 días naturales** siguientes a tu compra.

## Pagos mensuales (diplomados y cursos largos)
- Puedes cancelar el cobro automático cuando quieras desde "Mi cuenta" o escribiendo a {{correo}}.
- Conservas el acceso hasta el final del mes ya pagado.
- Las mensualidades ya cobradas no se reembolsan, salvo la primera si cancelas antes de que inicie el curso.
- Si cancelas antes de completar todas las mensualidades, no obtienes el acceso permanente a las grabaciones.

## Membresías
- **Mensual:** cancela cuando quieras desde "Mi cuenta". No se reembolsa el mes en curso; conservas el acceso hasta que termine.
- **Anual:** reembolso completo si lo pides dentro de los **7 días naturales** siguientes al pago.

## Eventos presenciales
- **Hasta 7 días naturales antes del evento:** reembolso completo.
- **Menos de 7 días antes:** no hay reembolso, pero puedes ceder tu lugar a otra persona avisando a {{correo}} al menos 48 horas antes.
- **Si Bioinstituto cancela o cambia la fecha:** puedes usar tu lugar en la nueva fecha o pedir el reembolso completo.

## Cupones y becas
- El reembolso es por lo que realmente pagaste (con el descuento aplicado).
- Las inscripciones con cupón del 100 % no generan reembolso.

## Cómo pedir un reembolso
1. Escribe a {{correo}} con tu nombre, el correo de tu cuenta, el curso o evento y el motivo.
2. Te respondemos en un máximo de 5 días hábiles.
3. Si procede, el reembolso se hace al mismo medio de pago. Según tu banco, se refleja en un plazo de 5 a 15 días hábiles. Si pagaste en efectivo (por ejemplo, en OXXO), te pediremos una cuenta bancaria para transferirte.

Al hacerse el reembolso, el acceso a ese curso o evento se retira.

## Contracargos
Si desconoces un cargo, escríbenos primero: lo resolvemos más rápido. Si abres una disputa o contracargo con tu banco, el acceso se suspende mientras se resuelve.

Esta política no limita los derechos que te da la Ley Federal de Protección al Consumidor. Puedes acudir a PROFECO si lo consideras necesario.`,
};

export function defaultLegalText(doc: LegalDoc) {
  return DEFAULTS[doc];
}

/** Texto final de un documento: el editado (o el sugerido) con los datos del responsable. */
export function renderLegal(doc: LegalDoc, settings: LegalSettings | null | undefined) {
  const info = settings?.info ?? {};
  const raw = settings?.texts?.[doc]?.trim() || DEFAULTS[doc];
  const val = (k: keyof LegalInfo) => (info[k] ?? "").trim();
  const missing = (label: string) => `[falta: ${label}]`;
  const vars: Record<string, string> = {
    responsable: val("responsable") || missing("nombre o razón social"),
    domicilio: val("domicilio") || missing("domicilio"),
    correo: val("correo") || missing("correo de contacto"),
    ciudad: val("ciudad") || missing("ciudad"),
    rfc: val("rfc"),
    telefono: val("telefono"),
    rfc_texto: val("rfc") ? ` (RFC ${val("rfc")})` : "",
    telefono_texto: val("telefono") ? ` · ${val("telefono")}` : "",
  };
  return raw.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

/** Datos obligatorios que faltan (para avisar al administrador). */
export function missingLegalInfo(settings: LegalSettings | null | undefined) {
  const info = settings?.info ?? {};
  return INFO_FIELDS.filter((f) => f.required && !(info[f.key] ?? "").trim()).map((f) => f.label);
}
