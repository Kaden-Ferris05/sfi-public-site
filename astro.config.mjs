// sfi.ca — static output, no server adapter (BUILD-GUIDE §4).
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://sfi.ca',
  // Every sfi.ca address ends in a slash; these make each canonical tag match the address actually served.
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [sitemap({ filter: (page) => !page.includes('/404') })],
  server: { host: '127.0.0.1', port: 5190 },
  devToolbar: { enabled: false },
});
