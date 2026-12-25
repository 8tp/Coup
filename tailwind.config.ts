import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // ART-DIRECTION.md §2 — one palette, consumed by name.
        // The hex values here are the source of truth; `globals.css :root`
        // mirrors them as `--ground`/`--ink`/... for plain CSS. Keep in sync.
        coup: {
          // --- NEO-BRUTALISM (branch newdesign) -----------------------------------
          // Bold outlines, hard offset shadows, saturated fills. Existing names
          // kept: other components depend on them today.
          bg: 'var(--ground)',        // --ground   page ground
          surface: 'var(--surface)',   // --surface  panels
          card: 'var(--raised)',      // --raised   seats, prompts
          accent: 'var(--brass)',     // --brass    primary accent
          gold: 'var(--brass-lit)',   // --brass-lit coin figures

          // Same values under the art-direction names.
          'ground-deep': 'var(--ground-deep)', // recesses, wells
          line: 'var(--outline)',          // outline color (black in dark mode)
          ink: 'var(--ink)',            // primary text
          'ink-mute': 'var(--ink-mute)', // secondary text
          brass: 'var(--brass)',
          'brass-lit': 'var(--brass-lit)',
          crimson: 'var(--crimson)',     // danger
          oxblood: 'var(--oxblood)',     // deep danger shade
          'nb-blue': '#2d6bff',
          'nb-pink': '#ff3fa4',
          'nb-orange': '#ff7a00',
          'nb-green': '#15b26c',

          // --- The six character hues (same in both themes) -------------
          duke: '#a855f7',
          assassin: '#64748b',
          captain: '#2563eb',
          ambassador: '#6aa800',
          contessa: '#ec4899',
          inquisitor: '#06b6d4',
        },
      },
      boxShadow: {
        brutal: '4px 4px 0 #14110d',
        'brass-sm': '2px 2px 0 #14110d',
      },
      // ART-DIRECTION.md §4 — three type roles, no more.
      // `--font-display` is set on <html> by next/font/local (layout.tsx);
      // `--font-body` / `--font-figure` are declared in globals.css :root.
      // The literal fallbacks after each var() are what renders if the
      // self-hosted file ever fails, so the app degrades to a condensed
      // grotesque rather than to nothing.
      fontFamily: {
        display: [
          'var(--font-display)',
          'Oswald',
          'Haettenschweiler',
          '"Arial Narrow Bold"',
          'Impact',
          'system-ui',
          'sans-serif',
        ],
        sans: [
          'var(--font-body)',
          'system-ui',
          '-apple-system',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
        mono: [
          'var(--font-figure)',
          'ui-monospace',
          '"SF Mono"',
          '"Cascadia Mono"',
          'Menlo',
          'Consolas',
          'monospace',
        ],
      },
      // ART-DIRECTION.md §4 — "earn hierarchy with size and weight, never
      // tracking." The scale lives as custom properties in globals.css so
      // plain CSS can use it too; these aliases expose it as `text-step-N`.
      fontSize: {
        'step--1': 'var(--step--1)',
        'step-0': 'var(--step-0)',
        'step-1': 'var(--step-1)',
        'step-2': 'var(--step-2)',
        'step-3': 'var(--step-3)',
        'step-4': 'var(--step-4)',
        'step-5': 'var(--step-5)',
      },
      animation: {
        'flip': 'flip 0.6s ease-in-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'fade-in': 'fadeIn 0.3s ease-out',
        'pulse-gold': 'pulseGold 2s ease-in-out infinite',
        'coin-float': 'coinFloat 1.2s ease-out forwards',
        'challenge-card-in': 'challengeCardIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
        'challenge-card-out': 'challengeCardOut 0.8s ease-in forwards',
        'card-from-deck': 'cardFromDeck 0.6s ease-out forwards',
        'reaction-pop': 'reactionPop 3s ease-out forwards',
      },
      keyframes: {
        flip: {
          '0%': { transform: 'rotateY(0deg)' },
          '50%': { transform: 'rotateY(90deg)' },
          '100%': { transform: 'rotateY(0deg)' },
        },
        slideUp: {
          '0%': { transform: 'translateY(20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        pulseGold: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(230, 168, 23, 0.4)' },
          '50%': { boxShadow: '0 0 0 8px rgba(230, 168, 23, 0)' },
        },
        coinFloat: {
          '0%': { transform: 'translateY(0)', opacity: '1' },
          '100%': { transform: 'translateY(-20px)', opacity: '0' },
        },
        challengeCardIn: {
          '0%': { transform: 'scale(0)', opacity: '0' },
          '70%': { transform: 'scale(1.1)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        challengeCardOut: {
          '0%': { transform: 'scale(1) translate(0, 0)', opacity: '1' },
          '100%': { transform: 'scale(0.3) translate(80px, -120px)', opacity: '0' },
        },
        cardFromDeck: {
          '0%': { transform: 'scale(0.3) translate(80px, -120px)', opacity: '0' },
          '100%': { transform: 'scale(1) translate(0, 0)', opacity: '1' },
        },
        reactionPop: {
          '0%': { transform: 'translateX(-50%) scale(0.5)', opacity: '0' },
          '10%': { transform: 'translateX(-50%) scale(1.15)', opacity: '1' },
          '20%': { transform: 'translateX(-50%) scale(1)', opacity: '1' },
          '80%': { transform: 'translateX(-50%) scale(1)', opacity: '1' },
          '100%': { transform: 'translateX(-50%) scale(0.9)', opacity: '0' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
