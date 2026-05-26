import { createLogger } from '../logger.js';
import type { SetStage } from './set-director.js';
import { seedPatterns } from '../patterns/seeds.js';

const log = createLogger('composer');

interface InstrumentLayer {
  name: string;
  code: string;
}

/**
 * Generates Strudel code based on the Set Director's requests.
 * Works in terms of layers/instruments, not monolithic patterns.
 */
export class PatternComposer {
  private currentLayers: InstrumentLayer[] = [];
  private currentGenre = 'techno';
  private currentEnergy = 0.5;
  private currentMood = 'neutral';

  /**
   * Generate a pattern appropriate for the given stage and energy level.
   * Returns Strudel code in $: format with ._scope() per instrument.
   */
  async generateForStage(stage: SetStage, targetEnergy: number): Promise<string> {
    this.currentEnergy = targetEnergy;

    // Select seed based on stage + energy mapping
    const seed = this.selectSeedForStage(stage);
    const layers = this.seedToLayers(seed.musicCode);

    // Adjust number of layers based on stage
    const maxLayers = this.getMaxLayersForStage(stage);
    const activeLayers = layers.slice(0, maxLayers);

    // Apply energy-based modifications
    const modified = activeLayers.map(l => this.applyEnergyModifiers(l, targetEnergy));
    this.currentLayers = modified;

    const code = this.layersToCode(modified);
    log.info({ stage, energy: targetEnergy, layers: modified.length }, 'Pattern generated');
    return code;
  }

  /** Adjust mood by modifying current layers */
  async adjustMood(mood: string): Promise<string | null> {
    this.currentMood = mood;
    log.info({ mood }, 'Mood adjustment');

    // Apply mood-based modifications to current layers
    const modified = this.currentLayers.map(l => this.applyMoodModifiers(l, mood));
    this.currentLayers = modified;
    return this.layersToCode(modified);
  }

  /** Adjust energy up or down */
  async adjustEnergy(delta: number): Promise<string | null> {
    this.currentEnergy = Math.max(0, Math.min(1, this.currentEnergy + delta));
    log.info({ energy: this.currentEnergy, delta }, 'Energy adjustment');

    if (delta > 0 && this.currentLayers.length < 6) {
      // Add a layer
      const newLayer = this.generateFillLayer();
      if (newLayer) this.currentLayers.push(newLayer);
    } else if (delta < 0 && this.currentLayers.length > 1) {
      // Remove last layer
      this.currentLayers.pop();
    }

    const modified = this.currentLayers.map(l => this.applyEnergyModifiers(l, this.currentEnergy));
    this.currentLayers = modified;
    return this.layersToCode(modified);
  }

  /** Set genre preference */
  async setGenre(genre: string): Promise<void> {
    this.currentGenre = genre;
    log.info({ genre }, 'Genre set');
  }

  /** Introduce subtle variation without changing the overall feel */
  async introduceVariation(): Promise<string | null> {
    if (this.currentLayers.length === 0) return null;

    // Pick a random layer and modify it slightly
    const idx = Math.floor(Math.random() * this.currentLayers.length);
    const layer = this.currentLayers[idx];

    const variations = [
      // Modify filter
      (code: string) => {
        if (code.includes('.lpf(')) {
          return code.replace(/\.lpf\(\d+\)/, `.lpf(${300 + Math.floor(Math.random() * 2700)})`);
        }
        return code + `.lpf(${800 + Math.floor(Math.random() * 2200)})`;
      },
      // Modify gain slightly
      (code: string) => {
        return code.replace(/\.gain\([\d.]+\)/, `.gain(${(0.2 + Math.random() * 0.6).toFixed(2)})`);
      },
      // Add/modify delay
      (code: string) => {
        if (code.includes('.delay(')) return code;
        return code + `.delay(${(0.1 + Math.random() * 0.4).toFixed(2)})`;
      },
    ];

    const variation = variations[Math.floor(Math.random() * variations.length)];
    this.currentLayers[idx] = {
      ...layer,
      code: variation(layer.code),
    };

    return this.layersToCode(this.currentLayers);
  }

  /** Get current layers */
  getLayers(): InstrumentLayer[] {
    return [...this.currentLayers];
  }

  // --- Private helpers ---

  private selectSeedForStage(stage: SetStage): typeof seedPatterns[0] {
    const stageSeeds: Record<SetStage, string[]> = {
      intro: ['ambient-drift', 'cosmic-dub'],
      buildup: ['deep-house', 'progressive-arps', 'lofi-chords'],
      peak: ['peak-techno', 'acid-303', 'dnb-roller'],
      breakdown: ['ambient-drift', 'lofi-chords'],
      drop: ['peak-techno', 'acid-303', 'dnb-roller'],
      cooldown: ['deep-house', 'cosmic-dub', 'lofi-chords'],
      outro: ['ambient-drift', 'cosmic-dub'],
    };

    const candidates = stageSeeds[stage];
    const name = candidates[Math.floor(Math.random() * candidates.length)];
    return seedPatterns.find(s => s.name === name) ?? seedPatterns[0];
  }

