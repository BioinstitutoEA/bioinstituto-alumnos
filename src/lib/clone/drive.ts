// Sin "server-only": también lo usa la función de fondo de Netlify (netlify/functions/clon-drive-background.mts).
import { createSign } from "node:crypto";

/**
 * Lectura de Google Drive con una "cuenta de servicio" (solo lectura).
 * Erik comparte sus carpetas con el correo de esa cuenta; la llave va en Netlify como GOOGLE_SERVICE_ACCOUNT_JSON.
 */

type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };

export type DriveFile = { id: string; name: string; mimeType: string; modifiedTime: string; size?: string };

const FOLDER = "application/vnd.google-apps.folder";
const GOOGLE_DOC = "application/vnd.google-apps.document";
const API = "https://www.googleapis.com/drive/v3";

function serviceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    // Se acepta el JSON tal cual o codificado en base64.
    const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const sa = JSON.parse(json) as ServiceAccount;
    return sa.client_email && sa.private_key ? sa : null;
  } catch {
    return null;
  }
}

export function driveConfigured() {
  return serviceAccount() !== null;
}

/** Correo de la cuenta de servicio: con él Erik comparte sus carpetas. */
export function driveServiceEmail() {
  return serviceAccount()?.client_email ?? null;
}

let cached: { token: string; exp: number } | null = null;

async function accessToken() {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const sa = serviceAccount();
  if (!sa) throw new Error("Falta GOOGLE_SERVICE_ACCOUNT_JSON en Netlify.");
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key.replace(/\\n/g, "\n"), "base64url");
  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
  });
  if (!res.ok) throw new Error(`Google no aceptó la cuenta de servicio (${res.status}).`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, exp: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

async function driveFetch(path: string, params: Record<string, string> = {}) {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("supportsAllDrives", "true");
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  if (!res.ok) {
    const msg = res.status === 404 ? "no se encontró o no está compartida con la cuenta del clon" : `error ${res.status}`;
    throw new Error(msg);
  }
  return res;
}

/** Saca el id de una carpeta de un enlace de Drive (o lo deja igual si ya es un id). */
export function folderIdFrom(input: string) {
  const s = input.trim();
  const m = s.match(/\/folders\/([A-Za-z0-9_-]{10,})/) || s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{10,}$/.test(s) ? s : "";
}

/** Todos los archivos de una carpeta, incluidas sus subcarpetas (las subcarpetas se leen de 8 en 8 a la vez). */
export async function listFolderFiles(folderId: string) {
  const files: DriveFile[] = [];
  const seen = new Set<string>();
  let level = [folderId];
  while (level.length) {
    const next: string[] = [];
    const parents = level.filter((p) => !seen.has(p));
    parents.forEach((p) => seen.add(p));
    for (let i = 0; i < parents.length; i += 8) {
      await Promise.all(
        parents.slice(i, i + 8).map(async (parent) => {
          let pageToken = "";
          do {
            const res = await driveFetch("/files", {
              q: `'${parent}' in parents and trashed = false`,
              fields: "nextPageToken, files(id, name, mimeType, modifiedTime, size)",
              pageSize: "1000",
              includeItemsFromAllDrives: "true",
              ...(pageToken ? { pageToken } : {}),
            });
            const data = (await res.json()) as { files: DriveFile[]; nextPageToken?: string };
            for (const f of data.files) {
              if (f.mimeType === FOLDER) next.push(f.id);
              else files.push(f);
            }
            pageToken = data.nextPageToken ?? "";
          } while (pageToken);
        }),
      );
    }
    level = next;
  }
  return files;
}

/** ¿Es un archivo que el clon sabe leer? */
export function isReadable(f: DriveFile) {
  return f.mimeType === GOOGLE_DOC || f.mimeType === "application/pdf" || /\.(txt|md|markdown|srt|vtt|pdf)$/i.test(f.name) || f.mimeType === "text/plain";
}

/** Descarga el texto de un archivo: Google Docs como texto, PDF leído con unpdf, el resto tal cual. */
export async function downloadText(f: DriveFile) {
  if (f.mimeType === GOOGLE_DOC) {
    return (await driveFetch(`/files/${f.id}/export`, { mimeType: "text/plain" })).text();
  }
  const res = await driveFetch(`/files/${f.id}`, { alt: "media" });
  if (f.mimeType === "application/pdf" || /\.pdf$/i.test(f.name)) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: false });
    return (text as string[]).join("\n\n");
  }
  return res.text();
}
