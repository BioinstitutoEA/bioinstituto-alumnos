import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";

/**
 * BORRADORES. Revísalos con tu asesor legal/contable y reemplaza el texto antes de abrir inscripciones.
 * Stripe y PayPal exigen que estas páginas existan y sean accesibles.
 */
const DOCS: Record<string, { title: string; body: string[] }> = {
  terminos: {
    title: "Términos y condiciones",
    body: [
      "Al inscribirte a un curso de Bioinstituto Erik Arias aceptas estos términos.",
      "Acceso: tu cuenta es personal e intransferible. Compartir tu usuario, contraseña, las grabaciones o el enlace de las clases en vivo puede causar la cancelación del acceso sin reembolso.",
      "Mensualidades: en la modalidad de pago mensual el cobro se realiza automáticamente cada mes con el medio de pago que elegiste. Si un pago no se realiza, el acceso a la plataforma se suspende hasta que se registre el pago. Al completar todas las mensualidades del curso conservas acceso permanente a las grabaciones.",
      "Pago completo: incluye acceso permanente a las grabaciones del curso.",
      "Contenido: todo el material es propiedad de Bioinstituto Erik Arias y es solo para uso personal y educativo.",
      "Cambios: Bioinstituto Erik Arias puede modificar fechas u horarios de las sesiones en vivo, avisando con anticipación a los alumnos.",
    ],
  },
  privacidad: {
    title: "Aviso de privacidad",
    body: [
      "Bioinstituto Erik Arias es responsable del tratamiento de tus datos personales (nombre, correo electrónico, teléfono e historial académico y de pagos).",
      "Finalidades: darte acceso a la plataforma, administrar tus inscripciones y pagos, y enviarte comunicaciones sobre tus cursos.",
      "Los datos de tu tarjeta no se almacenan en esta plataforma: los procesan directamente Stripe, Mercado Pago, PayPal o Hotmart.",
      "Puedes ejercer tus derechos de acceso, rectificación, cancelación u oposición (ARCO) escribiendo al correo de contacto de Bioinstituto Erik Arias.",
    ],
  },
  reembolsos: {
    title: "Política de reembolsos",
    body: [
      "Puedes solicitar la cancelación de tu inscripción escribiendo al correo de contacto de Bioinstituto Erik Arias.",
      "Mensualidades: puedes cancelar el cobro automático en cualquier momento; el acceso se mantiene hasta el final del periodo ya pagado. Los meses ya pagados no son reembolsables.",
      "Pago completo: [define aquí el plazo, p. ej. 7 días naturales desde la compra si no has visto más de X clases].",
      "Un reembolso o contracargo retira el acceso al curso correspondiente.",
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: DOCS[(await params).slug]?.title ?? "Legal" };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const doc = DOCS[(await params).slug];
  if (!doc) notFound();
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <Brand />
      <article className="card space-y-3">
        <h1 className="h1">{doc.title}</h1>
        {doc.body.map((p, i) => (
          <p key={i} className="text-sm leading-relaxed text-black/75">{p}</p>
        ))}
      </article>
    </main>
  );
}
