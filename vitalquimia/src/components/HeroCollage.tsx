import { AuthenticitySeal, IngredientsArt } from "@/components/brand";
import { ProductImage } from "@/components/ProductImage";
import type { Product } from "@/lib/products";

/** Six-tile still life echoing the brand moodboard. Swap tiles for photography when available. */
export function HeroCollage({ lineup }: { lineup: Product[] }) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:gap-4">
      <div className="col-span-2 flex aspect-[2/1] items-end justify-center gap-1 rounded-sm bg-white px-4 pb-4 ring-1 ring-sand sm:gap-3">
        {lineup.slice(0, 4).map((p) => (
          <ProductImage key={p.slug} product={p} sizes="(min-width: 1024px) 12vw, 22vw" priority className="h-[82%] w-1/4" />
        ))}
      </div>
      <div className="flex aspect-square items-center justify-center rounded-sm bg-cream text-bronze-deep ring-1 ring-sand">
        <AuthenticitySeal className="h-3/4 w-3/4" />
      </div>

      <div className="flex aspect-square items-center justify-center rounded-sm bg-[#EFE3CF]">
        <IngredientsArt className="h-full w-full" />
      </div>
      <div className="flex aspect-square flex-col justify-center gap-1.5 rounded-sm bg-linen p-4 sm:p-6">
        {["#C97A5A", "#F3EADB", "#8B864C", "#E6A163", "#D9CBB2"].map((c, i) => (
          <div
            key={c}
            className="linen h-[14%] rounded-[3px] shadow-sm"
            style={{ background: c, marginLeft: `${(i % 2) * 6}%` }}
          />
        ))}
      </div>
      <div className="flex aspect-square items-end justify-center rounded-sm bg-gradient-to-b from-[#E9D8BD] to-[#D7BF9B] pb-6">
        <svg viewBox="0 0 120 160" className="h-4/5 w-auto" aria-hidden="true">
          <path d="M58 20 C 50 34, 70 44, 60 58 C 52 70, 66 80, 60 92" fill="none" stroke="#FDFBF0" strokeWidth="2" strokeLinecap="round" opacity="0.9" />
          <path d="M66 30 C 74 44, 56 54, 66 68" fill="none" stroke="#FDFBF0" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
          <rect x="34" y="96" width="52" height="34" rx="10" fill="#F3EADB" />
          <ellipse cx="60" cy="98" rx="26" ry="6" fill="#E4D6BF" />
          <ellipse cx="60" cy="150" rx="40" ry="4" fill="#6B4A2E" opacity="0.18" />
        </svg>
      </div>
    </div>
  );
}
