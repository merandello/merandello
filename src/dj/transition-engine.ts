import { createLogger } from '../logger.js';
import type { Transport } from './transport.js';
import type { BrowserManager } from '../browser.js';

const log = createLogger('transition');

export type TransitionType =
  | 'hard-cut'
  | 'layer-swap'
  | 'filter-sweep'
  | 'energy-fade';

/**
 * Handles HOW pattern changes happen — timing, crossfades, filter sweeps.
 * NEVER changes mid-beat. Always waits for appropriate boundaries.
 */
export class TransitionEngine {
  private transport: Transport;
  private browser: BrowserManager;
  private isTransitioning = false;

  constructor(transport: Transport, browser: BrowserManager) {
    this.transport = transport;
    this.browser = browser;
  }

  /** Execute a transition to a new pattern */
  async execute(pattern: string, type: TransitionType | string): Promise<void> {
    if (this.isTransitioning) {
      log.warn('Transition already in progress, queuing');
      // Wait for current transition to finish
      await this.waitForTransitionEnd();
    }

    this.isTransitioning = true;
    log.info({ type, patternLength: pattern.length }, 'Starting transition');

    try {
      switch (type) {
        case 'hard-cut':
          await this.hardCut(pattern);
          break;
        case 'layer-swap':
          await this.layerSwap(pattern);
          break;
        case 'filter-sweep':
          await this.filterSweep(pattern);
          break;
        case 'energy-fade':
          await this.energyFade(pattern);
          break;
        default:
          await this.hardCut(pattern);
      }
    } finally {
      this.isTransitioning = false;
    }
  }

  /** Wait until next phrase boundary, then instantly switch */
  private async hardCut(pattern: string): Promise<void> {
    await this.waitForPhraseBoundary();
    await this.browser.stopMusic();
    await this.browser.evaluateMusic(pattern);
    log.info('Hard cut executed');
  }

  /**
   * Replace instruments one at a time over several cycles.
   * Splits the pattern into $: lines and introduces them gradually.
   */
  private async layerSwap(pattern: string): Promise<void> {
    const layers = this.splitLayers(pattern);
    if (layers.length <= 1) {
      // Single layer — just do a bar-boundary cut
      await this.waitForBarBoundary();
      await this.browser.stopMusic();
      await this.browser.evaluateMusic(pattern);
      return;
    }

    // Introduce layers one at a time on bar boundaries
    let accumulated = '';
    for (let i = 0; i < layers.length; i++) {
      await this.waitForBarBoundary();
      accumulated += (accumulated ? '\n' : '') + layers[i];
      await this.browser.stopMusic();
      await this.browser.evaluateMusic(accumulated);
      log.debug({ layer: i + 1, total: layers.length }, 'Layer added');
    }

    log.info({ layers: layers.length }, 'Layer swap complete');
  }

  /** LPF sweep down, switch pattern, sweep back up */
  private async filterSweep(pattern: string): Promise<void> {
    // First apply a low-pass filter sweep to current pattern
    await this.browser.evaluateFilterSweep('down', 2000);
    await this.sleep(2000);

    // Switch at bar boundary
    await this.waitForBarBoundary();
    await this.browser.stopMusic();
    await this.browser.evaluateMusic(pattern);

    // Sweep filter back up
    await this.browser.evaluateFilterSweep('up', 2000);
    log.info('Filter sweep transition complete');
  }

  /** Gradually adjust gains before switching */
  private async energyFade(pattern: string): Promise<void> {
    // Fade current pattern down
    await this.browser.evaluateGainFade(0.0, 3000);
    await this.sleep(3000);

    // Switch at bar boundary
    await this.waitForBarBoundary();
    await this.browser.stopMusic();
    await this.browser.evaluateMusic(pattern);

    // Fade new pattern up
    await this.browser.evaluateGainFade(1.0, 3000);
    log.info('Energy fade transition complete');
  }

  /** Split a pattern into individual $: lines */
  private splitLayers(pattern: string): string[] {
    const lines = pattern.split('\n');
    const layers: string[] = [];
    let current = '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('$:') && current) {
        layers.push(current.trim());
        current = line;
      } else {
        current += (current ? '\n' : '') + line;
      }
    }
    if (current.trim()) layers.push(current.trim());
    return layers;
  }

  private async waitForPhraseBoundary(): Promise<void> {
    const waitMs = Math.min(this.transport.getNextPhraseTimeMs(), 8000);
    if (waitMs > 100) {
      log.debug({ waitMs }, 'Waiting for phrase boundary');
      await this.sleep(waitMs);
    }
  }

  private async waitForBarBoundary(): Promise<void> {
    const waitMs = Math.min(this.transport.getNextBarTimeMs(), 4000);
    if (waitMs > 100) {
      log.debug({ waitMs }, 'Waiting for bar boundary');
      await this.sleep(waitMs);
    }
  }

  private async waitForTransitionEnd(timeoutMs = 15000): Promise<void> {
    const start = Date.now();
    while (this.isTransitioning && Date.now() - start < timeoutMs) {
      await this.sleep(200);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(r => setTimeout(r, ms));
  }
}
