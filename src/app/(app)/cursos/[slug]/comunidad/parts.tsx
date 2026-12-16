"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import type { ActionResult } from "@/lib/types";

/** Recarga las publicaciones cada 30 s mientras la pestaña está visible y no se está escribiendo. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const typing = Array.from(document.querySelectorAll("textarea")).some((el) => el.value.trim() || el === document.activeElement);
      if (!typing) router.refresh();
    }, 30_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

/** Caja para escribir una publicación o una respuesta. */
export function Composer({
  action,
  placeholder,
  button,
  compact,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  placeholder: string;
  button: string;
  compact?: boolean;
}) {
  return (
    <ActionForm action={action} resetOnSuccess className="space-y-2">
      <textarea
        name="body"
        required
        maxLength={4000}
        rows={compact ? 2 : 3}
        className="input min-h-0 resize-y"
        placeholder={placeholder}
      />
      <div className="flex justify-end">
        <button className={compact ? "btn-secondary" : "btn-primary"}>{button}</button>
      </div>
    </ActionForm>
  );
}

/** "Responder": abre la caja de respuesta debajo de la publicación. */
export function ReplyToggle({ children, count }: { children: React.ReactNode; count: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="text-sm text-brand hover:underline" onClick={() => setOpen((o) => !o)}>
        {open ? "Cancelar" : count ? "Responder también" : "Responder"}
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}
