import Image from "next/image";
import { BottleArt } from "@/components/brand";
import type { Product, Variant } from "@/lib/products";

/** Catalog photo for a product (or a specific variant), falling back to the illustrated bottle. */
export function ProductImage({
  product,
  variant,
  sizes,
  priority = false,
  className = "",
}: {
  product: Product;
  variant?: Variant;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const src = variant?.image ?? product.variants.find((v) => v.image)?.image;

  if (src) {
    return (
      <div className={`relative mix-blend-multiply ${className}`}>
        <Image
          src={src}
          alt={`${product.name} de ${product.house}${variant?.presentation ? `, presentación ${variant.presentation.toLowerCase()}` : ""}`}
          fill
          sizes={sizes}
          priority={priority}
          // Catalog photos have white or near-white backgrounds and sit on white containers;
          // a slight brightness lift turns the off-white ones pure white so no box shows.
          className="object-contain brightness-[1.04]"
        />
      </div>
    );
  }

  return (
    <div className={`flex items-end justify-center ${className}`}>
      <BottleArt
        {...product.bottle}
        label={product.house === "Línea árabe" ? "VITALQUIMIA" : product.house.toUpperCase()}
        className="h-full w-auto"
      />
    </div>
  );
}
