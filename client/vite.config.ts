import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative, so the build works under a project path such as /Umbra/ as well as at a site root.
  base: './',
  plugins: [react()],
  server: {
    port: 5275,
  },
});
