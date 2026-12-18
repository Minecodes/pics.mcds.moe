#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.argv[2] || 'dist';
const textExtensions = new Set([
  '.css',
  '.html',
  '.htm',
  '.js',
  '.json',
  '.mjs',
  '.svg',
  '.txt',
  '.xml',
  '.yaml',
  '.yml',
]);
const allowed = [
  /^https:\/\/pics\.mcds\.moe(?:\/.*)?$/,
  /^https:\/\/mcds\.moe\/?$/,
  /^https:\/\/mcds\.moe\/(?:imprint|privacy)$/,
  /^http:\/\/scripts\.sil\.org\/OFL$/,
  /^http:\/\/www\.w3\.org\/2000\/svg$/,
  /^http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9$/,
];
const urlPattern = /https?:\/\/[^\"' )<>\r\n\t]+/g;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      if (!entry.isFile() || !textExtensions.has(path.extname(entry.name).toLowerCase())) return [];
      return [full];
    }),
  );
  return files.flat();
}

const files = await walk(root);
const urls = new Set();
for (const file of files) {
  const text = await readFile(file, 'utf8');
  for (const match of text.matchAll(urlPattern)) urls.add(match[0]);
}

const found = [...urls].sort();
for (const url of found) console.log(url);

const unexpected = found.filter((url) => !allowed.some((pattern) => pattern.test(url)));
if (unexpected.length > 0) {
  console.error('Unexpected external URLs found:');
  for (const url of unexpected) console.error(url);
  process.exit(1);
}
