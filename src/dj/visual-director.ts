import { createLogger } from '../logger.js';
import type { BrowserManager } from '../browser.js';
import type { SetStage } from './set-director.js';
import { seedPatterns } from '../patterns/seeds.js';

const log = createLogger('visual-director');

interface VisualTheme {
  code: string;
  description: string;
}

/**
 * Syncs Hydra visuals to the current musical state.
 * Maps set stages to visual themes and triggers visual transitions
 * in sync with music transitions.
 */
export class VisualDirector {
  private browser: BrowserManager;
  private currentStage: SetStage = 'intro';

  constructor(browser: BrowserManager) {
    this.browser = browser;
  }

  /** Transition visuals to match a new set stage */
  async transitionToStage(stage: SetStage): Promise<void> {
    this.currentStage = stage;
    const theme = this.getThemeForStage(stage);
    log.info({ stage, description: theme.description }, 'Visual transition');

    await this.browser.evaluateVisuals(theme.code);
  }

  /** Get appropriate visual theme for a stage */
  private getThemeForStage(stage: SetStage): VisualTheme {
    const themes: Record<SetStage, VisualTheme[]> = {
      intro: [
        {
          code: `osc(3,0.01,0.5).color(0.5,0.2,0.8).rotate(()=>time*0.02).pixelate(()=>50+Math.sin(time)*30,()=>50+Math.cos(time)*30).out()`,
          description: 'slow pixelated ambient',
        },
        {
          code: `osc(4,0.1,2).color(0.1,0.15,0.8).rotate(()=>time*0.04).modulate(osc(10,0,0),()=>Math.sin(time*0.3)*0.15).kaleid(()=>3+Math.floor(Math.sin(time*0.2)*2)).out()`,
          description: 'slow cosmic kaleidoscope',
        },
      ],
      buildup: [
        {
          code: `osc(6,0.08,1.5).color(0.1,0.4,1).rotate(()=>time*0.05).modulate(osc(20,0.01,0),0.1).kaleid(3).out()`,
          description: 'blue pulsing kaleidoscope',
        },
        {
          code: `osc(8,0.05,1.5).rotate(()=>time*0.08).color(0.3,0.7,1).modulate(osc(4,-0.02,0),()=>Math.sin(time)*0.1).kaleid(6).out()`,
          description: 'progressive spiral',
        },
      ],
      peak: [
        {
          code: `osc(8,0.05,1.5).color(0.2,0.4,0.9).rotate(()=>time*0.05+a.fft[0]*0.3).modulate(osc(3,0.02,0),()=>a.fft[1]*0.15).scale(()=>1+a.fft[0]*0.3).kaleid(6).saturate(()=>1.5+a.fft[2]*0.5).out()`,
          description: 'intense audio-reactive kaleidoscope',
        },
        {
          code: `voronoi(10,()=>Math.sin(time)*2,5).color(1,0.3,0.1).rotate(()=>time*0.2).kaleid(()=>2+Math.floor(Math.sin(time*0.5)*3)).out()`,
          description: 'aggressive voronoi',
        },
      ],
      breakdown: [
        {
          code: `osc(3,0.01,0.5).color(0.5,0.2,0.8).rotate(()=>time*0.02).modulate(osc(8,0,0),()=>a.fft[0]*0.1).out()`,
          description: 'stripped-back modulation',
        },
      ],
      drop: [
        {
          code: `osc(30,0.01,1).thresh(()=>0.3+a.fft[0]*0.4).color(0,1,0.5).rotate(()=>time*0.15+a.fft[1]*0.5).scrollY(()=>time*0.1).out()`,
          description: 'hard threshold strobe',
        },
        {
          code: `osc(8,0.05,1.5).color(0.2,0.4,0.9).rotate(()=>time*0.1+a.fft[0]*0.5).scale(()=>1+a.fft[0]*0.5).kaleid(()=>4+Math.floor(a.fft[0]*4)).saturate(()=>2+a.fft[2]).out()`,
          description: 'explosive kaleidoscope',
        },
      ],
      cooldown: [
        {
          code: `gradient(()=>Math.sin(time*0.3)*0.5).color(0.8,0.5,0.9).rotate(()=>time*0.03).saturate(()=>1.5+Math.sin(time)*0.5).out()`,
          description: 'gentle gradient rotation',
        },
      ],
      outro: [
        {
          code: `osc(3,0.01,0.5).color(0.3,0.1,0.5).rotate(()=>time*0.01).pixelate(()=>80+Math.sin(time*0.5)*40,()=>80+Math.cos(time*0.5)*40).out()`,
          description: 'fading pixelated ambient',
        },
      ],
    };

    const stageThemes = themes[stage];
    return stageThemes[Math.floor(Math.random() * stageThemes.length)];
  }

  /** Get visual code matching a seed pattern by name */
  getVisualForSeed(seedName: string): string | null {
    const seed = seedPatterns.find(s => s.name === seedName);
    return seed?.visualCode ?? null;
  }
}
