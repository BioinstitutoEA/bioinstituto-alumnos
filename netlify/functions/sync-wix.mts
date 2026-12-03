// Tarea programada de Netlify: cada 15 minutos revisa los pedidos de Wix
// (renovaciones mensuales, cancelaciones, reembolsos) aunque no llegue ningún aviso.
// Docs: https://docs.netlify.com/build/functions/scheduled-functions/
export default async function syncWixScheduled() {
  const base = process.env.URL;
  const secret = process.env.WIX_SYNC_SECRET;
  if (!base || !secret) {
    console.error("sync-wix: falta URL o WIX_SYNC_SECRET");
    return;
  }
  const res = await fetch(`${base}/api/webhooks/wix`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
  console.log("sync-wix", res.status, (await res.text()).slice(0, 500));
}

export const config = { schedule: "*/15 * * * *" };
