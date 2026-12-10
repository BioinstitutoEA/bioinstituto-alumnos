import "server-only";
import nodemailer from "nodemailer";

/**
 * Envío de correos. Dos opciones (basta una):
 *  1) SMTP de tu correo (p. ej. Gmail / Google Workspace): SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD.
 *     Con Gmail: smtp.gmail.com, puerto 465, tu correo y una "contraseña de aplicación".
 *  2) Resend (resend.com): RESEND_API_KEY.
 * EMAIL_FROM es el remitente, p. ej. "Bioinstituto · Erik Arias <contacto@erikarias.com>".
 * Sin configurar no se envía nada (la información igual queda en la cuenta del alumno).
 */
function smtpConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);
}

export function emailConfigured() {
  return !!(process.env.EMAIL_FROM && (smtpConfigured() || process.env.RESEND_API_KEY));
}

let transport: nodemailer.Transporter | null = null;
function smtp() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
  }
  return transport;
}

export async function sendEmail(to: string, subject: string, html: string) {
  if (!emailConfigured()) return { sent: false as const, reason: "sin configurar" };
  const replyTo = process.env.EMAIL_REPLY_TO || undefined;
  if (smtpConfigured()) {
    await smtp().sendMail({ from: process.env.EMAIL_FROM, to, subject, html, replyTo });
    return { sent: true as const };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return { sent: true as const };
}

export function esc(text: string | null | undefined) {
  return (text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Plantilla sencilla con los colores de la plataforma. */
export function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4f5fa;font-family:Arial,Helvetica,sans-serif;color:#1b2140">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td align="center" style="background:#ffffff;padding:20px 24px 12px;border-bottom:3px solid #1f2d6b"><img src="${(process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "")}/brand/logo.png" alt="Bioinstituto Erik Arias" width="140" style="display:block;width:140px;height:auto;border:0"></td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${body}</td></tr>
<tr><td style="padding:16px 24px;font-size:12px;color:#6b7a7e;border-top:1px solid #eee">Bioinstituto · Erik Arias</td></tr>
</table></td></tr></table></body></html>`;
}
