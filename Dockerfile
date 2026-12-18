# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build
WORKDIR /app

ENV NODE_ENV=production

# Install dependencies first for better layer caching.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Ensure cache mount targets exist before the build step.
RUN mkdir -p /app/generated /app/public/media

# Copy source.
COPY astro.config.mjs tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
COPY public ./public
COPY content ./content

# Build media derivatives and static site.
# Source photos are read from content/photos during build.
# BuildKit cache mounts let the incremental media cache survive across builds.
RUN --mount=type=cache,id=pics-mcds-generated,target=/app/generated,sharing=locked \
    --mount=type=cache,id=pics-mcds-media,target=/app/public/media,sharing=locked \
    npm run build

# Fail the image build on unexpected external URLs instead of running a second CI build.
RUN node scripts/check-external-urls.mjs dist

# Runtime: minimal static web server.
FROM joseluisq/static-web-server:2-alpine AS runtime

LABEL org.opencontainers.image.source="https://github.com/Minecodes/pics.mcds.moe"
LABEL org.opencontainers.image.description="Static GDPR-conscious public photo gallery"
LABEL org.opencontainers.image.licenses="MIT AND LicenseRef-All-Rights-Reserved AND OFL-1.1"

# Copy built site and server config.
COPY --chown=65532:65532 sws.toml /etc/sws.toml
COPY --from=build --chown=65532:65532 /app/dist /public

# Run as non-root.
USER 65532:65532

EXPOSE 8080

ENV SERVER_CONFIG_FILE=/etc/sws.toml

STOPSIGNAL SIGQUIT

CMD ["static-web-server", "--config-file", "/etc/sws.toml"]
