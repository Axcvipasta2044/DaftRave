import Link from "next/link";
import { Radio } from "lucide-react";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-ink px-5 text-white">
      <div className="panel w-full max-w-md p-7 text-center">
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-blue/30 bg-blue/10 text-blue-bright">
          <Radio size={20} />
        </span>
        <h1 className="mt-4 text-lg font-semibold">Página no encontrada</h1>
        <p className="mt-2 text-sm text-muted">
          La sala o dirección que buscas no existe. Puedes volver al inicio y crear una nueva.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex rounded-lg bg-blue px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-bright"
        >
          Volver al inicio
        </Link>
      </div>
    </main>
  );
}
