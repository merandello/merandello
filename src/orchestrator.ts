import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from './config.js';
import { createLogger } from './logger.js';
import { BrowserManager } from './browser.js';
import { seedPatterns } from './patterns/seeds.js';
import { validateCode } from './validator.js';
import { Transport } from './dj/transport.js';
import { AudioAnalysis } from './dj/audio-analysis.js';
import { SetDirector } from './dj/set-director.js';
import { TransitionEngine } from './dj/transition-engine.js';
import { PatternComposer } from './dj/pattern-composer.js';
import { IntentProcessor } from './dj/intent.js';
import { VisualDirector } from './dj/visual-director.js';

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

  // DJ layers
  const transport = new Transport();
  const audio = new AudioAnalysis();
  const composer = new PatternComposer();
  const transitions = new TransitionEngine(transport, browser);
  const visuals = new VisualDirector(browser);
  const intentProcessor = new IntentProcessor();
  const director = new SetDirector({
    transport,
    audio,
    composer,
    transitions,
    visuals,
  });

  // Health endpoint
  server.get('/health', async () => {
    const [music, visualsStatus] = await Promise.all([
      browser.getMusicStatus(),
      browser.getVisualsStatus(),
    ]);
    const directorState = director.getState();
    return {
      ready: music.ready && visualsStatus.ready,
      music: { playing: music.playing, patternCount: music.patternCount, error: music.error },
      visuals: { playing: visualsStatus.playing, patternCount: visualsStatus.patternCount, error: visualsStatus.error },
      currentPattern: currentPatternName,
      currentVisual: currentVisualName,
      dj: {
        stage: directorState.currentStage,
        targetEnergy: directorState.targetEnergy,
        actualEnergy: directorState.actualEnergy,
        nextStageIn: directorState.nextStageIn,
        setElapsedMs: directorState.setElapsedMs,
      },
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

  // Intent endpoint — send high-level direction to the DJ
  server.post<{ Body: Record<string, unknown> }>('/intent', async (req) => {
    const intent = intentProcessor.parse(req.body, 'api');
    if (!intent) {
      return { success: false, error: 'Could not parse intent. Use { mood, energy, genre, transition, code, or text }' };
    }

    director.pushIntent(intent);
    log.info({ intent }, 'Intent received via API');
    await browser.updateDisplay({ message: `intent: ${intent.type} → ${intent.value}` });
    return { success: true, intent };
  });

  // DJ status endpoint
  server.get('/dj', async () => {
    return {
      director: director.getState(),
      transport: transport.getState(),
      audio: audio.getState(),
      layers: composer.getLayers(),
    };
  });

  await server.listen({ port: config.staticPort, host: '0.0.0.0' });
  log.info({ port: config.staticPort }, 'Static server started');

  // 2. Launch browser
  await browser.launch(config);
  await browser.waitForEngines();
  log.info('Engines ready');

  // 3. Initialize DJ layers
  const page = browser.getPage();
  if (page) {
    await transport.init(page);
    await audio.init(page);
    transport.startPolling();
    audio.startPolling();
    log.info('Transport + audio analysis initialized');
  }

  // 4. Start the autonomous DJ
  log.info('Starting autonomous DJ...');
  await director.start();

  await browser.updateDisplay({
    patternName: 'DJ: intro',
    status: 'autonomous DJ active',
    message: 'Merandello DJ starting — intro stage',
  });

  currentPatternName = 'DJ: intro';
  log.info('Autonomous DJ active — use POST /intent to influence the set');

  // 5. Graceful shutdown
  async function shutdown(signal: string): Promise<void> {
    if (!running) return;
    running = false;
    log.info({ signal }, 'Shutting down');

    director.stop();
    transport.stopPolling();
    audio.stopPolling();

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
