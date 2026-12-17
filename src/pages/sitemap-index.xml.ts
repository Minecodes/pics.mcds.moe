import type { APIRoute } from 'astro';
import { getManifest } from '../lib/manifest';

export const GET: APIRoute = () => {
  const { site, albums } = getManifest();
  const base = site.baseUrl.replace(/\/$/, '');
  const urls = [
    `${base}/`,
    `${base}/albums/`,
    ...albums.map((a) => `${base}/albums/${a.slug}/`),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n') +
    `\n</urlset>\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
