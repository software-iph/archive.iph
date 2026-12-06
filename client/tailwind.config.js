/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        iph: {
          blue: '#1A365D',
          light: '#2B6CB0',
          dark: '#0f172a',
          accent: '#38bdf8'
        }
      }
    },
  },
  plugins: [],
}
