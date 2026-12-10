import Link from "next/link";
import { Brand } from "@/components/Brand";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-black/5 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Brand />
          <Link href="/login" className="btn-secondary">Ya soy alumno · Entrar</Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-10 text-xs text-black/50">
        Pagos procesados de forma segura por Stripe, Mercado Pago y PayPal. Bioinstituto Erik Arias no almacena datos de tarjetas.
      </footer>
    </div>
  );
}
