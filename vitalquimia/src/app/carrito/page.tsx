import type { Metadata } from "next";
import { Checkout } from "./Checkout";

export const metadata: Metadata = { title: "Tu bolsa", robots: { index: false } };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-[1140px] px-4 py-10 sm:px-6 sm:py-14">
      <p className="t-kicker">Pedido</p>
      <h1 className="t-display mt-1.5 text-[2.25rem] sm:text-5xl">Tu bolsa</h1>
      <Checkout />
    </div>
  );
}
