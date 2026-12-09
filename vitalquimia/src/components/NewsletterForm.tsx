"use client";

import { useState } from "react";

// Front-end only: connect onSubmit to your email provider.
export function NewsletterForm() {
  const [sent, setSent] = useState(false);

  if (sent) {
    return <p className="mt-4 text-sm text-sand">Gracias. Te escribiremos pronto.</p>;
  }

  return (
    <form
      className="mt-4 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setSent(true);
      }}
    >
      <label htmlFor="newsletter-email" className="sr-only">
        Correo electrónico
      </label>
      <input
        id="newsletter-email"
        type="email"
        required
        placeholder="tu@correo.com"
        className="h-12 min-w-0 flex-1 rounded-full border border-white/20 bg-transparent px-5 text-sm text-cream placeholder:text-sand/60 focus:border-gold focus:outline-none"
      />
      <button
        type="submit"
        className="h-12 rounded-full bg-bronze px-6 text-xs uppercase tracking-[0.2em] text-ink hover:bg-apricot"
      >
        Unirme
      </button>
    </form>
  );
}
