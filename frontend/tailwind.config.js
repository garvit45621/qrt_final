/** @type {import('tailwindcss').Config} */
const paletteColor = (name) => ({ opacityValue }) => opacityValue === undefined
  ? `var(--${name})`
  : `color-mix(in srgb, var(--${name}) calc(${opacityValue} * 100%), transparent)`;

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        sand: Object.fromEntries([50, 100, 200, 300, 400, 500].map(shade => [shade, paletteColor(`sand-${shade}`)])),
        terracotta: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map(shade => [shade, paletteColor(`terracotta-${shade}`)])),
        espresso: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(shade => [shade, paletteColor(`espresso-${shade}`)])),
        crimson: {
          50: '#FDF0EE',
          100: '#FCE0DB',
          200: '#F9C5BB',
          300: '#F49C8B',
          400: '#ED6C55',
          500: '#D9381E', // SOS Emergency Crimson
          600: '#C4260D',
          700: '#A31C07',
          800: '#861B0B',
          900: '#6F1C0E',
        },
        emerald: {
          50: '#F2F9F5',
          100: '#E2F2E7',
          500: '#2E6B4F', // Safe / Verified
          700: '#1F4B37',
        },
        ochre: {
          50: '#FDF9F2',
          100: '#FAF0DE',
          500: '#D99B26', // Warning / Medium Risk
          700: '#A37014',
        }
      },
      fontFamily: {
        serif: ['Bricolage Grotesque', 'Arial Black', 'sans-serif'],
        sans: ['Plus Jakarta Sans', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        'warm-sm': '0 2px 8px rgba(26, 22, 21, 0.04), 0 1px 2px rgba(26, 22, 21, 0.02)',
        'warm-md': '0 8px 24px rgba(26, 22, 21, 0.06), 0 2px 6px rgba(26, 22, 21, 0.03)',
        'warm-lg': '0 16px 40px rgba(26, 22, 21, 0.08), 0 4px 12px rgba(26, 22, 21, 0.04)',
        'crimson-glow': '0 0 40px rgba(217, 56, 30, 0.45)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.5rem',
        '4xl': '2rem',
      }
    },
  },
  plugins: [],
}
