import { useId } from "react";
import type { BottleShape } from "@/lib/products";

/**
 * Monograma V con la gota de esencia, del logo de Vitalquimia. La gota va rellena de "perfume"
 * (ámbar → terracota): es el único punto de color de la marca. Con `intro`, la V se traza sola
 * y la gota cae al final (solo al cargar; respeta "reducir movimiento"). Dentro de un enlace con
 * la clase `logo-link`, la gota se balancea y el destello titila al pasar el cursor.
 */
export function Monogram({
  className = "",
  color = "currentColor",
  essence = true,
  intro = false,
}: {
  className?: string;
  color?: string;
  essence?: boolean;
  intro?: boolean;
}) {
  const id = `g${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 120 120" className={`monogram ${intro ? "mono-intro" : ""} ${className}`} aria-hidden="true">
      {essence ? (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor="#F3CF86" />
            <stop offset="0.55" stopColor="#E9A27F" />
            <stop offset="1" stopColor="#C97B63" />
          </linearGradient>
        </defs>
      ) : null}
      <g className="mono-serif">
        <line x1="10" y1="18" x2="44" y2="18" stroke={color} strokeWidth="2" />
        <line x1="76" y1="18" x2="106" y2="18" stroke={color} strokeWidth="2" />
      </g>
      <polygon className="mono-stem" points="18,18 34,18 64,104 58,104" fill={color} />
      <path className="mono-curve" d="M60 104 C 68 80, 80 48, 92 18" fill="none" stroke={color} strokeWidth="2" pathLength={1} />
      <g className="mono-drop">
        <path
          d="M92 56 C 85 68, 82 76, 82 82 a 10 10 0 0 0 20 0 c 0 -6 -3 -14 -10 -26 z"
          fill={essence ? `url(#${id})` : "none"}
          stroke={color}
          strokeWidth="2"
        />
        <path
          className="mono-spark"
          d="M92 74 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6 z"
          fill={essence ? "#fff" : color}
        />
      </g>
    </svg>
  );
}

