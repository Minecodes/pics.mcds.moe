import fs from 'node:fs';
import path from 'node:path';

export type PhotoLink = { label: string; url: string };

export type PhotoExif = {
  make: string | null;
  model: string | null;
  lens: string | null;
  focalLength: number | null;
  aperture: number | null;
  exposureTime: number | null;
  exposureTimeLabel: string | null;
  iso: number | null;
  dateTaken: string | null;
};

export type PhotoSources = {
  avif: string;
  webp: string;
  jpg: string;
  fallback: string;
  width: number;
  height: number;
};

export type Photo = {
  id: string;
  slug: string;
  title: string;
  alt: string;
  caption: string;
  links: PhotoLink[];
  width: number;
  height: number;
  aspectRatio: number;
  dominantColor: string;
  lqip: string;
  takenAt: string | null;
  exif: PhotoExif;
  sources: PhotoSources;
  albumSlugs: string[];
};

export type Album = {
  slug: string;
  title: string;
  description: string;
  order: number;
  count: number;
  coverPhotoId: string | null;
  photoIds: string[];
};

export type Site = {
  title: string;
  description: string;
  author: string;
  baseUrl: string;
  language: string;
  links: PhotoLink[];
  imprintUrl: string;
  privacyUrl: string;
};

export type Manifest = {
  version: number;
  generatedAt: string;
  site: Site;
  photos: Photo[];
  albums: Album[];
};

let cached: Manifest | null = null;

export function getManifest(): Manifest {
  if (cached) return cached;
  const file = path.resolve(process.cwd(), 'generated/manifest.json');
  if (!fs.existsSync(file)) {
    cached = {
      version: 1,
      generatedAt: new Date().toISOString(),
      site: {
        title: 'pics.mcds.moe',
        description: 'A public photo gallery.',
        author: '',
        baseUrl: 'https://pics.mcds.moe',
        language: 'en',
        links: [],
        imprintUrl: 'https://mcds.moe/imprint',
        privacyUrl: 'https://mcds.moe/privacy',
      },
      photos: [],
      albums: [],
    };
    return cached;
  }
  cached = JSON.parse(fs.readFileSync(file, 'utf8')) as Manifest;
  return cached;
}

export function getPhotoById(id: string): Photo | undefined {
  return getManifest().photos.find((p) => p.id === id);
}

export function getAlbumBySlug(slug: string): Album | undefined {
  return getManifest().albums.find((a) => a.slug === slug);
}

export function photosForAlbum(slug: string): Photo[] {
  const m = getManifest();
  const album = m.albums.find((a) => a.slug === slug);
  if (!album) return [];
  const byId = new Map(m.photos.map((p) => [p.id, p]));
  return album.photoIds.map((id) => byId.get(id)).filter((p): p is Photo => Boolean(p));
}

export function coverPhotoForAlbum(slug: string): Photo | undefined {
  const m = getManifest();
  const album = m.albums.find((a) => a.slug === slug);
  if (!album) return undefined;
  if (album.coverPhotoId) return m.photos.find((p) => p.id === album.coverPhotoId);
  return photosForAlbum(slug)[0];
}

export function formatAperture(value: number | null): string | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isInteger(n) ? `f/${n}` : `f/${n.toFixed(1)}`;
}

export function formatFocalLength(value: number | null): string | null {
  if (value == null) return null;
  return `${Math.round(Number(value))} mm`;
}

export function formatIso(value: number | null): string | null {
  if (value == null) return null;
  return `ISO ${Math.round(Number(value))}`;
}

export function formatDate(value: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(d);
}

export function formatDateLong(value: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'long',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function exifSummary(exif: PhotoExif): string {
  const parts = [
    formatFocalLength(exif.focalLength),
    formatAperture(exif.aperture),
    exif.exposureTimeLabel,
    formatIso(exif.iso),
  ].filter(Boolean);
  return parts.join(' · ');
}
