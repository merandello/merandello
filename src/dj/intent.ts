import { createLogger } from '../logger.js';

const log = createLogger('intent');

export interface Intent {
  source: 'api' | 'chat' | 'auto';
  type: 'mood' | 'energy' | 'genre' | 'transition' | 'specific';
  value: string;
  priority: number;
}

/**
 * Receives and normalizes intent from external sources.
 * Translates natural language/shorthand into structured intents.
 */
export class IntentProcessor {
  /** Parse a raw intent from the API into a structured Intent */
  parse(raw: Record<string, unknown>, source: Intent['source'] = 'api'): Intent | null {
    // Direct structured intent
    if (raw.type && raw.value) {
      return {
        source,
        type: raw.type as Intent['type'],
        value: String(raw.value),
        priority: typeof raw.priority === 'number' ? raw.priority : 5,
      };
    }

    // Shorthand: { mood: "darker" }
    if (raw.mood) {
      return { source, type: 'mood', value: String(raw.mood), priority: 5 };
    }

    // Shorthand: { energy: "higher" }
    if (raw.energy) {
      return { source, type: 'energy', value: String(raw.energy), priority: 5 };
    }

    // Shorthand: { genre: "acid" }
    if (raw.genre) {
      return { source, type: 'genre', value: String(raw.genre), priority: 5 };
    }

    // Shorthand: { transition: "drop" }
    if (raw.transition) {
      return { source, type: 'transition', value: String(raw.transition), priority: 8 };
    }

    // Shorthand: { code: "..." } — direct pattern
    if (raw.code) {
      return { source, type: 'specific', value: String(raw.code), priority: 7 };
    }

    // Natural language intent parsing
    if (raw.text || raw.message) {
      return this.parseNaturalLanguage(String(raw.text || raw.message), source);
    }

    log.warn({ raw }, 'Could not parse intent');
    return null;
  }

  private parseNaturalLanguage(text: string, source: Intent['source']): Intent | null {
    const lower = text.toLowerCase();

    // Energy keywords
    if (lower.includes('drop') || lower.includes('go hard')) {
      return { source, type: 'transition', value: 'drop', priority: 8 };
    }
    if (lower.includes('breakdown') || lower.includes('break')) {
      return { source, type: 'transition', value: 'breakdown', priority: 8 };
    }
    if (lower.includes('more energy') || lower.includes('harder') || lower.includes('louder')) {
      return { source, type: 'energy', value: 'higher', priority: 5 };
    }
    if (lower.includes('less energy') || lower.includes('softer') || lower.includes('quieter') || lower.includes('chill')) {
      return { source, type: 'energy', value: 'lower', priority: 5 };
    }

    // Mood keywords
    if (lower.includes('dark')) {
      return { source, type: 'mood', value: 'darker', priority: 5 };
    }
    if (lower.includes('bright') || lower.includes('happy')) {
      return { source, type: 'mood', value: 'brighter', priority: 5 };
    }
    if (lower.includes('space') || lower.includes('ambient') || lower.includes('floaty')) {
      return { source, type: 'mood', value: 'spacey', priority: 5 };
    }

    // Genre keywords
    const genres = ['techno', 'house', 'acid', 'dnb', 'drum and bass', 'ambient', 'dub', 'lofi'];
    for (const genre of genres) {
      if (lower.includes(genre)) {
        return { source, type: 'genre', value: genre, priority: 5 };
      }
    }

    log.debug({ text }, 'No intent detected from natural language');
    return null;
  }
}
