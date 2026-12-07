import React from 'react';

/** The Write It logo: a "W" monogram with a writing cursor, on a deep teal tile. Same artwork as the app icon. */
export const BrandMark: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true" className="shrink-0">
<defs>
    <linearGradient id="wiBg" x1="140" y1="60" x2="880" y2="980" gradientUnits="userSpaceOnUse">
      <stop offset="0" stopColor="#1fb5a6"/>
      <stop offset="0.55" stopColor="#0f766e"/>
      <stop offset="1" stopColor="#0b3f3a"/>
    </linearGradient>
    <radialGradient id="wiGloss" cx="300" cy="170" r="720" gradientUnits="userSpaceOnUse">
      <stop offset="0" stopColor="#ffffff" stopOpacity="0.26"/>
      <stop offset="1" stopColor="#ffffff" stopOpacity="0"/>
    </radialGradient>
    <linearGradient id="wiInk" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#ffffff"/>
      <stop offset="1" stopColor="#d9f3ef"/>
    </linearGradient>
  </defs>
  <rect x="64" y="64" width="896" height="896" rx="224" fill="url(#wiBg)"/>
  <rect x="64" y="64" width="896" height="896" rx="224" fill="url(#wiGloss)"/>
  <path d="M204 322 L340 702 L480 440 L620 702 L756 322" fill="none" stroke="url(#wiInk)" strokeWidth="104" strokeLinecap="round" strokeLinejoin="round"/>
  <rect x="850" y="272" width="42" height="168" rx="21" fill="#fbbf24"/>
  <rect x="268" y="800" width="424" height="36" rx="18" fill="#ffffff" fillOpacity="0.38"/>
  </svg>
);
