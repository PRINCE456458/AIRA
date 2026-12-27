import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  base: '/static/coming-soon/',
  plugins: [tailwindcss()],
  build: {outDir: '../public/static/coming-soon', emptyOutDir: true}
});
