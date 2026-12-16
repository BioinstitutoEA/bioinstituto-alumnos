"use client";

import { useState } from "react";

/** Código con botón "Copiar" (código de descuento de alumno). */
export function CopyCode({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const t = document.createElement("textarea");
      t.value = code;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 2500);
  };
  return (
    <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-lg border border-dashed border-brand/40 bg-white px-3 py-1.5 font-mono text-sm font-semibold tracking-wide text-brand hover:bg-brand-soft" title="Copiar código">
      {code}
      <span className="font-sans text-xs font-normal text-black/50">{done ? "¡Copiado!" : "Copiar"}</span>
    </button>
  );
}
