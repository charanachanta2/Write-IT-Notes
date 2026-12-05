/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['"Source Serif 4 Variable"', 'Georgia', 'Cambria', 'serif'],
      },
      // All colours come from CSS variables (see index.css) so light/dark share one set of classes.
      colors: {
        side: 'var(--side)',
        main: 'var(--main)',
        card: 'var(--card)',
        'card-hover': 'var(--card-hover)',
        line: 'var(--line)',
        'line-strong': 'var(--line-strong)',
        ink: 'var(--ink)',
        mute: 'var(--mute)',
        faint: 'var(--faint)',
        inverse: 'var(--inverse)',
        'inverse-ink': 'var(--inverse-ink)',
        accent: 'var(--accent)',
        danger: 'var(--danger)',
      },
      boxShadow: {
        pop: '0 12px 32px -8px rgba(0,0,0,.45)',
      },
    },
  },
  plugins: [],
};
