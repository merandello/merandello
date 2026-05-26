# Merandello: Autonomous DJ Architecture

## Vista general

```
┌─────────────────────────────────────────────┐
│              POST /intent                    │  ← "darker", "drop it", "more bass"
│              IntentProcessor                 │  ← parsea texto/JSON → Intent struct
├─────────────────────────────────────────────┤
│            SetDirector                       │  ← cerebro del DJ
│  intro → buildup → peak → breakdown →       │
│  drop → cooldown → outro (loop)             │
│  decision loop cada 2s                       │
├─────────────────────────────────────────────┤
│          PatternComposer                     │  ← genera código Strudel
│  selecciona seeds por stage, parsea en       │
│  layers, modifica gain/lpf/delay por energy  │
├─────────────────────────────────────────────┤
│        TransitionEngine                      │  ← timing de cambios
│  hard-cut / layer-swap / filter-sweep /      │
│  energy-fade — siempre en boundary de beat   │
├──────────────┬──────────────────────────────┤
│  Transport   │    AudioAnalysis              │
│  BPM, cycle, │    energy, bass/mid/high,     │
│  phase,      │    trend (rising/falling),    │
│  boundaries  │    isSilent                   │
├──────────────┴──────────────────────────────┤
│           BrowserManager (Playwright)        │
│  evaluateMusic() / evaluateVisuals()         │
│  page.click('body') para AudioContext        │
├──────────────┬──────────────────────────────┤
│  Browser: strudel.html                       │
│  ┌────────────────────────────────────────┐  │
│  │ Hydra canvas (z:100, fondo)            │  │
│  │ ┌──────────────────────────────────┐   │  │
│  │ │ Strudel REPL CodeMirror (z:500)  │   │  │
│  │ │ background: rgba(0,0,0,0.42)     │   │  │
│  │ │ $: s("bd*4")._scope()  ←oscilósc │   │  │
│  │ │ $: note("c2")._scope() ←oscilósc │   │  │
│  │ └──────────────────────────────────┘   │  │
│  │ Overlay (z:999): brand + messages      │  │
│  │ Audio bridge → masterAnalyser → FFT    │  │
│  │   → window.a.fft[0..3] → Hydra        │  │
│  │   → window.__audioState → server       │  │
│  │   → window.__transport → server        │  │
│  └────────────────────────────────────────┘  │
└──────────────────────────────────────────────┘
```

## Archivos y responsabilidades

### `public/strudel.html`

La página que Playwright abre. Tiene 3 capas visuales:

1. **Hydra canvas** (z-index 100): Visuales generativas de fondo. Recibe FFT del audio via `a.fft[]`.
2. **Strudel REPL** (z-index 500): El `<strudel-editor>` web component de `@strudel/repl`. Carga como script tag que trae TODO: CodeMirror, transpiler, webaudio, draw, mini-notation (`$:`), samples (Dirt-Samples, piano, drum machines via prebake). Cada `._scope()` dibuja un osciloscopio inline por instrumento. El fondo es semi-transparente para que Hydra se vea detrás.
3. **Overlay** (z-index 999): Nombre del patrón, "MERANDELLO", mensajes con timestamp, status.

**Layout trick**: `<strudel-editor>` es solo un shell — en `connectedCallback()` crea un div hermano donde vive el CodeMirror real. CSS: el shell se oculta con `clip`, el hermano se posiciona absolute 100% via `strudel-editor + div`.

**Audio bridge**: Se instala en un `<script>` regular ANTES de que strudel cargue. Monkey-patchea `AudioNode.prototype.connect` para interceptar todo nodo que conecte al `AudioDestinationNode` y meterlo también por un `AnalyserNode`. Ese analyser alimenta el FFT para Hydra y para `__audioState`.

**Expone al server**: `window.__strudel` (evaluate/stop/status), `window.__visuals` (evaluate/stop/status), `window.__transport`, `window.__audioState`, `window.__updateDisplay`.

### `src/browser.ts`

Playwright wrapper. Lanza Chrome, navega a strudel.html, hace `click('body')` para activar AudioContext (strudel llama `initAudioOnFirstClick()` que defiere la creación al primer gesto). Tiene `evaluateMusic(code)` y `evaluateVisuals(code)` que llaman a los `window.__*` del browser.

### `src/dj/transport.ts`

Inyecta `window.__transport` en el browser (como string para evitar el `__name` de tsx). Lee `__strudelAudioContext.currentTime` y calcula cycle, phase, beat boundaries. El server pollea cada 50ms. `getNextPhraseTimeMs()` y `getNextBarTimeMs()` le dicen al TransitionEngine cuándo es seguro hacer un cambio.

### `src/dj/audio-analysis.ts`

Inyecta `window.__audioState` en el browser. Lee `a.fft[]` y deriva: energy total (ponderado bass 40% + mid 35% + high 25%), bass/mid/high por separado, `isSilent`, y un trend (rising/falling/stable comparando los últimos 5 samples vs los anteriores 5).

### `src/dj/set-director.ts`

El cerebro. Tiene 7 stages con config:

