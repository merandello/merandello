#!/bin/sh
set -e

STREAM_TARGET="${STREAM_TARGET:-file}"
STREAM_KEY="${STREAM_KEY:-}"
STREAM_URL="${STREAM_URL:-}"
STREAM_PLATFORM="${STREAM_PLATFORM:-youtube}"
SCREEN_WIDTH="${SCREEN_WIDTH:-1920}"
SCREEN_HEIGHT="${SCREEN_HEIGHT:-1080}"
SCREEN_FPS="${SCREEN_FPS:-30}"
OUTPUT_DIR="${OUTPUT_DIR:-/app/output}"

# Common FFmpeg input + encoding args
FFMPEG_INPUT="-f x11grab -video_size ${SCREEN_WIDTH}x${SCREEN_HEIGHT} -framerate ${SCREEN_FPS} -i :99 -f pulse -i virtual_speaker.monitor"
FFMPEG_ENCODE="-c:v libx264 -preset veryfast -tune zerolatency -pix_fmt yuv420p -b:v 4500k -maxrate 4500k -bufsize 9000k -g $((SCREEN_FPS * 2)) -c:a aac -b:a 192k -ar 44100 -ac 2"

if [ "$STREAM_TARGET" = "rtmp" ]; then
  # Build RTMP URL
  if [ -z "$STREAM_URL" ] || [ -z "$STREAM_KEY" ]; then
    case "$STREAM_PLATFORM" in
      youtube)
        STREAM_URL="rtmp://a.rtmp.youtube.com/live2"
        ;;
      twitch)
        STREAM_URL="rtmp://live.twitch.tv/app"
        ;;
      *)
        echo "ERROR: Unknown platform '$STREAM_PLATFORM' and no STREAM_URL set"
        exit 1
        ;;
    esac
  fi

  if [ -z "$STREAM_KEY" ]; then
    echo "ERROR: STREAM_KEY is required for RTMP streaming"
    exit 1
  fi

  RTMP_DEST="${STREAM_URL}/${STREAM_KEY}"
  echo "Streaming to ${STREAM_PLATFORM} via RTMP"

  exec ffmpeg -nostdin \
    $FFMPEG_INPUT \
    $FFMPEG_ENCODE \
    -f flv \
    -flvflags no_duration_filesize \
    "$RTMP_DEST"
else
  # File output mode
  mkdir -p "$OUTPUT_DIR"
  TIMESTAMP=$(date +%Y%m%d_%H%M%S)
  OUTPUT_FILE="${OUTPUT_DIR}/merandello_${TIMESTAMP}.mp4"
  echo "Recording to ${OUTPUT_FILE}"

  exec ffmpeg -nostdin \
    $FFMPEG_INPUT \
    $FFMPEG_ENCODE \
    -movflags +faststart \
    "$OUTPUT_FILE"
fi
