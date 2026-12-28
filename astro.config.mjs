import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://shaharuksrc.github.io',
  outDir: './docs', // GitHub Pages serves this folder from main
  markdown: {
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false },
  },
});
