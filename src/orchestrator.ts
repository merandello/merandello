import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from './config.js';
import { createLogger } from './logger.js';
import { BrowserManager } from './browser.js';
import { seedPatterns } from './patterns/seeds.js';
import { validateCode } from './validator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const log = createLogger('orchestrator');

export async function startOrchestrator(config: Config): Promise<void> {
  const startTime = Date.now();
  let currentPatternIndex = 0;
  let currentPatternName = '';
  let currentVisualName = '';
  let running = true;

  // 1. Start static file server
  const server = Fastify({ logger: false });

  await server.register(fastifyStatic, {
    root: path.resolve(__dirname, '..', 'public'),
    prefix: '/',
  });

  const browser = new BrowserManager();

  // Health endpoint
  server.get('/health', async () => {
    const [music, visuals] = await Promise.all([
      browser.getMusicStatus(),
      browser.getVisualsStatus(),
    ]);
    return {
      ready: music.ready && visuals.ready,
      music: { playing: music.playing, patternCount: music.patternCount, error: music.error },
      visuals: { playing: visuals.playing, patternCount: visuals.patternCount, error: visuals.error },
      currentPattern: currentPatternName,
      currentVisual: currentVisualName,
      uptimeMs: Date.now() - startTime,
    };
  });

  // Live visual update endpoint
  server.post<{ Body: { code: string } }>('/visuals', async (req) => {
    const { code } = req.body;

    const validation = validateCode(code);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const result = await browser.evaluateVisuals(code);
    if (result.success) {
      currentVisualName = 'live';
      log.info('Live visual update applied');
    }
    return result;
  });

  // Live music update endpoint
  server.post<{ Body: { code: string } }>('/music', async (req) => {
    const { code } = req.body;

    const validation = validateCode(code);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    await browser.stopMusic();
    const result = await browser.evaluateMusic(code);
    if (result.success) {
      currentPatternName = 'live';
      log.info('Live music update applied');
    }
    return result;
  });

  await server.listen({ port: config.staticPort, host: '0.0.0.0' });
  log.info({ port: config.staticPort }, 'Static server started');

  // 2. Launch browser
  await browser.launch(config);
  await browser.waitForEngines();
  log.info('Engines ready, starting pattern rotation');

  // 3. Music-only rotation loop
  async function playNextMusic(): Promise<void> {
    const pattern = seedPatterns[currentPatternIndex % seedPatterns.length];

    const validation = validateCode(pattern.musicCode);
    if (!validation.valid) {
      log.warn({ pattern: pattern.name, error: validation.error }, 'Music validation failed, skipping');
      currentPatternIndex++;
      return;
    }

    log.info({ pattern: pattern.name, index: currentPatternIndex }, 'Playing pattern');

    await browser.stopMusic();
    const [musicResult, visualResult] = await Promise.all([
      browser.evaluateMusic(pattern.musicCode),
      browser.evaluateVisuals(pattern.visualCode),
    ]);

    log.info({ music: musicResult, visual: visualResult }, 'Evaluate results');

    if (musicResult.success) {
      currentPatternName = pattern.name;
      currentVisualName = pattern.name;
      await browser.updateDisplay({
        patternName: pattern.name,
        code: pattern.musicCode,
        status: `pattern #${currentPatternIndex + 1}`,
      });
    }
    if (!musicResult.success) {
      log.error({ pattern: pattern.name, error: musicResult.error }, 'Music evaluation failed');
    }
    if (!visualResult.success) {
      log.error({ pattern: pattern.name, error: visualResult.error }, 'Visual evaluation failed');
    }

    currentPatternIndex++;
  }

  // Play first pattern (music + visual)
  await playNextMusic();

  // Rotation timer (music only)
  const rotationInterval = setInterval(async () => {
    if (!running) return;
    try {
      await playNextMusic();
    } catch (e) {
      log.error({ err: e }, 'Error during pattern rotation');
    }
  }, config.patternRotateIntervalMs);

  // 4. Graceful shutdown
  async function shutdown(signal: string): Promise<void> {
    if (!running) return;
    running = false;
    log.info({ signal }, 'Shutting down');

    clearInterval(rotationInterval);

    try {
      await browser.close();
    } catch (e) {
      log.error({ err: e }, 'Error closing browser');
    }

    try {
      await server.close();
    } catch (e) {
      log.error({ err: e }, 'Error closing server');
    }

    process.exit(0);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
