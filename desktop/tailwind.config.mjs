/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.{ts,tsx}'],
    theme: {
        extend: {
            colors: {
                accent: '#4a9eff',
                'accent-dim': '#3a7ecc',
                'glass-bg': 'rgba(255, 255, 255, 0.06)',
                'glass-border': 'rgba(255, 255, 255, 0.12)',
                'glass-hover': 'rgba(255, 255, 255, 0.10)',
                'text-primary': 'rgba(255, 255, 255, 0.92)',
                'text-secondary': 'rgba(255, 255, 255, 0.5)',
                'text-tertiary': 'rgba(255, 255, 255, 0.3)',
            },
            fontFamily: {
                sans: ['-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'sans-serif'],
                mono: ['SF Mono', 'Menlo', 'monospace'],
            },
            backdropBlur: {
                glass: '40px',
            },
            boxShadow: {
                glass: '0 8px 32px rgba(0, 0, 0, 0.4)',
                'glass-sm': '0 4px 16px rgba(0, 0, 0, 0.3)',
                'glass-inset': 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
            },
        },
    },
    plugins: [],
}
