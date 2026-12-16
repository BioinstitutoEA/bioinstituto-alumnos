import Link from "next/link";
import { Brand } from "@/components/Brand";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: { default: "Administración", template: "%s · Admin Bioinstituto Erik Arias" } };

const NAV = [
  { href: "/admin", label: "Resumen" },
  { href: "/admin/alumnos", label: "Alumnos" },
  { href: "/admin/cursos", label: "Cursos y eventos" },
  { href: "/admin/comunidades", label: "Comunidades" },
  { href: "/admin/bienvenida", label: "Bienvenida" },
  { href: "/admin/pagos", label: "Pagos" },
  { href: "/admin/legal", label: "Textos legales" },
  { href: "/admin/clon", label: "Clon de Erik" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="min-h-screen">
      <header className="bg-brand-dark">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Brand light />
            <span className="rounded bg-white/15 px-2 py-0.5 text-xs font-medium text-white">ADMIN</span>
          </div>
          <nav className="flex flex-wrap gap-1 text-sm">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-lg px-3 py-2 text-white/80 hover:bg-white/10 hover:text-white">
                {n.label}
              </Link>
            ))}
            <Link href="/inscripcion" className="rounded-lg px-3 py-2 text-white/60 hover:bg-white/10 hover:text-white">Página de venta ↗</Link>
            <Link href="/" className="rounded-lg px-3 py-2 text-white/60 hover:bg-white/10 hover:text-white">Vista alumno ↗</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </div>
  );
}
