/** @type {import('tailwindcss').Config} */

// Colours are CSS variables (see src/index.css), so one class works in both the
// light and the dark theme and pages never need their own `dark:` variants.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ground:   token('ground'),
        ink:      token('ink'),
        graphite: token('graphite'),
        ash:      token('ash'),
        accent:   token('accent'),
        'on-accent': token('on-accent'),
        success:  token('success'),
        warn:     token('warn'),
        // Already translucent, so these take no opacity modifier.
        rule:     'var(--line)',
        field:    'var(--field)',
        'field-line': 'var(--field-line)',
        'accent-soft':  'var(--accent-soft)',
        'success-soft': 'var(--success-soft)',
        'warn-soft':    'var(--warn-soft)',
        hover:    'var(--hover)',
      },
      fontFamily: {
        sans: ['"Instrument Sans"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
      borderRadius: {
        chip: '4px',
        control: '6px',
        panel: '8px',
      },
      animation: {
        shake: 'shake 0.5s ease-in-out',
        called: 'called 1.6s ease-in-out 3',
      },
      keyframes: {
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%': { transform: 'translateX(-8px)' },
          '40%': { transform: 'translateX(8px)' },
          '60%': { transform: 'translateX(-5px)' },
          '80%': { transform: 'translateX(5px)' },
        },
        called: {
          '0%, 100%': { opacity: 1 },
          '50%': { opacity: 0.35 },
        },
      },
    },
  },
  plugins: [],
};
