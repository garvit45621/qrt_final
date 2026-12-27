import React from 'react';

export function SurakshaMark({ size = 32 }: { size?: number }) {
  return <svg width={size} height={size * 1.17} viewBox="0 0 250 292" aria-hidden="true" focusable="false">
    <path fill="#bd1454" d="M125 1 249 48v93c0 72-43 124-124 150C44 265 1 213 1 141V48Z"/>
    <circle cx="125" cy="90" r="30" fill="#fff"/>
    <path fill="#fff" d="M62 235c14-32 24-72 41-94 6-9 13-13 22-13s16 4 22 13c17 22 27 62 41 94-37 13-89 13-126 0Z"/>
    <path d="M53 87c-31 58-20 117 16 160M197 87c31 58 20 117-16 160" fill="none" stroke="#fff" strokeWidth="16" strokeLinecap="round"/>
  </svg>;
}
