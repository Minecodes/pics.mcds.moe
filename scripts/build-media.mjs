import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import exifr from 'exifr';
import YAML from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_PHOTOS = path.join(ROOT, 'content', 'photos');
const CONTENT_ALBUMS = path.join(ROOT, 'content', 'albums');
const SITE_FILE = path.join(ROOT, 'content', 'site.yml');
const OUT_DIR = path.join(ROOT, 'generated');
const PUBLIC_DIR = path.join(ROOT, 'public');
const MEDIA_DIR = path.join(PUBLIC_DIR, 'media');
const MANIFEST_FILE = path.join(OUT_DIR, 'manifest.json');
const CACHE_FILE = path.join(OUT_DIR, '.media-cache.json');

const SIZES = [
  { name: 'thumb', width: 480 },
  { name: 'small', width: 960 },
  { name: 'medium', width: 1600 },
  { name: 'large', width: 2400 },
];
const FORMATS = [
  { ext: 'avif', options: { quality: 50, effort: 4 } },
  { ext: 'webp', options: { quality: 78, effort: 4 } },
  { ext: 'jpg', options: { quality: 82, mozjpeg: true, progressive: true } },
];
const IMAGE_RE = /\.(jpe?g|png|webp|tiff?|avif|heic|heif)$/i;

const exists = async (p) => !!(await fs.stat(p).catch(() => null));

async function readYaml(file, fallback) {
  if (!(await exists(file))) return fallback;
  return YAML.parse(await fs.readFile(file, 'utf8')) ?? fallback;
}

function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'item';
}

function hashContent(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
}

function pickExif(raw) {
  if (!raw || typeof raw !== 'object') return {};
  // Whitelist only non-sensitive fields. NEVER include GPS*, location, serial, owner, user comment, maker notes.
  const out = {};
  const map = {
    Make: 'make',
    Model: 'model',
    LensModel: 'lens',
    LensMake: 'lensMake',
    FocalLength: 'focalLength',
    FNumber: 'aperture',
    ExposureTime: 'exposureTime',
    ISO: 'iso',
    DateTimeOriginal: 'dateTaken',
    CreateDate: 'dateCreated',
    OffsetTimeOriginal: 'offsetTimeOriginal',
    Software: 'software',
    ImageDescription: 'description',
  };
  for (const [src, dst] of Object.entries(map)) {
    const v = raw[src];
    if (v === undefined || v === null || v === '') continue;
    if (v instanceof Date) out[dst] = v.toISOString();
    else if (typeof v === 'number') out[dst] = Number.isFinite(v) ? Number(v.toFixed(4)) : undefined;
    else if (typeof v === 'string') out[dst] = v.trim().slice(0, 140);
    else if (typeof v === 'object' && typeof v.numerator === 'number' && typeof v.denominator === 'number') {
      // exposure time as fraction
      out[dst] = v.denominator === 0 ? undefined : v.numerator / v.denominator;
    }
  }
  // normalize exposure
  if (out.exposureTime && typeof out.exposureTime === 'number') {
    out.exposureTime = out.exposureTime >= 1 ? Number(out.exposureTime.toFixed(2)) : out.exposureTime;
  }
  // remove empty
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  // Do not expose free-form description by default (can contain personal info). Keep only if clearly harmless length? skip.
  delete out.description;
  delete out.software;
  return out;
}

function formatExposure(value) {
  if (!value || typeof value !== 'number') return null;
  if (value >= 1) return `${value % 1 === 0 ? value.toFixed(0) : value.toFixed(1)}s`;
  const denom = Math.round(1 / value);
  return `1/${denom}s`;
}

