# QTB.AI full web + integrated Creator engine
FROM node:22-bookworm-slim AS deps
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY template-engine/package.json template-engine/package-lock.json ./template-engine/
RUN cd template-engine && npm ci --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runtime
ARG YTDLP_VERSION=2026.08.19
WORKDIR /app
ENV NODE_ENV=production \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    REMOTION_BROWSER_EXECUTABLE=/usr/bin/chromium \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    FFPROBE_PATH=/usr/bin/ffprobe
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg chromium ca-certificates tini fonts-dejavu-core fonts-liberation python3 python3-pip \
    && python3 -m pip install --break-system-packages --no-cache-dir "yt-dlp[default]==${YTDLP_VERSION}" \
    && printf '%s\n' '--js-runtimes node' > /etc/yt-dlp.conf \
    && yt-dlp --version \
    && rm -rf /var/lib/apt/lists/* /root/.cache
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/template-engine/node_modules ./template-engine/node_modules
COPY . .
RUN mkdir -p data outputs template-engine/media template-engine/videos && chown -R node:node /app
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","server/index.js"]
