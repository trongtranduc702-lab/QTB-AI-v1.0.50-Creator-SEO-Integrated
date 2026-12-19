FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    bash blender chromium ffmpeg fonts-dejavu-core fonts-noto-cjk fonts-noto-core \
    imagemagick python3 python3-numpy python3-pil \
    && ln -s /usr/bin/convert /usr/local/bin/magick \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/qtb-render
RUN npm install --no-audit --no-fund \
    react@19.2.3 react-dom@19.2.3 remotion@4.0.542 @remotion/cli@4.0.542 \
    @remotion/bundler@4.0.542 @remotion/renderer@4.0.542 @remotion/motion-blur@4.0.542 \
    @remotion/transitions@4.0.542 @remotion/three@4.0.542 @react-three/fiber@9.4.0 \
    playwright@1.57.0 three@0.182.0 \
    && PLAYWRIGHT_BROWSERS_PATH=/opt/qtb-browsers npx playwright install chromium
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/qtb-browsers \
    CHROME_BIN=/usr/bin/chromium CHROME_PATH=/usr/bin/chromium \
    XDG_CACHE_HOME=/tmp/qtb-cache XDG_CONFIG_HOME=/tmp/qtb-config \
    PYTHONPYCACHEPREFIX=/tmp/qtb-python \
    PATH=/opt/qtb-render/node_modules/.bin:$PATH
