import Link from "next/link";

/**
 * Logotipo de Bioinstituto Erik Arias.
 * - normal: árbol + nombre (encabezados blancos);
 * - light: árbol + nombre en blanco (encabezados oscuros);
 * - full: logo completo sobre una tarjeta blanca (login, páginas públicas).
 */
export function Brand({ light = false, full = false }: { light?: boolean; full?: boolean }) {
  if (full) {
    return (
      <Link href="/" className="block rounded-2xl bg-white/95 px-6 py-4 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.png" alt="Bioinstituto Erik Arias" className="h-24 w-auto" />
      </Link>
    );
  }
  return (
    <Link href="/" className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/icono.png" alt="" className="h-9 w-auto" />
      <span className={`leading-tight ${light ? "text-white" : "text-ink"}`}>
        <span className="block text-[11px] tracking-wide uppercase opacity-70">Bioinstituto</span>
        <span className="block text-base font-bold">Erik Arias</span>
      </span>
    </Link>
  );
}
