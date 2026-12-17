import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://pics.mcds.moe',
  output: 'static',
  build: {
    assets: '_assets'
  },
  vite: {
    build: {
      assetsInlineLimit: 0
    }
  }
});
