import type { Page } from 'playwright';
import { createLogger } from '../logger.js';

const log = createLogger('audio-analysis');

export interface AudioState {
  energy: number;
  bassEnergy: number;
  midEnergy: number;
  highEnergy: number;
  isSilent: boolean;
  energyTrend: 'rising' | 'falling' | 'stable';
}

const DEFAULT_STATE: AudioState = {
  energy: 0,
  bassEnergy: 0,
  midEnergy: 0,
  highEnergy: 0,
  isSilent: true,
  energyTrend: 'stable',
};

/**
 * Reads FFT bridge data from the browser and derives higher-level audio metrics.
 */
export class AudioAnalysis {
  private state: AudioState = { ...DEFAULT_STATE };
  private page: Page | null = null;
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private energyHistory: number[] = [];
  private readonly historySize = 20; // ~1 second at 50ms polling

  async init(page: Page): Promise<void> {
    this.page = page;

    // Inject audio analysis bridge into the browser (as string to avoid tsx __name transforms)
    await page.evaluate(`(function(){
      window.__audioState = {
        energy: 0,
        bassEnergy: 0,
        midEnergy: 0,
        highEnergy: 0,
        isSilent: true,
      };
      var updateAudioState = function() {
        requestAnimationFrame(updateAudioState);
        var a = window.a;
        if (!a || !a.fft) return;
        var fft = a.fft;
        var bass = fft[0] || 0;
        var mid = (fft[1] || 0) + (fft[2] || 0);
        var high = fft[3] || 0;
        var state = window.__audioState;
        state.bassEnergy = bass;
        state.midEnergy = mid / 2;
        state.highEnergy = high;
        state.energy = bass * 0.4 + (mid / 2) * 0.35 + high * 0.25;
        state.isSilent = state.energy < 0.01;
      };
      updateAudioState();
    })()`);

    log.info('Audio analysis bridge injected');
  }

  startPolling(intervalMs = 50): void {
    if (this.pollInterval) return;

    this.pollInterval = setInterval(async () => {
      if (!this.page) return;
      try {
        const raw = await this.page.evaluate(`window.__audioState`) as AudioState | null;
        if (!raw) return;

        this.state.energy = raw.energy;
        this.state.bassEnergy = raw.bassEnergy;
        this.state.midEnergy = raw.midEnergy;
        this.state.highEnergy = raw.highEnergy;
        this.state.isSilent = raw.isSilent;

        // Compute trend from history
        this.energyHistory.push(raw.energy);
        if (this.energyHistory.length > this.historySize) {
          this.energyHistory.shift();
        }
        this.state.energyTrend = this.computeTrend();
      } catch {
        // Page may be navigating
      }
    }, intervalMs);
  }

  stopPolling(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  getState(): AudioState {
    return { ...this.state };
  }

  /** Average energy over the history window */
  getAverageEnergy(): number {
    if (this.energyHistory.length === 0) return 0;
    return this.energyHistory.reduce((a, b) => a + b, 0) / this.energyHistory.length;
  }

  private computeTrend(): 'rising' | 'falling' | 'stable' {
    const h = this.energyHistory;
    if (h.length < 6) return 'stable';

    const recent = h.slice(-5).reduce((a, b) => a + b, 0) / 5;
    const older = h.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const diff = recent - older;

    if (diff > 0.05) return 'rising';
    if (diff < -0.05) return 'falling';
    return 'stable';
  }
}
