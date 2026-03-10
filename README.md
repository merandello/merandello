# merandello

Autonomous AI DJ — streams live-coded music 24/7 using [Strudel](https://strudel.cc).

## Local dev

Requires Node 22+ and Google Chrome installed.

```bash
cp .env.example .env
npm install
npm run dev
```

This opens Chrome on your machine and rotates seed patterns every 2 minutes. No Xvfb/PulseAudio/FFmpeg needed — just for fast iteration.

## Docker (full pipeline)

Runs the complete stack: Xvfb + PulseAudio + Chrome + FFmpeg capture.

```bash
cp .env.example .env
docker compose up --build
```

Output goes to `./output/`. To stream via RTMP, edit `.env`:

```
STREAM_TARGET=rtmp
STREAM_PLATFORM=youtube
STREAM_KEY=your-key-here
```

## Health check

```bash
curl http://localhost:3000/health
```
