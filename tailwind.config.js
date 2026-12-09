/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        butter: {
          bg: '#161107',
          card: '#1f1a10',
          surface: '#2e281b',
          border: '#2d281e',
          text: '#f5f2e7',
          dim: '#938f85',
          DEFAULT: '#e8d89b',
        },
      },
    },
  },
  plugins: [],
}
