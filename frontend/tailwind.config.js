/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#080A0F',
        charcoal: '#11151D',
        panel: '#151B26',
        borderSubtle: 'rgba(255, 255, 255, 0.07)',
        cyanGlow: '#00D9FF',
        purpleAccent: '#8B5CF6',
        vulnRed: '#FF3B4D',
        secureGreen: '#22C55E',
        warnAmber: '#F59E0B',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        cyan: '0 0 0 1px rgba(0, 217, 255, 0.25), 0 0 24px -6px rgba(0, 217, 255, 0.22)',
        purple: '0 0 0 1px rgba(139, 92, 246, 0.25), 0 0 24px -6px rgba(139, 92, 246, 0.22)',
        danger: '0 0 0 1px rgba(255, 59, 77, 0.28), 0 0 24px -6px rgba(255, 59, 77, 0.22)',
        card: '0 10px 30px -15px rgba(0, 0, 0, 0.65)',
      },
      backgroundImage: {
        'lab-grid':
          'linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)',
      },
    },
  },
  plugins: [],
};
