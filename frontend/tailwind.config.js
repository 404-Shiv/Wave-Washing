/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0A0C0F',
        surface: '#111419',
        surfaceRaised: '#161A21',
        line: '#232832',
        lineStrong: '#2F3643',
        accent: '#0EA5E9',
        accentHover: '#38BDF8',
        sevCritical: '#EF4444',
        sevHigh: '#F59E0B',
        sevPass: '#10B981',
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
