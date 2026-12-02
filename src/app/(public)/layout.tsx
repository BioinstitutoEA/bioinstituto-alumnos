import { Brand } from "@/components/Brand";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-dark via-brand to-accent px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Brand light />
        </div>
        <div className="card p-6">{children}</div>
      </div>
    </main>
  );
}
