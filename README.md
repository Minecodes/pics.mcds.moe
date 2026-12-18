# pics.mcds.moe

A static, GDPR/DSGVO-conscious public photo gallery built with [Astro](https://astro.build/) and served by [Static Web Server](https://static-web-server.net/).

## Features

- Static output (no runtime backend/database)
- Album pages + all-photos view
- Responsive image grid with lazy loading and small thumbnails (AVIF/WebP/JPG)
- Lightbox with keyboard/touch navigation and zoom
- EXIF panel (whitelisted fields only; no GPS/raw metadata published)
- External links per photo/site (safe `rel` attributes)
- No tracking, no cookies, no third-party requests by default
- No download/original publishing
- Hardened minimal Docker image (non-root, read-only-friendly, security headers)

## Privacy / GDPR notes

This project is designed for data minimization:

- Build-time image derivatives are re-encoded **without metadata** (EXIF/GPS stripped).
- Only a whitelist of EXIF fields is exported to the public manifest (`camera`, `lens`, `focalLength`, `aperture`, `shutter`, `ISO`, `dateTaken`).
- GPS/location data is never parsed into the public manifest.
- No analytics, fonts, scripts, or images are loaded from third parties.
- Footer legal links point to:
  - `https://mcds.moe/imprint`
  - `https://mcds.moe/privacy`

> Legal compliance also depends on your hosting/operator setup and the content of your imprint/privacy pages.

See detailed docs in [`docs/`](./docs/README.md).

## Content

### Add photos

Put source images into:

```text
content/photos/
```

Supported input formats: `.jpg`, `.jpeg`, `.png`, `.webp`, `.tif`, `.tiff`, `.avif`, `.heic`, `.heif`.

The build generates optimized derivatives into `public/media/` (gitignored) and a manifest into `generated/`.

Source photos in `content/photos/` are tracked by git so the gallery can be rebuilt from the repository. See [`LICENSE-IMAGES`](./LICENSE-IMAGES) for rights and reuse rules.

### Define albums

Create YAML files in `content/albums/`, e.g. `content/albums/travel.yml`:

```yaml
title: "Travel"
description: "Selected travel photos."
cover: "IMG_1234.jpg"   # optional, filename from content/photos/
order: 10
photos:
  - IMG_1234.jpg
  - IMG_5678.jpg
```

### Site config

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

## Development

```bash
npm install
npm run build:media   # generate derivatives + manifest from content/photos
npm run dev
```

For a production build:

```bash
npm run build
```

The static site is written to `dist/`.

## Docker

Build the image (photos in `content/photos` are processed at build time):

```bash
docker build -t pics-mcds-moe:local .
```

Run:

```bash
docker run --rm -p 8080:8080 \
  --read-only \
  --cap-drop ALL \
  --security-opt no-new-privileges:true \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  pics-mcds-moe:local
```

Then open `http://localhost:8080`.

### Runtime hardening

The container:

- serves static files only (SWS)
- runs as non-root (`65532:65532`)
- listens on unprivileged port `8080`
- includes security headers via `sws.toml`
- contains no source photos/originals in the final image, only generated web derivatives

Recommended deployment:

- place behind TLS (HTTPS/HSTS at edge/reverse proxy)
- EU hosting + DPA
- disable/minimize access logs and set short retention
- keep filesystem read-only and capabilities dropped

## Project structure

```text
content/
  photos/           # source photos (not published)
  albums/           # album YAML files
  site.yml
scripts/
  build-media.mjs   # EXIF whitelist + derivative generation
src/                # Astro site
docs/               # project documentation
sws.toml            # static-web-server config + headers
Dockerfile
```

## Documentation

- [`docs/content.md`](./docs/content.md) — content and album workflow
- [`docs/deployment.md`](./docs/deployment.md) — Docker/SWS deployment and hardening
- [`docs/privacy.md`](./docs/privacy.md) — privacy/GDPR-DSGVO technical notes

## License

- Source code, configuration, and documentation: [MIT License](./LICENSE).
- Photographs and generated image derivatives: [All Rights Reserved](./LICENSE-IMAGES); no reuse without permission.
- Atkinson Hyperlegible font: SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
- Third-party dependencies remain under their respective upstream licenses.
