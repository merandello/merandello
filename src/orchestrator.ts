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
  server.post<{ Body: { code: string; message?: string } }>('/visuals', async (req) => {
    const { code, message } = req.body;

    const validation = validateCode(code);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const result = await browser.evaluateVisuals(code);
    if (result.success) {
      currentVisualName = 'live';
      log.info('Live visual update applied');
      await browser.updateDisplay({ status: 'visuals updated', message });
    }
    return result;
  });

  // Message endpoint
  server.post<{ Body: { message: string } }>('/message', async (req) => {
    const { message } = req.body;
    if (!message || typeof message !== 'string') {
      return { success: false, error: 'message is required' };
    }
    await browser.updateDisplay({ message });
    log.info({ message }, 'Message sent to display');
    return { success: true };
  });

  // Live music update endpoint
  server.post<{ Body: { code: string; message?: string } }>('/music', async (req) => {
    const { code, message } = req.body;

    const validation = validateCode(code);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    await browser.stopMusic();
    const result = await browser.evaluateMusic(code);
    if (result.success) {
      currentPatternName = 'live';
      log.info('Live music update applied');
      await browser.updateDisplay({
        patternName: 'live',
        code,
        status: 'music updated',
        message,
      });
    }
    return result;
  });

  await server.listen({ port: config.staticPort, host: '0.0.0.0' });
  log.info({ port: config.staticPort }, 'Static server started');

  // 2. Launch browser
  await browser.launch(config);
  await browser.waitForEngines();
  log.info('Engines ready');

  // 3. Load initial seed pattern (first one), then wait for API calls
  {
    const initial = seedPatterns[0];
    log.info({ pattern: initial.name }, 'Loading initial pattern');

    const [musicResult, visualResult] = await Promise.all([
      browser.evaluateMusic(initial.musicCode),
      browser.evaluateVisuals(initial.visualCode),
    ]);

    if (musicResult.success) {
      currentPatternName = initial.name;
      currentVisualName = initial.name;
      await browser.updateDisplay({
        patternName: initial.name,
        code: initial.musicCode,
        status: 'ready — waiting for API',
      });
    }
    if (!musicResult.success) {
      log.error({ pattern: initial.name, error: musicResult.error }, 'Initial music evaluation failed');
    }
    if (!visualResult.success) {
      log.error({ pattern: initial.name, error: visualResult.error }, 'Initial visual evaluation failed');
    }
  }

  log.info('API-only mode — use POST /music and POST /visuals to change patterns');

  // 4. Graceful shutdown
  async function shutdown(signal: string): Promise<void> {
    if (!running) return;
    running = false;
    log.info({ signal }, 'Shutting down');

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
