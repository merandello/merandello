FROM node:22-bookworm

# === s6-overlay ===
ARG S6_OVERLAY_VERSION=3.2.0.2
ADD https://github.com/just-containers/s6-overlay/releases/download/v${S6_OVERLAY_VERSION}/s6-overlay-noarch.tar.xz /tmp
ADD https://github.com/just-containers/s6-overlay/releases/download/v${S6_OVERLAY_VERSION}/s6-overlay-x86_64.tar.xz /tmp
RUN tar -C / -Jxpf /tmp/s6-overlay-noarch.tar.xz && \
    tar -C / -Jxpf /tmp/s6-overlay-x86_64.tar.xz && \
    rm /tmp/s6-overlay-*.tar.xz

# === System dependencies ===
RUN apt-get update && apt-get install -y --no-install-recommends \
    xvfb \
    x11-utils \
    pulseaudio \
    pulseaudio-utils \
    ffmpeg \
    wget \
    fonts-noto \
    fonts-noto-color-emoji \
    dbus \
    && rm -rf /var/lib/apt/lists/*

# === Playwright Chromium ===
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
RUN npx playwright install --with-deps chromium

# === Application code ===
COPY src/ src/
COPY public/ public/
COPY tsconfig.json ./

# === s6 service definitions ===
COPY docker/s6-rc.d/ /etc/s6-overlay/s6-rc.d/
RUN chmod +x /etc/s6-overlay/s6-rc.d/*/run 2>/dev/null || true

# === PulseAudio config ===
COPY docker/pulse/default.pa /etc/pulse/default.pa
COPY docker/pulse/daemon.conf /etc/pulse/daemon.conf

# === FFmpeg scripts ===
COPY docker/scripts/ /app/docker/scripts/
RUN chmod +x /app/docker/scripts/*.sh

# === Output directory ===
RUN mkdir -p /app/output /run/pulse

# === s6-overlay env ===
ENV S6_KEEP_ENV=1
ENV S6_BEHAVIOUR_IF_STAGE2_FAILS=2
ENV S6_CMD_WAIT_FOR_SERVICES_MAXTIME=60000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --retries=3 --start-period=120s \
    CMD wget -q -O- http://localhost:3000/health || exit 1

ENTRYPOINT ["/init"]