/** Gota de esencia sola: favicon, viñetas y la gota que cae en la bolsa. */
export function EssenceDrop({ className = "" }: { className?: string }) {
  const id = `d${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="80 54 24 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#F3CF86" />
          <stop offset="0.55" stopColor="#E9A27F" />
          <stop offset="1" stopColor="#C97B63" />
        </linearGradient>
      </defs>
      <path d="M92 56 C 85 68, 82 76, 82 82 a 10 10 0 0 0 20 0 c 0 -6 -3 -14 -10 -26 z" fill={`url(#${id})`} stroke="#3a322d" strokeWidth="2" />
      <path d="M92 74 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6 z" fill="#fff" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display font-semibold tracking-[0.16em] text-ink ${className}`}>
      VITALQUIMIA
    </span>
  );
}

/** Logotipo completo: nombre + qué vende, para quien llega desde un anuncio. */
export function Lockup({ className = "", dark = false }: { className?: string; dark?: boolean }) {
  return (
    <span className={`flex flex-col ${className}`}>
      <span className={`font-display text-[1.05rem] font-semibold leading-none tracking-[0.16em] ${dark ? "text-shell" : "text-ink"}`}>
        VITALQUIMIA
      </span>
      <span className={`t-kicker mt-1.5 text-[8.5px] leading-none tracking-[0.42em] ${dark ? "text-shell/55" : ""}`}>Perfumería árabe</span>
    </span>
  );
}

/** Round "authorized distributor" seal from the moodboard. */
export function AuthenticitySeal({ className = "" }: { className?: string }) {
  const id = `svg${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const ring = `${id}-ring`;
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label="Vitalquimia, perfume boutique">
      <defs>
        <path id={ring} d="M100,100 m-70,0 a70,70 0 1,1 140,0 a70,70 0 1,1 -140,0" />
      </defs>
      <circle cx="100" cy="100" r="94" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="100" cy="100" r="86" fill="none" stroke="currentColor" strokeWidth="0.75" />
      <circle cx="100" cy="100" r="54" fill="none" stroke="currentColor" strokeWidth="0.75" />
      <text fill="currentColor" fontSize="13" letterSpacing="3.4" fontFamily="var(--font-jost)">
        <textPath href={`#${ring}`}>VITALQUIMIA · PERFUME BOUTIQUE · ESENCIAS ·</textPath>
      </text>
      <g transform="translate(70 66) scale(0.5)">
        <polygon points="18,18 34,18 64,104 58,104" fill="currentColor" />
        <path d="M60 104 C 68 80, 80 48, 92 18" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M92 56 C 85 68, 82 76, 82 82 a 10 10 0 0 0 20 0 c 0 -6 -3 -14 -10 -26 z" fill="none" stroke="currentColor" strokeWidth="3" />
      </g>
    </svg>
  );
}

const bodies: Record<BottleShape, { x: number; y: number; w: number; h: number; r: number; capW: number; capH: number }> = {
  round: { x: 40, y: 92, w: 120, h: 150, r: 56, capW: 56, capH: 46 },
  tall: { x: 58, y: 76, w: 84, h: 166, r: 10, capW: 40, capH: 50 },
  square: { x: 44, y: 98, w: 112, h: 144, r: 8, capW: 62, capH: 40 },
  flask: { x: 52, y: 90, w: 96, h: 152, r: 30, capW: 34, capH: 56 },
};

/** Illustrated bottle used until real product photography is added. */
export function BottleArt({
  shape,
  liquid,
  cap,
  label,
  className = "",
}: {
  shape: BottleShape;
  liquid: string;
  cap: string;
  label?: string;
  className?: string;
}) {
  const id = `svg${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const b = bodies[shape];
  const neckW = Math.min(b.capW - 14, 30);
  const neckY = b.y - 14;
  const capY = neckY - b.capH;
  const cx = 100;
  return (
    <svg viewBox="0 0 200 260" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={liquid} stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.35" />
          <stop offset="0.6" stopColor={liquid} stopOpacity="0.85" />
          <stop offset="1" stopColor={liquid} stopOpacity="1" />
        </linearGradient>
        <linearGradient id={`${id}-cap`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={cap} />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.25" />
          <stop offset="1" stopColor={cap} />
        </linearGradient>
      </defs>
      <ellipse cx={cx} cy="248" rx={b.w / 2 + 16} ry="7" fill="#6B4A2E" opacity="0.18" />
      <rect x={cx - b.capW / 2} y={capY} width={b.capW} height={b.capH} rx="3" fill={cap} />
      <rect x={cx - b.capW / 2} y={capY} width={b.capW} height={b.capH} rx="3" fill={`url(#${id}-cap)`} />
      <rect x={cx - neckW / 2} y={neckY} width={neckW} height="16" fill="#D8C7A8" />
      <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.r} fill={`url(#${id}-glass)`} />
      <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.r} fill="none" stroke="#3A2C22" strokeOpacity="0.15" />
      <rect x={b.x + 10} y={b.y + 14} width="8" height={b.h - 28} rx="4" fill="#ffffff" opacity="0.35" />
      <rect x={cx - 30} y={b.y + b.h / 2 - 20} width="60" height="40" fill="#FDFBF0" opacity="0.9" />
      {label ? (
        <text
          x={cx}
          y={b.y + b.h / 2 + 4}
          textAnchor="middle"
          fontSize="8"
          letterSpacing="1.5"
          fill="#3A2C22"
          fontFamily="var(--font-cinzel)"
        >
          {label}
        </text>
      ) : null}
    </svg>
  );
}

/** Raw ingredients still life: vanilla pods, resin and tonka beans. */
export function IngredientsArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 300" className={className} aria-hidden="true">
      <g fill="none" stroke="#3A2C22" strokeWidth="1.2" strokeLinecap="round">
        <path d="M70 240 C 120 180, 170 120, 236 60" strokeWidth="9" stroke="#3A2C22" opacity="0.85" />
        <path d="M92 252 C 140 196, 186 138, 248 82" strokeWidth="8" stroke="#4A3527" opacity="0.85" />
      </g>
      {[
        [80, 90, 16], [108, 72, 12], [126, 100, 14], [96, 118, 10], [140, 76, 9],
      ].map(([x, y, r], i) => (
        <circle key={`resin-${i}`} cx={x} cy={y} r={r} fill="#E6B877" stroke="#C48A43" strokeWidth="1" />
      ))}
      {[
        [196, 186], [214, 206], [184, 214], [232, 182], [204, 232],
      ].map(([x, y], i) => (
        <ellipse key={`tonka-${i}`} cx={x} cy={y} rx="12" ry="6" transform={`rotate(${i * 32} ${x} ${y})`} fill="#2E2119" />
      ))}
      {[
        [212, 120], [230, 136], [222, 104],
      ].map(([x, y], i) => (
        <circle key={`amber-${i}`} cx={x} cy={y} r="7" fill="#B8712F" />
      ))}
    </svg>
  );
}