  /** Parse seed pattern into individual layers. Handles both $: format and stack() format. */
  private seedToLayers(musicCode: string): InstrumentLayer[] {
    // Try $: format first (each line starting with "$:" is a separate instrument)
    if (musicCode.includes('$:')) {
      return this.parseDollarLayers(musicCode);
    }

    // Fallback: parse stack() format
    const stackMatch = musicCode.match(/^stack\(\s*([\s\S]*)\s*\)$/);
    if (!stackMatch) {
      return [{ name: 'main', code: musicCode.trim() }];
    }

    const inner = stackMatch[1];
    const layers: InstrumentLayer[] = [];
    let depth = 0;
    let current = '';
    let layerIdx = 0;

    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        const trimmed = current.trim();
        if (trimmed) {
          layers.push({
            name: this.guessInstrumentName(trimmed, layerIdx),
            code: trimmed,
          });
          layerIdx++;
        }
        current = '';
        continue;
      }
      current += ch;
    }
    const trimmed = current.trim();
    if (trimmed) {
      layers.push({
        name: this.guessInstrumentName(trimmed, layerIdx),
        code: trimmed,
      });
    }

    return layers;
  }

  /** Parse $: format — each "$:" starts a new layer, may span multiple lines */
  private parseDollarLayers(musicCode: string): InstrumentLayer[] {
    const lines = musicCode.split('\n');
    const layers: InstrumentLayer[] = [];
    let current = '';
    let layerIdx = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('$:')) {
        // Save previous layer
        if (current) {
          const code = this.stripDollarPrefix(current);
          layers.push({
            name: this.guessInstrumentName(code, layerIdx),
            code,
          });
          layerIdx++;
        }
        current = trimmed;
      } else if (current && trimmed) {
        // Continuation line (indented part of a multi-line $: block)
        current += '\n' + line;
      }
    }

    // Save last layer
    if (current) {
      const code = this.stripDollarPrefix(current);
      layers.push({
        name: this.guessInstrumentName(code, layerIdx),
        code,
      });
    }

    return layers;
  }

  /** Remove "$: " prefix and trailing "._scope()" from a layer string */
  private stripDollarPrefix(code: string): string {
    return code
      .replace(/^\$:\s*/, '')
      .replace(/\._scope\(\)\s*$/, '')
      .trim();
  }

  private guessInstrumentName(code: string, idx: number): string {
    if (code.includes('"bd')) return 'kick';
    if (code.includes('"hh')) return 'hats';
    if (code.includes('"cp') || code.includes('"sd')) return 'snare';
    if (code.includes('.s("sawtooth")') || code.includes('.s("square")')) return 'bass';
    if (code.includes('.s("sine")')) return 'pad';
    if (code.includes('.s("triangle")')) return 'lead';
    return `layer${idx}`;
  }

  private getMaxLayersForStage(stage: SetStage): number {
    const maxMap: Record<SetStage, number> = {
      intro: 2,
      buildup: 4,
      peak: 6,
      breakdown: 3,
      drop: 6,
      cooldown: 4,
      outro: 2,
    };
    return maxMap[stage];
  }

  private applyEnergyModifiers(layer: InstrumentLayer, energy: number): InstrumentLayer {
    let code = layer.code;

    // Scale gain based on energy
    const gainMatch = code.match(/\.gain\(([\d.]+)\)/);
    if (gainMatch) {
      const baseGain = parseFloat(gainMatch[1]);
      const scaled = baseGain * (0.3 + energy * 0.7);
      code = code.replace(/\.gain\([\d.]+\)/, `.gain(${scaled.toFixed(2)})`);
    }

    return { ...layer, code };
  }

  private applyMoodModifiers(layer: InstrumentLayer, mood: string): InstrumentLayer {
    let code = layer.code;

    switch (mood) {
      case 'darker':
        // Lower filter cutoffs
        code = code.replace(/\.lpf\((\d+)\)/, (_, freq) => `.lpf(${Math.max(200, parseInt(freq) * 0.6)})`);
        break;
      case 'brighter':
        // Raise filter cutoffs
        code = code.replace(/\.lpf\((\d+)\)/, (_, freq) => `.lpf(${Math.min(8000, parseInt(freq) * 1.5)})`);
        break;
      case 'spacey':
        if (!code.includes('.room(')) code += '.room(0.6)';
        if (!code.includes('.delay(')) code += '.delay(0.4)';
        break;
      case 'tight':
        code = code.replace(/\.room\([\d.]+\)/, '.room(0.1)');
        code = code.replace(/\.delay\([\d.]+\)/, '');
        break;
    }

    return { ...layer, code };
  }

  private generateFillLayer(): InstrumentLayer | null {
    const fills: InstrumentLayer[] = [
      { name: 'hats-fill', code: 's("hh*4").gain(0.25)' },
      { name: 'perc-fill', code: 's("~ cp ~ ~").gain(0.4)' },
      { name: 'pad-fill', code: 'note("<c4 eb4 g4>").s("sine").slow(4).room(0.5).gain(0.2)' },
      { name: 'arp-fill', code: 'note("c4 eb4 g4 c5").s("triangle").lpf(1500).gain(0.25)' },
    ];

    // Don't add a layer that already exists by name
    const existingNames = new Set(this.currentLayers.map(l => l.name));
    const available = fills.filter(f => !existingNames.has(f.name));
    if (available.length === 0) return null;

    return available[Math.floor(Math.random() * available.length)];
  }

  /** Convert layers to $: format with ._scope() per instrument */
  layersToCode(layers: InstrumentLayer[]): string {
    return layers
      .map(l => `$: ${l.code}._scope()`)
      .join('\n');
  }
}
