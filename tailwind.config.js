/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#38BDF8', soft: '#7DD3FC', bg: '#F5FAFF', ink: '#0F172A', muted: '#64748B' },
      },
      fontFamily: { sans: ['Inter', 'Hind Siliguri', 'system-ui', 'sans-serif'] },
      boxShadow: {
        soft: '0 10px 30px -12px rgba(56,189,248,0.45)',
        card: '0 1px 2px rgba(15,23,42,0.04), 0 10px 28px -14px rgba(15,23,42,0.12)',
      },
    },
  },
  plugins: [],
};
