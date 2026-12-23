/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        rail: '#0F1013',
        canvas: '#0B0C0E',
        surface: '#121418',
        surfaceHover: '#181A1F',
        line: '#22252B',
        lineStrong: '#32363F',
        ink: '#EDEEF0',
        inkMuted: '#9DA3AE',
        inkFaint: '#6C727E',
        crit: '#E5484D',
        warn: '#E5A93B',
        pass: '#30A46C',
        info: '#9DA3AE',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
