import { createLogger } from '../logger.js';
import type { Transport, TransportState } from './transport.js';
import type { AudioAnalysis, AudioState } from './audio-analysis.js';
import type { PatternComposer } from './pattern-composer.js';
import type { TransitionEngine } from './transition-engine.js';
import type { VisualDirector } from './visual-director.js';
import type { Intent } from './intent.js';

const log = createLogger('set-director');

export type SetStage =
  | 'intro'
  | 'buildup'
  | 'peak'
  | 'breakdown'
  | 'drop'
  | 'cooldown'
  | 'outro';

interface StageConfig {
  targetEnergy: number;
  durationMs: number;
  bpmRange: [number, number];
  maxInstruments: number;
  description: string;
}

const STAGE_CONFIG: Record<SetStage, StageConfig> = {
  intro:     { targetEnergy: 0.15, durationMs: 5 * 60_000,  bpmRange: [110, 120], maxInstruments: 2, description: 'ambient warm-up' },
  buildup:   { targetEnergy: 0.45, durationMs: 10 * 60_000, bpmRange: [118, 126], maxInstruments: 4, description: 'rising energy, adding elements' },
  peak:      { targetEnergy: 0.85, durationMs: 15 * 60_000, bpmRange: [124, 132], maxInstruments: 6, description: 'full energy, heavy patterns' },
  breakdown: { targetEnergy: 0.30, durationMs: 5 * 60_000,  bpmRange: [120, 128], maxInstruments: 3, description: 'strip elements, tension' },
  drop:      { targetEnergy: 0.90, durationMs: 5 * 60_000,  bpmRange: [126, 134], maxInstruments: 6, description: 'bring everything back' },
  cooldown:  { targetEnergy: 0.35, durationMs: 10 * 60_000, bpmRange: [116, 124], maxInstruments: 4, description: 'gradually reduce' },
  outro:     { targetEnergy: 0.10, durationMs: 10 * 60_000, bpmRange: [108, 118], maxInstruments: 2, description: 'wind down, ambient' },
};

const STAGE_ORDER: SetStage[] = ['intro', 'buildup', 'peak', 'breakdown', 'drop', 'cooldown', 'outro'];

export interface SetDirectorState {
  currentStage: SetStage;
  stageIndex: number;
  stageStartTime: number;
  stageElapsedMs: number;
  targetEnergy: number;
  actualEnergy: number;
  energyDelta: number;
  setElapsedMs: number;
  nextStageIn: string;
}

export class SetDirector {
  private currentStage: SetStage = 'intro';
  private stageIndex = 0;
  private stageStartTime = Date.now();
  private setStartTime = Date.now();
  private loopInterval: ReturnType<typeof setInterval> | null = null;
  private intentQueue: Intent[] = [];

  private transport: Transport;
  private audio: AudioAnalysis;
  private composer: PatternComposer;
  private transitions: TransitionEngine;
  private visuals: VisualDirector;

  constructor(deps: {
    transport: Transport;
    audio: AudioAnalysis;
    composer: PatternComposer;
    transitions: TransitionEngine;
    visuals: VisualDirector;
  }) {
    this.transport = deps.transport;
    this.audio = deps.audio;
    this.composer = deps.composer;
    this.transitions = deps.transitions;
    this.visuals = deps.visuals;
  }

  getStageConfig(stage?: SetStage): StageConfig {
    return STAGE_CONFIG[stage ?? this.currentStage];
  }

  getCurrentStage(): SetStage {
    return this.currentStage;
  }

  getState(): SetDirectorState {
    const config = STAGE_CONFIG[this.currentStage];
    const stageElapsedMs = Date.now() - this.stageStartTime;
    const audioState = this.audio.getState();
    const remainingMs = Math.max(0, config.durationMs - stageElapsedMs);
    const mins = Math.floor(remainingMs / 60_000);
    const secs = Math.floor((remainingMs % 60_000) / 1000);

    return {
      currentStage: this.currentStage,
      stageIndex: this.stageIndex,
      stageStartTime: this.stageStartTime,
      stageElapsedMs,
      targetEnergy: config.targetEnergy,
      actualEnergy: audioState.energy,
      energyDelta: audioState.energy - config.targetEnergy,
      setElapsedMs: Date.now() - this.setStartTime,
      nextStageIn: `${mins}m${secs}s`,
    };
  }

  /** Push an intent from external sources */
  pushIntent(intent: Intent): void {
    this.intentQueue.push(intent);
    this.intentQueue.sort((a, b) => b.priority - a.priority);
    log.info({ intent }, 'Intent queued');
  }

