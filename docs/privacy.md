# Privacy & GDPR/DSGVO notes

This document describes the project's technical privacy defaults. It is **not legal advice** and does not make the deployment automatically compliant.

## Design goals

- Data minimization
- No tracking
- No third-party requests by default
- Static delivery (no application database, no user accounts)

## What the gallery does

- Serves prebuilt static HTML/CSS/JS and generated image derivatives.
- Shows photos, albums, EXIF (whitelisted), and external links.
- Uses a client-side lightbox for viewing larger images.

## What the gallery does not do

- No analytics/tracking pixels
- No cookies for tracking
- No third-party fonts/scripts/CDN assets
- No embedded maps
- No download button for originals
- No original/source photo publishing
- No user accounts/comments

## Photo metadata (EXIF)

EXIF can contain personal data (e.g. GPS location, device identifiers, owner names).

This project’s build pipeline (`scripts/build-media.mjs`) applies minimization:

- Reads source EXIF for selected display fields.
- **Does not parse GPS** (`gps: false`).
- Exports only a whitelist to public JSON:
  - make/model
  - lens
  - focal length
  - aperture
  - shutter speed
  - ISO
  - date taken
- Re-encodes image derivatives without metadata.

Do not add raw GPS/owner/serial/comment fields to the public manifest.

## External links

The site can contain external links (e.g. personal site links). External links are marked and opened with:

- `target="_blank"`
- `rel="noopener noreferrer external"`

Users should be informed via the privacy policy that clicking external links leaves this site.

## Legal pages

This gallery intentionally links to centralized legal pages:

- Imprint: `https://mcds.moe/imprint`
- Privacy policy: `https://mcds.moe/privacy`

The privacy policy must accurately describe the real deployment of `pics.mcds.moe` (hosting provider, logs, retention, contact, rights, etc.).

## Hosting/operator responsibilities (still required)

Technical measures in this repo are only part of GDPR/DSGVO compliance. The operator should also ensure:

- HTTPS/TLS and HSTS at the edge
- EU/EEA hosting or appropriate transfer safeguards
- DPA with hosting/CDN providers where required
- Access log minimization/anonymization and short retention
- No additional tracking injected by hosting/reverse proxy
- Correct imprint/privacy content and controller/contact details
- Process for handling data-subject requests (access/deletion/objection etc.) as applicable
- Legal basis/review for publishing photos of identifiable persons

## Verification checklist

Before going live:

- Open browser devtools Network tab: only first-party requests on load/navigation/lightbox.
- Check Application/Storage: no unexpected cookies/localStorage.
- Inspect `dist/` and `public/manifest.json`: no GPS/original paths/private EXIF.
- Check response headers (CSP, Referrer-Policy, X-Content-Type-Options, etc.).
- Confirm imprint/privacy links work and match the deployment.
