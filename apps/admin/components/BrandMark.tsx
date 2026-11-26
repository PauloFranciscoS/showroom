/**
 * Marca do produto GradeVivo (ver `brand/README.md`).
 *
 * Inline em SVG para herdar tamanho por CSS e não depender de arquivo estático —
 * o `/favicon.svg` de cada app é reservado ao logo do cliente (`BRAND_NAME` /
 * logo do estabelecimento).
 *
 * - `BrandMark`     símbolo isolado (TV com grade + seta)
 * - `BrandWordmark` "Grade" em azul-marinho + "Vivo" em degradê laranja
 */

let uid = 0;

/** Símbolo GradeVivo. Em fundo escuro, passe `tone="inverse"`. */
export function BrandMark({
  tone = 'light',
  className = 'gv-mark',
}: {
  tone?: 'light' | 'inverse';
  className?: string;
}) {
  // Gradientes em SVG precisam de id único quando há várias instâncias na página.
  const id = `gv-${(uid += 1)}`;
  const navy = tone === 'inverse' ? '#FFFFFF' : '#1B2A4A';

  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      role="img"
      aria-label="GradeVivo"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-frame`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={navy} />
          <stop offset="48%" stopColor={navy} />
          <stop offset="52%" stopColor="#F7931E" />
          <stop offset="100%" stopColor="#F26522" />
        </linearGradient>
        <linearGradient id={`${id}-cells`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#F7931E" />
          <stop offset="100%" stopColor="#F26522" />
        </linearGradient>
      </defs>

      {/* antenas em V */}
      <g fill="none" strokeWidth="3" strokeLinecap="round">
        <path d="M24 17 L15 5" stroke={navy} />
        <path d="M36 17 L45 5" stroke="#F7931E" />
      </g>
      <circle cx="15" cy="5" r="2.6" fill={navy} />
      <circle cx="45" cy="5" r="2.6" fill="#F7931E" />

      {/* pé */}
      <rect x="28" y="48" width="8" height="6" rx="1.6" fill={navy} />
      <rect x="21" y="53" width="22" height="4.6" rx="2.3" fill={navy} />

      {/* aparelho */}
      <rect
        x="5.5"
        y="16.5"
        width="45"
        height="32"
        rx="6.5"
        fill="none"
        stroke={`url(#${id}-frame)`}
        strokeWidth="3"
      />

      {/* grade de conteúdo */}
      <rect x="11" y="22" width="9" height="5.5" rx="1.6" fill={navy} />
      <rect x="11" y="29.5" width="9" height="5.5" rx="1.6" fill={navy} />
      <rect x="11" y="37" width="9" height="5.5" rx="1.6" fill={navy} />
      <rect x="22.5" y="22" width="9" height="5.5" rx="1.6" fill={`url(#${id}-cells)`} />
      <rect x="22.5" y="29.5" width="9" height="5.5" rx="1.6" fill={`url(#${id}-cells)`} />
      <rect x="22.5" y="37" width="9" height="5.5" rx="1.6" fill={`url(#${id}-cells)`} />
      <rect x="34" y="22" width="9" height="5.5" rx="1.6" fill={`url(#${id}-cells)`} />
      <rect x="34" y="37" width="9" height="5.5" rx="1.6" fill={`url(#${id}-cells)`} />

      {/* conteúdo indo ao ar */}
      <path
        d="M34.5 32.3 L54 32.3"
        stroke="#F26522"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M53 27.4 L60.5 32.3 L53 37.2 Z" fill="#F26522" />
    </svg>
  );
}

/** Nome do produto. O "Vivo" recebe o degradê laranja da marca. */
export function BrandWordmark({ className = 'gv-wordmark' }: { className?: string }) {
  return (
    <span className={className}>
      Grade<em>Vivo</em>
    </span>
  );
}
