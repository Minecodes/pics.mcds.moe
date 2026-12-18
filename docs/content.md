# Content management

This project generates a static gallery from source photos and YAML metadata.

## Directory layout

```text
content/
  site.yml            # Global site settings
  albums/*.yml        # Album definitions
  photos/             # Source photos (input only, not published)
scripts/build-media.mjs  # Build pipeline
generated/            # Build artifacts (gitignored)
public/media/         # Generated web derivatives (gitignored)
```

## Add photos

1. Place source images in `content/photos/`.
2. Run `npm run build:media` (or `npm run build`).

Supported inputs: `.jpg`, `.jpeg`, `.png`, `.webp`, `.tif`, `.tiff`, `.avif`, `.heic`, `.heif`.

### Important

- Files in `content/photos/` are **source inputs**. They are not copied to `dist/`.
- The build creates web derivatives in `public/media/` and strips metadata.
- `content/photos/*` is ignored by git by default (except `.gitkeep` / `README.md`) to avoid accidentally publishing private/original files. Commit source photos only when you intentionally want them in the repository and you have the rights to do so.

## Configure the site

Edit `content/site.yml`:

```yaml
title: "pics.mcds.moe"
description: "A public photo gallery."
author: "mcds"
baseUrl: "https://pics.mcds.moe"
language: "en"
links:
  - label: "Website"
    url: "https://mcds.moe"
```

Notes:

- `baseUrl` is used for canonical URLs, sitemap, and Open Graph URLs.
- `links` are rendered as external links in the header.
- Imprint/Privacy links are intentionally fixed to:
  - `https://mcds.moe/imprint`
  - `https://mcds.moe/privacy`

## Define albums

Create one YAML file per album in `content/albums/`:

```yaml
title: "Travel"
description: "Selected travel photos."
cover: "IMG_1234.jpg"   # optional; filename from content/photos/
order: 10               # optional; lower numbers first
photos:
  - IMG_1234.jpg
  - IMG_5678.jpg
```

Rules:

- `photos` entries reference **filenames** from `content/photos/`.
- A photo can appear in multiple albums.
- If `cover` is omitted, the first available album photo is used.
- Unknown/missing photo filenames are skipped.
- Photos not listed in any album still appear in the “All photos” view on the home page.

## Build pipeline

`npm run build:media` (`scripts/build-media.mjs`):

1. Reads source images from `content/photos/`.
2. Reads EXIF metadata (GPS parsing disabled).
3. Exports only a **whitelisted** EXIF subset to the public manifest.
4. Generates responsive derivatives (AVIF/WebP/JPG) without metadata.
5. Generates LQIP placeholders and dominant colors.
6. Writes:
   - `generated/manifest.json` (internal build manifest)
   - `public/manifest.json` (public manifest, no source filenames)
   - `public/media/<photo-id>/*` (derivatives)

The build is incremental using `generated/.media-cache.json` (content-hash based).

## EXIF whitelist

Only these fields may be published (when present):

- Camera make/model
- Lens
- Focal length
- Aperture
- Shutter speed
- ISO
- Date taken

Never published:

- GPS coordinates/location metadata
- Serial numbers / owner fields
- User comments / maker notes
- Raw EXIF blobs
- Original source files

## External links

Per-photo external links can be added in the manifest/build model (the UI supports `links` with `label` and `url`). External links are rendered with:

- `target="_blank"`
- `rel="noopener noreferrer external"`

Do not use tracking parameters in URLs.
