/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      colors: {
        ink: '#14213D',
        plate: '#F4B400',
        canvas: '#F6F7F9',
        surface: '#FFFFFF',
        success: '#1E7F4F',
        danger: '#B3261E',
      },
      borderRadius: {
        control: '8px',
      },
    },
  },
  plugins: [],
};
