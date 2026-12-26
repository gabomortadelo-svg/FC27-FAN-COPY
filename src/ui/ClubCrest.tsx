import React from 'react';

interface ClubCrestProps {
  primary: string;
  secondary: string;
  label: string;
  size?: number;
}

export const ClubCrest: React.FC<ClubCrestProps> = ({ primary, secondary, label, size = 32 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 44"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M20 2L36 8V22C36 32 28.8 39.4 20 42C11.2 39.4 4 32 4 22V8L20 2Z"
        fill={primary}
        stroke="#0f172a"
        strokeWidth="2.5"
      />
      <path d="M14 5.5L26 5.5V37.8L20 39.8L14 37.8V5.5Z" fill={secondary} fillOpacity="0.92" />
      <path
        d="M20 3.4L34.5 8.9V22C34.5 31.1 27.9 38 20 40.4C12.1 38 5.5 31.1 5.5 22V8.9L20 3.4Z"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1"
      />
      <text
        x="20"
        y="25"
        textAnchor="middle"
        fill="#070b11"
        fontSize="10.5"
        fontWeight="800"
        fontFamily="Barlow Condensed, sans-serif"
        letterSpacing="0.04em"
      >
        {label.slice(0, 3)}
      </text>
    </svg>
  );
};

export const Fc27Emblem: React.FC = () => (
  <svg width="86" height="30" viewBox="0 0 96 34" fill="none" aria-hidden="true" className="shrink-0">
    <polygon points="2,30 14,4 38,4 26,30" fill="#84cc16" />
    <text
      x="19"
      y="23"
      textAnchor="middle"
      fill="#070b11"
      fontSize="18"
      fontWeight="800"
      fontFamily="Barlow Condensed, sans-serif"
      letterSpacing="-0.02em"
    >
      FC
    </text>
    <text
      x="64"
      y="26"
      textAnchor="middle"
      fill="#f8fafc"
      fontSize="26"
      fontWeight="800"
      fontFamily="Barlow Condensed, sans-serif"
      letterSpacing="0.04em"
    >
      27
    </text>
    <rect x="42" y="28" width="44" height="2" fill="#84cc16" fillOpacity="0.7" />
  </svg>
);
