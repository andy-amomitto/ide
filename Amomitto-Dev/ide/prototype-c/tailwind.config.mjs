export default {
    content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
    theme: {
        extend: {
            colors: {
                accent: '#4a9eff',
                'accent-hover': '#6bb3ff',
                'text-primary': 'rgba(255, 255, 255, 0.95)',
                'text-secondary': 'rgba(255, 255, 255, 0.55)',
                'text-tertiary': 'rgba(255, 255, 255, 0.30)',
            },
        },
    },
    plugins: [],
}
