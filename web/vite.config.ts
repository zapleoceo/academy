import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { academyContent } from './content-plugin/plugin.ts';

const contentDir = fileURLToPath(new URL('../content', import.meta.url));

// Для разработки входа: ACADEMY_API=http://127.0.0.1:8011 npm run dev
const apiUrl = process.env.ACADEMY_API;
const proxy: Record<string, { target: string; ws: boolean }> = apiUrl ? { '/api': { target: apiUrl, ws: true } } : {};

export default defineConfig({
  // Относительные пути: сборку можно положить в любой каталог статического хостинга.
  base: './',
  plugins: [react(), academyContent(contentDir)],
  server: { proxy },
  preview: { proxy },
  test: { include: ['tests/**/*.test.{ts,tsx}'], environment: 'node' },
});
