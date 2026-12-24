/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          ochre: '#CE7F20',
          cream: '#EEDFC7',
          olive: '#607938',
          espresso: '#533416',
        },
        navy: {
          50: '#FBF5EC',
          100: '#EEDFC7',
          200: '#DFC8A6',
          300: '#CFA977',
          500: '#CE7F20',
          600: '#B56B17',
          700: '#7B4E20',
          800: '#533416',
          900: '#3D250E',
          950: '#281708',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
