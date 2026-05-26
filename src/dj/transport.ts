import type { Page } from 'playwright';
import { createLogger } from '../logger.js';

const log = createLogger('transport');

export interface TransportState {
  bpm: number;
  currentCycle: number;
  cyclePosition: number;
  phase: number;
  phraseLength: number;
  isOnBeat: boolean;
  isOnBar: boolean;
  isOnPhrase: boolean;
}

const DEFAULT_STATE: TransportState = {
  bpm: 120,
  currentCycle: 0,
  cyclePosition: 0,
  phase: 0,
  phraseLength: 4,
  isOnBeat: false,
  isOnBar: false,
  isOnPhrase: false,
};

/**
 * Reads timing from Strudel's scheduler via the browser page.
 * Exposes window.__transport in the browser, polled by the server.
 */
export class Transport {
  private state: TransportState = { ...DEFAULT_STATE };
  private page: Page | null = null;
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private phraseLength = 4; // cycles per phrase

  async init(page: Page): Promise<void> {
    this.page = page;

    // Inject transport bridge into the browser (as string to avoid tsx __name transforms)
    await page.evaluate(`(function(){
      var transport = {
        bpm: 120,
        currentCycle: 0,
        cyclePosition: 0,
        phase: 0,
        phraseLength: ${this.phraseLength},
        isOnBeat: false,
        isOnBar: false,
        isOnPhrase: false,
        _lastCycle: -1,
      };
      var updateTransport = function() {
        requestAnimationFrame(updateTransport);
        try {
          var ctx = window.__strudelAudioContext;
          if (!ctx) return;
          var currentTime = ctx.currentTime;
          var bpm = transport.bpm;
          var secPerCycle = (60 / bpm) * 4;
          var rawCycle = currentTime / secPerCycle;
          transport.currentCycle = Math.floor(rawCycle);
          transport.cyclePosition = rawCycle - transport.currentCycle;
          transport.phase = transport.currentCycle % transport.phraseLength;
          var beatPos = transport.cyclePosition * 4;
          transport.isOnBeat = beatPos % 1 < 0.05;
          transport.isOnBar = transport.cyclePosition < 0.02;
          transport.isOnPhrase = transport.isOnBar && transport.phase === 0;
          transport._lastCycle = transport.currentCycle;
        } catch(e) {}
      };
      updateTransport();
      window.__transport = transport;
    })()`);

    log.info('Transport bridge injected');
  }

  /** Start polling transport state from browser */
  startPolling(intervalMs = 50): void {
    if (this.pollInterval) return;

    this.pollInterval = setInterval(async () => {
      if (!this.page) return;
      try {
        this.state = await this.page.evaluate(`(function(){
          var t = window.__transport;
          if (!t) return null;
          return {
            bpm: t.bpm,
            currentCycle: t.currentCycle,
            cyclePosition: t.cyclePosition,
            phase: t.phase,
            phraseLength: t.phraseLength,
            isOnBeat: t.isOnBeat,
            isOnBar: t.isOnBar,
            isOnPhrase: t.isOnPhrase,
          };
        })()`) ?? this.state;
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

  getState(): TransportState {
    return { ...this.state };
  }

  /** Set BPM in the transport (also update browser-side) */
  async setBpm(bpm: number): Promise<void> {
    this.state.bpm = bpm;
    if (this.page) {
      await this.page.evaluate(`(function(){ if (window.__transport) window.__transport.bpm = ${bpm}; })()`);
    }
  }

  /** Set phrase length (number of cycles per phrase) */
  async setPhraseLength(len: number): Promise<void> {
    this.phraseLength = len;
    this.state.phraseLength = len;
    if (this.page) {
      await this.page.evaluate(`(function(){ if (window.__transport) window.__transport.phraseLength = ${len}; })()`);
    }
  }

  /** Returns ms until next phrase boundary */
  getNextPhraseTimeMs(): number {
    const { bpm, phase, cyclePosition, phraseLength } = this.state;
    const secPerCycle = (60 / bpm) * 4;
    const cyclesRemaining = (phraseLength - phase) - cyclePosition;
    return cyclesRemaining * secPerCycle * 1000;
  }

  /** Returns ms until next bar/cycle boundary */
  getNextBarTimeMs(): number {
    const { bpm, cyclePosition } = this.state;
    const secPerCycle = (60 / bpm) * 4;
    const remaining = 1 - cyclePosition;
    return remaining * secPerCycle * 1000;
  }
}