  /** Start the autonomous DJ loop */
  async start(): Promise<void> {
    this.setStartTime = Date.now();
    this.stageStartTime = Date.now();
    this.currentStage = 'intro';
    this.stageIndex = 0;

    log.info({ stage: this.currentStage }, 'DJ set starting');

    // Generate initial pattern for intro stage
    await this.generateForCurrentStage();

    // Decision loop: check every 2 seconds
    this.loopInterval = setInterval(() => this.decisionLoop(), 2000);
  }

  stop(): void {
    if (this.loopInterval) {
      clearInterval(this.loopInterval);
      this.loopInterval = null;
    }
    log.info('DJ set stopped');
  }

  private async decisionLoop(): Promise<void> {
    try {
      const config = STAGE_CONFIG[this.currentStage];
      const stageElapsed = Date.now() - this.stageStartTime;
      const audioState = this.audio.getState();
      const transportState = this.transport.getState();

      // 1. Check for stage transition
      if (stageElapsed >= config.durationMs) {
        await this.advanceStage();
        return;
      }

      // 2. Process intent queue
      if (this.intentQueue.length > 0) {
        await this.processIntents();
        return;
      }

      // 3. Energy correction
      const energyDelta = audioState.energy - config.targetEnergy;
      if (Math.abs(energyDelta) > 0.2 && transportState.isOnPhrase) {
        await this.adjustEnergy(energyDelta);
      }

      // 4. Periodic variation (every ~30 seconds on phrase boundaries)
      if (stageElapsed > 0 && stageElapsed % 30_000 < 2500 && transportState.isOnPhrase) {
        await this.introduceVariation();
      }
    } catch (err) {
      log.error({ err }, 'Decision loop error');
    }
  }

  private async advanceStage(): Promise<void> {
    const nextIndex = this.stageIndex + 1;
    if (nextIndex >= STAGE_ORDER.length) {
      // Loop back to buildup for continuous sets
      this.stageIndex = 1;
      this.currentStage = STAGE_ORDER[1];
    } else {
      this.stageIndex = nextIndex;
      this.currentStage = STAGE_ORDER[nextIndex];
    }

    this.stageStartTime = Date.now();
    const config = STAGE_CONFIG[this.currentStage];
    log.info({ stage: this.currentStage, targetEnergy: config.targetEnergy }, 'Stage transition');

    await this.generateForCurrentStage();
    await this.visuals.transitionToStage(this.currentStage);
  }

  private async generateForCurrentStage(): Promise<void> {
    const config = STAGE_CONFIG[this.currentStage];
    const pattern = await this.composer.generateForStage(this.currentStage, config.targetEnergy);

    if (pattern) {
      const transitionType = this.selectTransitionType();
      await this.transitions.execute(pattern, transitionType);
    }
  }

  private async processIntents(): Promise<void> {
    const intent = this.intentQueue.shift();
    if (!intent) return;

    log.info({ intent }, 'Processing intent');

    switch (intent.type) {
      case 'mood':
        await this.composer.adjustMood(intent.value);
        break;
      case 'energy':
        if (intent.value === 'higher' || intent.value === 'up') {
          await this.composer.adjustEnergy(0.15);
        } else if (intent.value === 'lower' || intent.value === 'down') {
          await this.composer.adjustEnergy(-0.15);
        }
        break;
      case 'genre':
        await this.composer.setGenre(intent.value);
        break;
      case 'transition':
        if (intent.value === 'drop') {
          this.currentStage = 'drop';
          this.stageStartTime = Date.now();
          await this.generateForCurrentStage();
        } else if (intent.value === 'breakdown') {
          this.currentStage = 'breakdown';
          this.stageStartTime = Date.now();
          await this.generateForCurrentStage();
        }
        break;
      case 'specific':
        // Direct pattern code
        await this.transitions.execute(intent.value, 'layer-swap');
        break;
    }
  }

  private async adjustEnergy(delta: number): Promise<void> {
    if (delta > 0) {
      // Too loud — remove an element or lower gains
      await this.composer.adjustEnergy(-0.1);
    } else {
      // Too quiet — add an element or raise gains
      await this.composer.adjustEnergy(0.1);
    }
    log.debug({ delta }, 'Energy adjustment');
  }

  private async introduceVariation(): Promise<void> {
    await this.composer.introduceVariation();
    log.debug('Introduced variation');
  }

  private selectTransitionType(): string {
    const prevStage = this.stageIndex > 0 ? STAGE_ORDER[this.stageIndex - 1] : null;

    // Drop after breakdown = hard cut
    if (this.currentStage === 'drop' && prevStage === 'breakdown') return 'hard-cut';
    // Breakdown = filter sweep
    if (this.currentStage === 'breakdown') return 'filter-sweep';
    // Intro/outro = energy fade
    if (this.currentStage === 'intro' || this.currentStage === 'outro') return 'energy-fade';
    // Default = layer swap
    return 'layer-swap';
  }
}
