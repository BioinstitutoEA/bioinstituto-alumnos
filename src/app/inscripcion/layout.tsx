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
        <p>Pagos procesados de forma segura por Stripe, Mercado Pago y PayPal. Bioinstituto Erik Arias no almacena datos de tarjetas.</p>
        <nav className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/legal/terminos" className="hover:underline">Términos y condiciones</Link>
          <Link href="/legal/privacidad" className="hover:underline">Aviso de privacidad</Link>
          <Link href="/legal/reembolsos" className="hover:underline">Reembolsos y cancelaciones</Link>
        </nav>
      </footer>
    </div>
  );
}