| Stage | Target Energy | Duración | Max Instruments |
|-------|:---:|:---:|:---:|
| intro | 0.15 | 5 min | 2 |
| buildup | 0.45 | 10 min | 4 |
| peak | 0.85 | 15 min | 6 |
| breakdown | 0.30 | 5 min | 3 |
| drop | 0.90 | 5 min | 6 |
| cooldown | 0.35 | 10 min | 4 |
| outro | 0.10 | 10 min | 2 |

Decision loop cada 2 segundos:
1. ¿Se acabó el tiempo del stage? → avanza al siguiente
2. ¿Hay intents en la cola? → procesa (mood/energy/genre/transition)
3. ¿La energía real difiere >0.2 del target? → ajusta (agrega/quita layers, modifica gains)
4. ¿Pasaron ~30s en un phrase boundary? → introduce variación sutil

Cuando termina `outro`, vuelve a `buildup` (loop infinito).

### `src/dj/pattern-composer.ts`

Genera código Strudel. Selecciona un seed apropiado para el stage (ej: intro → ambient-drift o cosmic-dub, peak → peak-techno o acid-303). Parsea el seed en layers individuales (split por `$:`, strip prefix y `._scope()`). Recorta al máximo de layers del stage. Aplica modificadores de energía (escala gain). Puede modificar mood (darker → baja lpf, spacey → agrega room/delay). `introduceVariation()` modifica un layer random (filter, gain, o delay). Output final: `$: code._scope()` por línea.

### `src/dj/transition-engine.ts`

Controla CÓMO se hacen los cambios, nunca mid-beat:

- **hard-cut**: Espera phrase boundary, para todo, evalúa nuevo patrón. Para drops después de breakdown.
- **layer-swap**: Introduce layers uno por uno en bar boundaries. El más natural.
- **filter-sweep**: Baja LPF, cambia patrón, sube LPF. Para breakdowns.
- **energy-fade**: Fade gain a 0, cambia, fade gain a 1. Para intro/outro.

### `src/dj/intent.ts`

Parsea requests externos. Acepta JSON estructurado (`{ mood: "darker" }`, `{ energy: "higher" }`, `{ transition: "drop" }`) y texto natural ("go hard", "more bass", "chill"). Genera un `Intent` con type, value, y priority.

### `src/dj/visual-director.ts`

Mapea stages a temas visuales Hydra. Cada stage tiene 1-2 opciones de visual code (intro = slow pixelated, peak = intense audio-reactive, drop = hard threshold strobe, etc).

### `src/orchestrator.ts`

Orquesta todo:
1. Inicia Fastify (puerto 3000), sirve `public/`
2. Lanza Playwright, navega a strudel.html, espera engines ready
3. Inicializa transport + audio analysis (inyecta bridges, empieza polling)
4. Arranca el SetDirector (`director.start()`) — empieza en "intro"
5. Expone endpoints: `/health`, `/dj`, `/music`, `/visuals`, `/intent`, `/message`
6. Graceful shutdown cierra todo

### `src/patterns/seeds.ts`

8 patrones pre-armados en formato `$:` con `._scope()`:
- **peak-techno**: 4-on-the-floor, saw bass, triangle pads
- **deep-house**: Slower groove, triangle bass, room reverb
- **ambient-drift**: Sine pads, long delays, sparse
- **acid-303**: Classic acid saw bass, high resonance
- **dnb-roller**: Fast drums, square bass
- **lofi-chords**: Triangle chords, sine bass
- **progressive-arps**: Arpeggios with delay, saw pad
- **cosmic-dub**: Dub delays, sine/square pads, space reverb

## Flow de un cambio de patrón

```
SetDirector.decisionLoop()
  → "stage time exceeded, advance to buildup"
  → composer.generateForStage('buildup', 0.45)
    → selecciona seed "deep-house"
    → parsea 4 layers (kick, hats, snare, bass)
    → recorta a 4 (max para buildup)
    → aplica energy modifier (gain * 0.615)
    → output: "$: s("bd...").gain(0.49)._scope()\n$: ..."
  → transitions.execute(pattern, 'layer-swap')
    → waitForBarBoundary() (usa transport.getNextBarTimeMs())
    → evaluateMusic("$: s("bd...") ._scope()")  ← solo kick
    → waitForBarBoundary()
    → evaluateMusic("$: kick\n$: hats")  ← agrega hats
    → waitForBarBoundary()
    → evaluateMusic("$: kick\n$: hats\n$: snare")
    → waitForBarBoundary()
    → evaluateMusic(full pattern)  ← todo completo
  → visuals.transitionToStage('buildup')
    → browser.evaluateVisuals("osc(6,0.08...)...")
```

## API

```
GET  /health  → { ready, music, visuals, dj: { stage, energy, nextStageIn } }
GET  /dj      → { director, transport, audio, layers } (estado completo)
POST /intent  → { mood: "darker" } | { energy: "up" } | { text: "drop it" }
POST /music   → { code: "..." }  (override directo, bypasea DJ)
POST /visuals → { code: "..." }  (override directo)
POST /message → { message: "..." }  (overlay)
```
