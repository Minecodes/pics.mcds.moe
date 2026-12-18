# Deployment

The project builds to a static `dist/` directory and is intended to be served by [Static Web Server (SWS)](https://static-web-server.net/).

## Local production build

Requirements: Node.js 22+.

```bash
npm ci
npm run build
```

Output: `dist/`

Preview locally with Astro:

```bash
npm run preview
```

## Docker

The Docker build processes `content/photos/` at build time and publishes only the generated static site.

### Build

```bash
docker build -t pics-mcds-moe:local .
```

### Run

```bash
docker run --rm -p 8080:8080 \
  --read-only \
  --cap-drop ALL \
  --security-opt no-new-privileges:true \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  pics-mcds-moe:local
```

Open `http://localhost:8080`.

### Docker Compose

```bash
docker compose up --build
```

`compose.yaml` includes a hardened runtime profile (read-only FS, dropped capabilities, no-new-privileges).

## Runtime hardening

The image/runtime is configured for static serving only:

- Multi-stage build: Node/build tooling is not present in the runtime image.
- Runtime base: `joseluisq/static-web-server:2-alpine`.
- Runs as non-root user (`65532:65532`).
- Listens on unprivileged port `8080`.
- No source photos/originals copied into runtime image (only `dist/`).
- Security headers configured in `sws.toml`.

Recommended platform settings:

- Read-only root filesystem
- Drop all Linux capabilities
- `no-new-privileges`
- No privileged mode
- Resource limits (CPU/memory)
- Only expose port 8080 behind a TLS-terminating reverse proxy

## HTTP security headers

`sws.toml` sets (for HTML/routes):

- `Content-Security-Policy` (self-only; no third-party origins)
- `Referrer-Policy: no-referrer`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Permissions-Policy` (camera/mic/geo/payment/usb disabled)
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin`

Also configured:

- Immutable caching for hashed assets (`/_assets/**`, `/media/**`)
- `no-cache` for HTML and `manifest.json`
- Directory listing disabled
- Hidden files ignored

If you deploy behind another proxy/CDN, ensure it preserves or complements these headers and does not inject third-party scripts.

## TLS / hosting checklist

- Serve only over HTTPS.
- Enable HSTS at the TLS edge (recommended once HTTPS is fully stable).
- Use EU/EEA hosting if required for your GDPR setup.
- Keep a Data Processing Agreement (DPA) with the host/CDN provider where applicable.
- Minimize access logs, anonymize where possible, and set short retention.
- Do not enable third-party analytics/fonts/CDN scripts.
- Confirm `https://mcds.moe/privacy` describes this gallery’s actual hosting/log behavior.

## CI

GitHub Actions has one workflow:

- `.github/workflows/docker.yml` — builds the Docker image, verifies external URLs as part of that build, and pushes to GHCR on non-PR events.

There is no separate Node build job: media generation, site build, and the external URL check all happen once inside the Docker build.

Docker builds use BuildKit cache mounts for `/app/generated` and `/app/public/media`, so the incremental media cache from `scripts/build-media.mjs` survives across builds. `docker.yml` imports the BuildKit cache from the GitHub Actions cache and exports it on non-PR events (`cache-from: type=gha`, `cache-to: type=gha,mode=max`). Unchanged photos should log `cached`; only changed photos are regenerated.

The external-URL check in `scripts/check-external-urls.mjs` currently allows only:

- `https://pics.mcds.moe/...` (site URLs)
- `https://mcds.moe` (configured external website link)
- `https://mcds.moe/imprint`
- `https://mcds.moe/privacy`
- `http://scripts.sil.org/OFL` (Atkinson Hyperlegible font license text)
- `http://www.w3.org/2000/svg` (SVG namespace)
- `http://www.sitemaps.org/schemas/sitemap/0.9` (sitemap namespace)

Update the allowlist when `content/site.yml` base URL or legal URLs change.
