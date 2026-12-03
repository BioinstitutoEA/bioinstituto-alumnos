import "server-only";

/**
 * Envío de correos con Resend (resend.com). Sin RESEND_API_KEY no se envía nada
 * (la información igual queda en la cuenta del alumno).
 * EMAIL_FROM debe ser de un dominio verificado en Resend, p. ej. "Bioinstituto <academia@bioinstitutoerikarias.com>".
 */
export function emailConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(to: string, subject: string, html: string) {
  if (!emailConfigured()) return { sent: false as const, reason: "sin configurar" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject,
      html,
      ...(process.env.EMAIL_REPLY_TO ? { reply_to: process.env.EMAIL_REPLY_TO } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return { sent: true as const };
}

export function esc(text: string | null | undefined) {
  return (text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Plantilla sencilla con los colores de la plataforma. */
export function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f7f7;font-family:Arial,Helvetica,sans-serif;color:#1d2a2e">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0e5e6f;color:#ffffff;padding:18px 24px;font-size:18px;font-weight:bold">Bioinstituto</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${body}</td></tr>
<tr><td style="padding:16px 24px;font-size:12px;color:#6b7a7e;border-top:1px solid #eee">Bioinstituto · Erik Arias</td></tr>
</table></td></tr></table></body></html>`;
}
