import type { Metadata } from "next";
import { Confirmation } from "./Confirmation";

export const metadata: Metadata = { title: "Pedido recibido", robots: { index: false } };

export default function ConfirmationPage() {
  return (
    <div className="mx-auto max-w-[1140px] px-4 py-10 sm:px-6 sm:py-14">
      <p className="t-kicker">Pedido</p>
      <h1 className="t-display mt-1.5 text-[2.25rem] sm:text-5xl">¡Recibimos tu pedido!</h1>
      <Confirmation />
    </div>
  );
}
