"use client";

import { useState } from "react";

/** Enlace con botón "Copiar" (para compartir la página de venta). */
export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const t = document.createElement("textarea");
      t.value = url;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 2500);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="input min-w-0 flex-1 font-mono text-sm" aria-label="Enlace de la página de venta" />
      <button type="button" onClick={copy} className="btn-primary shrink-0">
        {done ? "¡Copiado!" : "Copiar enlace"}
      </button>
    </div>
  );
}
