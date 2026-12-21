// src/components/OrcaLivreLogo.tsx
// Logo oficial OrçaLivre (Opção D — Casa + Selo $)
import React, { useId } from 'react';

interface OrcaLivreLogoProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}

export default function OrcaLivreLogo({
  size = 36,
  className,
  style,
  title = 'OrçaLivre',
}: OrcaLivreLogoProps) {
  const gradId = useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill="none"
      role="img"
      aria-label={title}
      className={className}
      style={{ flexShrink: 0, display: 'block', ...style }}
    >
      <title>{title}</title>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#024d5e" />
          <stop offset="100%" stopColor="#0588A6" />
        </linearGradient>
      </defs>
      <rect width="256" height="256" rx="56" fill={`url(#${gradId})`} />
      {/* Casa branca sólida deslocada levemente para cima-esquerda */}
      <path
        d="M112 52L42 110C38.5 113 40.5 118.5 45 118.5H60V182C60 188.6 65.4 194 72 194H152C158.6 194 164 188.6 164 182V118.5H179C183.5 118.5 185.5 113 182 110L112 52Z"
        fill="#ffffff"
      />
      <rect x="97" y="138" width="30" height="56" rx="6" fill="#036980" />
      {/* Selo circular verde-esmeralda com $ no canto inferior direito */}
      <circle cx="176" cy="176" r="52" fill="#10b981" stroke="#036980" strokeWidth="10" />
      <text
        x="176"
        y="199"
        textAnchor="middle"
        fill="#ffffff"
        fontFamily="Segoe UI, Arial, sans-serif"
        fontWeight="900"
        fontSize="68"
      >
        $
      </text>
    </svg>
  );
}
