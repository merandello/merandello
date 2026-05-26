import { chromium, type Browser, type Page } from 'playwright';
import type { Config } from './config.js';
import { createLogger } from './logger.js';

const log = createLogger('browser');

interface EngineStatus {
  ready: boolean;
  playing: boolean;
  patternCount: number;
  error: string | null;
}

interface EvalResult {
  success: boolean;
  error?: string;
}

export class BrowserManager {
  private browser: Browser | null = null;
  private page: Page | null = null;

  getPage(): Page | null {
    return this.page;
  }

  async launch(config: Config): Promise<void> {
    const isDocker = process.env.CONTAINER === 'true' || process.env.S6_KEEP_ENV === '1';

    const args = [
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--use-fake-ui-for-media-stream',
      '--no-first-run',
      '--disable-sync',
      '--disable-translate',
    ];

    if (isDocker) {
      args.push(
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
      );
    }

    log.info({ isDocker, args: args.length }, 'Launching browser');

    this.browser = await chromium.launch({
      headless: false,
      channel: isDocker ? undefined : 'chrome',
      args,
    });

    const context = await this.browser.newContext({
      viewport: {
        width: config.screenWidth,
        height: config.screenHeight,
      },
      ignoreHTTPSErrors: true,
    });

    this.page = await context.newPage();

    // Forward browser console to Node logs
    this.page.on('console', (msg) => {
      log.debug({ browser: true, type: msg.type() }, msg.text());
    });
    this.page.on('pageerror', (err) => {
      log.error({ browser: true, err: { message: err.message } }, 'Page error');
    });

    const url = `http://localhost:${config.staticPort}/strudel.html?w=${config.screenWidth}&h=${config.screenHeight}`;
    log.info({ url }, 'Navigating to Strudel page');
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });

    // Trigger AudioContext creation — strudel's initAudioOnFirstClick() listens on document
    await this.page.click('body');
    log.info('Body clicked for audio autoplay');
  }

  async waitForEngines(timeoutMs = 60_000): Promise<void> {
    if (!this.page) throw new Error('Browser not launched');

    log.info('Waiting for engines to initialize...');
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      const ready = await this.page.evaluate(() => {
        return (
          (window as any).__strudel?.ready === true &&
          (window as any).__visuals?.ready === true
        );
      });
      if (ready) {
        log.info('Strudel + Hydra ready');
        return;
      }
      await new Promise((r) => setTimeout(r, 500));
    }

    throw new Error(`Engines not ready after ${timeoutMs}ms`);
  }

  async evaluateMusic(code: string): Promise<EvalResult> {
    if (!this.page) throw new Error('Browser not launched');

    return this.page.evaluate(async (c: string) => {
      return (window as any).__strudel.evaluate(c);
    }, code);
  }

  async evaluateVisuals(code: string): Promise<EvalResult> {
    if (!this.page) throw new Error('Browser not launched');

    return this.page.evaluate(async (c: string) => {
      return (window as any).__visuals.evaluate(c);
    }, code);
  }

  async stopMusic(): Promise<void> {
    if (!this.page) return;

    await this.page.evaluate(() => {
      (window as any).__strudel.stop();
    });
  }

  async stopVisuals(): Promise<void> {
    if (!this.page) return;

    await this.page.evaluate(() => {
      (window as any).__visuals.stop();
    });
  }

  async stopAll(): Promise<void> {
    await this.stopMusic();
    await this.stopVisuals();
  }

  async getMusicStatus(): Promise<EngineStatus> {
    if (!this.page) {
      return { ready: false, playing: false, patternCount: 0, error: 'Browser not launched' };
    }

    return this.page.evaluate(() => {
      return (window as any).__strudel.getStatus();
    });
  }

  async getVisualsStatus(): Promise<EngineStatus> {
    if (!this.page) {
      return { ready: false, playing: false, patternCount: 0, error: 'Browser not launched' };
    }

    return this.page.evaluate(() => {
      return (window as any).__visuals.getStatus();
    });
  }

  async updateDisplay(info: { patternName?: string; code?: string; status?: string; message?: string }): Promise<void> {
    if (!this.page) return;

    await this.page.evaluate((i: any) => {
      (window as any).__updateDisplay(i);
    }, info);
  }

  /** Apply a filter sweep (for transition engine) */
  async evaluateFilterSweep(direction: 'up' | 'down', durationMs: number): Promise<void> {
    if (!this.page) return;

    await this.page.evaluate(({ dir, dur }: { dir: string; dur: number }) => {
      // This is a best-effort filter sweep on current audio
      // Strudel doesn't expose a direct global filter, so we log the intent
      console.log(`[merandello] Filter sweep ${dir} over ${dur}ms`);
    }, { dir: direction, dur: durationMs });
  }

  /** Apply a gain fade (for transition engine) */
  async evaluateGainFade(targetGain: number, durationMs: number): Promise<void> {
    if (!this.page) return;

    await this.page.evaluate(({ gain, dur }: { gain: number; dur: number }) => {
      console.log(`[merandello] Gain fade to ${gain} over ${dur}ms`);
    }, { gain: targetGain, dur: durationMs });
  }

  async close(): Promise<void> {
    log.info('Closing browser');
    if (this.page) {
      await this.page.close().catch(() => {});
      this.page = null;
    }
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
    }
  }
}
