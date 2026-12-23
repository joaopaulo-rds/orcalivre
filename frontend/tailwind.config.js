/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#e8f7fa',
          100: '#d0eef4',
          200: '#a3dce8',
          300: '#6cc4d6',
          400: '#36adc6',
          500: '#0598b8',
          600: '#0588A6',
          700: '#037a96',
          800: '#025a6e',
          900: '#013a47',
        },
      },
      fontFamily: {
        sans: ["'DM Sans'", "system-ui", "sans-serif"],
        mono: ["'DM Mono'", "monospace"],
      },
    },
  },
  plugins: [],
}
