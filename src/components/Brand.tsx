import Link from "next/link";

/** Logotipo. Cuando tengamos el archivo, colócalo en /public/brand/logo.svg y cámbialo aquí. */
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2">
      <span className={`grid h-8 w-8 place-items-center rounded-lg text-sm font-bold ${light ? "bg-white text-brand" : "bg-brand text-white"}`}>
        B
      </span>
      <span className={`leading-tight ${light ? "text-white" : "text-ink"}`}>
        <span className="block text-sm font-semibold">Bioinstituto</span>
        <span className={`block text-[11px] ${light ? "text-white/70" : "text-black/50"}`}>Plataforma de alumnos</span>
      </span>
    </Link>
  );
}
