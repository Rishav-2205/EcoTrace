import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        background: 'var(--bg-main)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        foreground: 'var(--text-primary)',
        muted: {
          DEFAULT: 'var(--bg-muted)',
          foreground: 'var(--text-secondary)',
        },
        primary: {
          DEFAULT: 'var(--accent-primary)',
          foreground: 'var(--accent-primary-fg)',
        },
        secondary: {
          DEFAULT: 'var(--accent-secondary)',
          foreground: 'var(--accent-secondary-fg)',
        },
        accent: {
          DEFAULT: 'var(--accent-soft)',
          foreground: 'var(--accent-primary)',
        },
        border: 'var(--border-default)',
        input: 'var(--border-default)',
        ring: 'var(--accent-primary)',
        warning: {
          DEFAULT: 'var(--status-warning)',
          soft: 'var(--status-warning-soft)',
        },
        destructive: {
          DEFAULT: 'var(--status-error)',
          soft: 'var(--status-error-soft)',
          foreground: '#FFFFFF',
        },
        success: {
          DEFAULT: 'var(--accent-primary)',
          soft: 'var(--accent-soft)',
        },
      },
      borderRadius: {
        lg: '0.75rem',
        md: '0.5rem',
        sm: '0.375rem',
      },
      boxShadow: {
        soft: '0 1px 2px 0 rgb(16 24 20 / 0.04), 0 1px 3px 0 rgb(16 24 20 / 0.05)',
        card: '0 1px 3px 0 rgb(16 24 20 / 0.04), 0 4px 12px -2px rgb(16 24 20 / 0.04)',
      },
    },
  },
  plugins: [],
};

export default config;
