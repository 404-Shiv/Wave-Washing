/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        rail: '#090B0F',
        canvas: '#0C0F14',
        surface: '#11151C',
        surfaceHover: '#161B24',
        line: '#1F2530',
        lineStrong: '#2C3442',
        crit: '#F43F5E',
        warn: '#F59E0B',
        pass: '#10B981',
        info: '#38BDF8',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
