export interface SeedPattern {
  name: string;
  musicCode: string;
  visualCode: string;
}

// Patterns use $: format with ._scope() per instrument for inline oscilloscope visualizations.
// Visual patterns use ONLY Hydra functions. Every pattern MUST end with .out().
export const seedPatterns: SeedPattern[] = [
  {
    name: 'peak-techno',
    musicCode: `$: s("bd*4").gain(0.9)._scope()
$: s("~ hh ~ hh ~ hh*2 ~ hh").gain(0.35)._scope()
$: s("~ ~ cp ~").gain(0.55)._scope()
$: note("c2 c2 eb2 c2 g2 c2 bb1 c2")
  .s("sawtooth")
  .lpf(sine.range(600, 3000).slow(4))
  .resonance(12)
  .decay(0.1)
  .sustain(0)
  .gain(0.5)._scope()
$: note("<[c4,eb4,g4] [bb3,d4,f4] [ab3,c4,eb4] [g3,bb3,d4]>")
  .s("triangle")
  .slow(4)
  .lpf(1200)
  .room(0.4)
  .gain(0.25)._scope()`,
    visualCode: `osc(8,0.05,1.5).color(0.2,0.4,0.9).rotate(()=>time*0.05+a.fft[0]*0.3).modulate(osc(3,0.02,0),()=>a.fft[1]*0.15).scale(()=>1+a.fft[0]*0.3).kaleid(6).saturate(()=>1.5+a.fft[2]*0.5).out()`,
  },
  {
    name: 'deep-house',
    musicCode: `$: s("bd ~ ~ bd ~ ~ bd ~").gain(0.8)._scope()
$: s("~ ~ hh ~ ~ hh ~ hh").gain(0.4)._scope()
$: s("~ cp ~ ~ ~ cp ~ ~").gain(0.6)._scope()
$: note("c3 ~ eb3 ~ g3 ~ bb3 ~")
  .s("triangle")
  .lpf(sine.range(400, 1200).slow(8))
  .room(0.4)
  .gain(0.45)._scope()`,
    visualCode: `osc(6,0.08,1.5).color(0.1,0.4,1).rotate(()=>time*0.05).modulate(osc(20,0.01,0),0.1).kaleid(3).out()`,
  },
  {
    name: 'ambient-drift',
    musicCode: `$: note("<c4 eb4 g4 bb4>")
  .s("sine")
  .slow(4)
  .room(0.8)
  .delay(0.5)
  .delaytime(0.375)
  .gain(0.3)._scope()
$: note("c3 ~ ~ g3 ~ ~ eb3 ~")
  .s("triangle")
  .slow(2)
  .lpf(600)
  .room(0.9)
  .gain(0.25)._scope()
$: note("<c5 eb5 g5>")
  .s("sine")
  .slow(8)
  .delay(0.7)
  .delaytime(0.5)
  .gain(0.15)._scope()`,
    visualCode: `osc(3,0.01,0.5).color(0.5,0.2,0.8).rotate(()=>time*0.02).pixelate(()=>50+Math.sin(time)*30,()=>50+Math.cos(time)*30).out()`,
  },
  {
    name: 'acid-303',
    musicCode: `$: s("bd*4").gain(0.8)._scope()
$: s("~ hh*2 ~ hh*2").gain(0.35)._scope()
$: s("~ ~ ~ cp").gain(0.6)._scope()
$: note("c2 c2 eb2 c2 g2 c2 bb1 c2")
  .s("sawtooth")
  .lpf(sine.range(300, 3000).slow(4))
  .resonance(15)
  .decay(0.1)
  .sustain(0)
  .gain(0.55)._scope()`,
    visualCode: `osc(30,0.01,1).thresh(()=>0.3+Math.sin(time*2)*0.2).color(0,1,0.5).rotate(()=>time*0.15).scrollY(()=>time*0.1).out()`,
  },
  {
    name: 'dnb-roller',
    musicCode: `$: s("bd ~ ~ ~ bd ~ ~ ~").fast(2).gain(0.8)._scope()
$: s("~ ~ ~ ~ sd ~ ~ ~").fast(2).gain(0.7)._scope()
$: s("hh*8").gain(sine.range(0.2, 0.45).slow(4))._scope()
$: note("<c3 eb3 g3 f3>")
  .s("square")
  .slow(2)
  .lpf(1200)
  .decay(0.15)
  .sustain(0)
  .gain(0.4)._scope()`,
    visualCode: `voronoi(10,()=>Math.sin(time)*2,5).color(1,0.3,0.1).rotate(()=>time*0.2).kaleid(()=>2+Math.floor(Math.sin(time*0.5)*3)).out()`,
  },
  {
    name: 'lofi-chords',
    musicCode: `$: note("<[c3,eb3,g3] [f3,ab3,c4] [eb3,g3,bb3] [ab3,c4,eb4]>")
  .s("triangle")
  .slow(2)
  .lpf(800)
  .room(0.5)
  .gain(0.35)._scope()
$: s("bd ~ ~ bd:1 ~ ~ bd ~ ").gain(0.6)._scope()
$: s("~ ~ hh ~ ~ hh:1 ~ hh").gain(0.3)._scope()
$: note("c2 ~ ~ f2 ~ ~ eb2 ~ ")
  .s("sine")
  .decay(0.3)
  .sustain(0)
  .gain(0.4)._scope()`,
    visualCode: `gradient(()=>Math.sin(time*0.3)*0.5).color(0.8,0.5,0.9).rotate(()=>time*0.03).saturate(()=>1.5+Math.sin(time)*0.5).out()`,
  },
  {
    name: 'progressive-arps',
    musicCode: `$: note("c4 eb4 g4 c5 g4 eb4 c4 g3")
  .s("triangle")
  .lpf(sine.range(500, 2000).slow(16))
  .delay(0.4)
  .delaytime(0.166)
  .room(0.3)
  .gain(0.35)._scope()
$: s("bd*4").gain(0.7)._scope()
$: s("~ sd ~ sd").gain(0.55)._scope()
$: s("hh*8").gain(0.25)._scope()
$: note("<c2 ab1 f2 g2>")
  .s("sawtooth")
  .slow(4)
  .lpf(400)
  .gain(0.45)._scope()`,
    visualCode: `osc(8,0.05,1.5).rotate(()=>time*0.08).color(0.3,0.7,1).modulate(osc(4,-0.02,0),()=>Math.sin(time)*0.1).kaleid(6).out()`,
  },
  {
    name: 'cosmic-dub',
    musicCode: `$: s("bd ~ ~ ~ bd:1 ~ ~ ~").slow(2).gain(0.75)._scope()
$: s("~ ~ ~ cp ~ ~ ~ ~").slow(2).delay(0.6).delaytime(0.375).gain(0.5)._scope()
$: note("c3 ~ eb3 ~ ~ g3 ~ bb3")
  .s("sine")
  .slow(2)
  .room(0.7)
  .delay(0.5)
  .delaytime(0.25)
  .gain(0.3)._scope()
$: note("<c4 eb4 g4 bb4>")
  .s("square")
  .slow(8)
  .lpf(sine.range(200, 800).slow(12))
  .room(0.8)
  .gain(0.2)._scope()`,
    visualCode: `osc(4,0.1,2).color(0.1,0.15,0.8).rotate(()=>time*0.04).modulate(osc(10,0,0),()=>Math.sin(time*0.3)*0.15).kaleid(()=>3+Math.floor(Math.sin(time*0.2)*2)).out()`,
  },
];
