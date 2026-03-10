import 'dotenv/config';
import { z } from 'zod';

const rawSchema = z.object({
  devMode: z.coerce.boolean().default(false),

  streamTarget: z.enum(['file', 'rtmp']).default('file'),
  streamPlatform: z.enum(['youtube', 'twitch']).default('youtube'),
  streamUrl: z.string().default(''),
  streamKey: z.string().default(''),

  display: z.string().default(':99'),
  screenWidth: z.coerce.number().optional(),
  screenHeight: z.coerce.number().optional(),
  screenFps: z.coerce.number().default(30),

  patternRotateIntervalMs: z.coerce.number().default(120_000),
  staticPort: z.coerce.number().default(3000),
  outputDir: z.string().default('./output'),

  logLevel: z.enum(['debug', 'info', 'warn', 'error']).optional(),
});

const configSchema = rawSchema.transform((raw) => ({
  ...raw,
  screenWidth: raw.screenWidth ?? (raw.devMode ? 640 : 1920),
  screenHeight: raw.screenHeight ?? (raw.devMode ? 480 : 1080),
  logLevel: raw.logLevel ?? (raw.devMode ? 'debug' as const : 'info' as const),
}));

export type Config = z.infer<typeof configSchema>;

export function loadConfig(): Config {
  return configSchema.parse({
    devMode: process.env.DEV_MODE,
    streamTarget: process.env.STREAM_TARGET,
    streamPlatform: process.env.STREAM_PLATFORM,
    streamUrl: process.env.STREAM_URL,
    streamKey: process.env.STREAM_KEY,
    display: process.env.DISPLAY,
    screenWidth: process.env.SCREEN_WIDTH,
    screenHeight: process.env.SCREEN_HEIGHT,
    screenFps: process.env.SCREEN_FPS,
    patternRotateIntervalMs: process.env.PATTERN_ROTATE_INTERVAL_MS,
    staticPort: process.env.STATIC_PORT,
    outputDir: process.env.OUTPUT_DIR,
    logLevel: process.env.LOG_LEVEL,
  });
}
