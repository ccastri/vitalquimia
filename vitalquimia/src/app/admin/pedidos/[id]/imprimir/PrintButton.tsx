"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="cta-primary h-10">
      🖨 Imprimir
    </button>
  );
}