function normalizePhotoRecord(raw, filename) {
  const base = path.parse(filename).name;
  return {
    file: filename,
    title: raw?.title || base,
    alt: raw?.alt || raw?.title || base,
    caption: raw?.caption || '',
    links: Array.isArray(raw?.links)
      ? raw.links
          .filter((l) => l && typeof l.url === 'string' && typeof l.label === 'string')
          .map((l) => ({ label: l.label.slice(0, 60), url: l.url.slice(0, 500) }))
      : [],
    dateOverride: raw?.date || null,
    hidden: raw?.hidden === true,
  };
}

async function listPhotos() {
  await fs.mkdir(CONTENT_PHOTOS, { recursive: true });
  const entries = await fs.readdir(CONTENT_PHOTOS, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && IMAGE_RE.test(e.name) && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

async function loadCache() {
  if (!(await exists(CACHE_FILE))) return { version: 1, photos: {} };
  try { return JSON.parse(await fs.readFile(CACHE_FILE, 'utf8')); } catch { return { version: 1, photos: {} }; }
}

async function saveCache(cache) {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(CACHE_FILE, JSON.stringify(cache, null, 2));
}

async function ensureDir(p) { await fs.mkdir(p, { recursive: true }); }

async function buildOnePhoto(filename, cache) {
  const sourcePath = path.join(CONTENT_PHOTOS, filename);
  const buf = await fs.readFile(sourcePath);
  const contentHash = hashContent(buf);
  const id = contentHash;
  const cacheKey = filename;
  const cached = cache.photos[cacheKey];
  const outPhotoDir = path.join(MEDIA_DIR, id);

  if (cached && cached.hash === contentHash && await exists(path.join(outPhotoDir, 'meta.json'))) {
    const meta = JSON.parse(await fs.readFile(path.join(outPhotoDir, 'meta.json'), 'utf8'));
    return { ...meta, fromCache: true };
  }

  await ensureDir(outPhotoDir);
  const input = sharp(buf, { failOn: 'none', autoOrient: true });
  const metadata = await input.metadata();
  const width = metadata.width || 0;
  const height = metadata.height || 0;
  if (!width || !height) throw new Error(`Could not read dimensions for ${filename}`);

  // EXIF: read from original buffer, but whitelist only.
  let rawExif = null;
  try {
    rawExif = await exifr.parse(buf, {
      tiff: true, exif: true, ifd0: true,
      gps: false, // IMPORTANT: never parse GPS
      interop: false, makerNotes: false, userComment: false, translateKeys: true,
    });
  } catch {
    rawExif = null;
  }
  const exif = pickExif(rawExif);

  // Generate derivatives WITHOUT metadata.
  const variants = [];
  for (const size of SIZES) {
    const targetWidth = Math.min(size.width, width);
    const targetHeight = Math.round((targetWidth / width) * height);
    for (const fmt of FORMATS) {
      const outName = `${size.name}.${fmt.ext}`;
      const outPath = path.join(outPhotoDir, outName);
      let pipeline = sharp(buf, { failOn: 'none', autoOrient: true })
        .rotate() // auto-orient already applied; rotate() ensures pixels are oriented
        .resize({ width: targetWidth, withoutEnlargement: true });
      // Strip metadata by default in sharp; do not call withMetadata().
      if (fmt.ext === 'avif') pipeline = pipeline.avif(fmt.options);
      else if (fmt.ext === 'webp') pipeline = pipeline.webp(fmt.options);
      else pipeline = pipeline.jpeg(fmt.options);
      await pipeline.toFile(outPath);
      variants.push({
        size: size.name,
        format: fmt.ext,
        width: targetWidth,
        height: targetHeight,
        path: `/media/${id}/${outName}`,
      });
    }
  }

  // Tiny LQIP as inline data URI (no metadata).
  const lqipBuf = await sharp(buf, { failOn: 'none', autoOrient: true })
    .resize({ width: 24, withoutEnlargement: true })
    .blur()
    .webp({ quality: 35 })
    .toBuffer();
  const lqip = `data:image/webp;base64,${lqipBuf.toString('base64')}`;

  // Dominant color from a tiny sample.
  const { dominant } = await sharp(buf, { failOn: 'none', autoOrient: true })
    .resize({ width: 1, height: 1, fit: 'cover' })
    .stats();
  const dominantColor = `rgb(${dominant.r}, ${dominant.g}, ${dominant.b})`;

  const meta = {
    id,
    sourceFile: filename,
    width,
    height,
    aspectRatio: Number((width / height).toFixed(6)),
    dominantColor,
    lqip,
    exif,
    variants,
  };
  await fs.writeFile(path.join(outPhotoDir, 'meta.json'), JSON.stringify(meta));
  cache.photos[cacheKey] = { hash: contentHash, id };
  return meta;
}

function sourcesForPhoto(photo) {
  const byFormat = {};
  for (const v of photo.variants) {
    byFormat[v.format] ??= [];
    byFormat[v.format].push(v);
  }
  for (const fmt of Object.keys(byFormat)) {
    byFormat[fmt].sort((a, b) => a.width - b.width);
  }
  const mk = (fmt) => (byFormat[fmt] || []).map((v) => `${v.path} ${v.width}w`).join(', ');
  const largestJpg = (byFormat.jpg || []).at(-1);
  return {
    avif: mk('avif'),
    webp: mk('webp'),
    jpg: mk('jpg'),
    fallback: largestJpg?.path || (byFormat.webp || []).at(-1)?.path || '',
    width: photo.width,
    height: photo.height,
  };
}

async function main() {
  const site = (await readYaml(SITE_FILE, {})) || {};
  const albumFiles = (await exists(CONTENT_ALBUMS))
    ? (await fs.readdir(CONTENT_ALBUMS)).filter((f) => /\.(ya?ml)$/i.test(f)).sort()
    : [];

  const photosOnDisk = await listPhotos();
  await ensureDir(OUT_DIR);
  await ensureDir(MEDIA_DIR);
  const cache = await loadCache();

  console.log(`[media] Found ${photosOnDisk.length} source photo(s)`);

  // Build/load photo metadata.
  const photoMetaByFile = new Map();
  for (const filename of photosOnDisk) {
    try {
      const meta = await buildOnePhoto(filename, cache);
      photoMetaByFile.set(filename, meta);
      console.log(`[media] ${meta.fromCache ? 'cached' : 'built '} ${filename} -> ${meta.id}`);
    } catch (err) {
      console.error(`[media] ERROR ${filename}:`, err.message);
      throw err;
    }
  }

  // Albums.
  const albums = [];
  const photoToAlbums = new Map();
  for (const file of albumFiles) {
    const raw = await readYaml(path.join(CONTENT_ALBUMS, file), {});
    const base = path.parse(file).name;
    const slug = slugify(raw?.slug || raw?.title || base);
    const title = String(raw?.title || base);
    const refs = Array.isArray(raw?.photos) ? raw.photos : [];
    const photoFiles = refs.map((r) => (typeof r === 'string' ? r : r?.file)).filter(Boolean);
    const validPhotoFiles = photoFiles.filter((f) => photoMetaByFile.has(f));
    for (const f of validPhotoFiles) {
      if (!photoToAlbums.has(f)) photoToAlbums.set(f, []);
      photoToAlbums.get(f).push(slug);
    }
    albums.push({
      slug,
      title,
      description: String(raw?.description || ''),
      cover: raw?.cover || validPhotoFiles[0] || null,
      order: Number.isFinite(raw?.order) ? raw.order : 9999,
      photoFiles: validPhotoFiles,
      sourceFile: file,
    });
  }

  // Also include all photos in an implicit "all" view (not an album page, but used by home).
  const photos = [];
  for (const filename of photosOnDisk) {
    const meta = photoMetaByFile.get(filename);
    if (!meta) continue;
    const fileRecord = normalizePhotoRecord(null, filename);
    const takenAt = meta.exif?.dateTaken || meta.exif?.dateCreated || null;
    const photo = {
      id: meta.id,
      slug: slugify(path.parse(filename).name) + '-' + meta.id.slice(0, 6),
      file: filename,
      title: fileRecord.title,
      alt: fileRecord.alt,
      caption: fileRecord.caption,
      links: fileRecord.links,
      width: meta.width,
      height: meta.height,
      aspectRatio: meta.aspectRatio,
      dominantColor: meta.dominantColor,
      lqip: meta.lqip,
      takenAt,
      exif: {
        make: meta.exif.make || null,
        model: meta.exif.model || null,
        lens: meta.exif.lens || null,
        focalLength: meta.exif.focalLength ?? null,
        aperture: meta.exif.aperture ?? null,
        exposureTime: meta.exif.exposureTime ?? null,
        exposureTimeLabel: formatExposure(meta.exif.exposureTime),
        iso: meta.exif.iso ?? null,
        dateTaken: meta.exif.dateTaken || null,
      },
      sources: sourcesForPhoto(meta),
      albumSlugs: photoToAlbums.get(filename) || [],
    };
    photos.push(photo);
  }

  // Sort: newest first, then filename.
  photos.sort((a, b) => {
    const da = a.takenAt ? Date.parse(a.takenAt) : 0;
    const db = b.takenAt ? Date.parse(b.takenAt) : 0;
    if (db !== da) return db - da;
    return a.file.localeCompare(b.file);
  });

  const albumsOut = albums
    .map((a) => {
      const albumPhotos = a.photoFiles
        .map((f) => photos.find((p) => p.file === f))
        .filter(Boolean);
      const coverPhoto = (a.cover && photos.find((p) => p.file === a.cover)) || albumPhotos[0] || null;
      return {
        slug: a.slug,
        title: a.title,
        description: a.description,
        order: a.order,
        count: albumPhotos.length,
        coverPhotoId: coverPhoto?.id || null,
        photoIds: albumPhotos.map((p) => p.id),
      };
    })
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    site: {
      title: String(site.title || 'pics.mcds.moe'),
      description: String(site.description || 'A public photo gallery.'),
      author: String(site.author || ''),
      baseUrl: String(site.baseUrl || 'https://pics.mcds.moe'),
      language: String(site.language || 'en'),
      links: Array.isArray(site.links) ? site.links.filter((l) => l && l.url && l.label).map((l) => ({ label: String(l.label).slice(0, 60), url: String(l.url).slice(0, 500) })) : [],
      imprintUrl: 'https://mcds.moe/imprint',
      privacyUrl: 'https://mcds.moe/privacy',
    },
    photos,
    albums: albumsOut,
  };

  // Remove stale media dirs not referenced.
  const referenced = new Set(photos.map((p) => p.id));
  const mediaEntries = await fs.readdir(MEDIA_DIR, { withFileTypes: true }).catch(() => []);
  for (const entry of mediaEntries) {
    if (entry.isDirectory() && !referenced.has(entry.name)) {
      await fs.rm(path.join(MEDIA_DIR, entry.name), { recursive: true, force: true });
      console.log(`[media] removed stale ${entry.name}`);
    }
  }
  // Remove cache entries for missing files.
  for (const key of Object.keys(cache.photos)) {
    if (!photoMetaByFile.has(key)) delete cache.photos[key];
  }

  await saveCache(cache);
  await fs.writeFile(MANIFEST_FILE, JSON.stringify(manifest, null, 2));

  // Also emit a public manifest copy without source filenames for the client.
  const publicManifest = {
    ...manifest,
    photos: manifest.photos.map(({ file, ...rest }) => rest),
  };
  await fs.mkdir(PUBLIC_DIR, { recursive: true });
  await fs.writeFile(path.join(PUBLIC_DIR, 'manifest.json'), JSON.stringify(publicManifest));

  console.log(`[media] Wrote manifest: ${photos.length} photos, ${albumsOut.length} albums`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
