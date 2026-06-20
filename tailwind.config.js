/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'BIZ UDPGothic', 'Yu Gothic', 'Hiragino Sans', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 36px rgba(0, 229, 255, 0.22)',
      },
    },
  },
  plugins: [],
};
