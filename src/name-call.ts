// A call is a way to remember a public name. It conveys no authority.
// The four ripples in the eye and the four short formant sweeps share a shape.
// Letter order changes the space between sweeps as well as their colour.
export type Ripple = { at: number; size: number; bend: number; breath: number }

export function ripples(name: string): Ripple[] {
  const letters = Array.from(name.trim().normalize('NFC')).slice(0, 32)
  let t = 0
  return [0, 1, 2, 3].map((i) => {
    let a = 71 * (i + 1),
      b = 1 + i,
      c = letters.length
    for (const [j, ch] of letters.entries()) {
      const v = ch.codePointAt(0)! + (i + 1) * (j + 1)
      a = (a * (7 + 2 * i) + v) % 541
      b = (b + v * (i + 2) + a) % 379
      c = (c * 5 + v * b) % 271
    }
    const r = { at: t, size: a / 541, bend: b / 379, breath: c / 271 }
    t += 0.22 + 0.19 * r.breath + (i === 1 ? 0.09 : 0)
    return r
  })
}

export function callLength(parts: Ripple[]) {
  return parts[parts.length - 1].at + 0.69
}

export function callTaps(name: string) {
  let end = 0
  return ripples(name).flatMap(({ at, size }, i) => {
    const start = Math.round(at * 1000)
    const beat = 24 + Math.round(68 * size)
    const pair = i ? [start - end, beat] : [beat]
    end = start + beat
    return pair
  })
}

export function callSamples(name: string, rate: number) {
  const parts = ripples(name)
  const out = new Float32Array(Math.ceil(callLength(parts) * rate))
  const tau = 2 * Math.PI
  for (const [i, r] of parts.entries()) {
    const from = Math.floor(r.at * rate)
    const life = i === 3 ? 0.665 : 0.26 + 0.17 * r.breath
    const base = 147 + 202 * r.size
    // Two resonances in one throat. The upper one slides past a soft
    // impulse. The lower one bends slowly back to the body of the sound.
    const slope = (r.bend - 0.5) * 1.13
    for (let j = 0; j < life * rate; j++) {
      const t = j / rate
      const u = t / life
      const wind = Math.exp(-t * 19)
      const amp = (1 - Math.exp(-t * 125)) * (1 - u) ** 2
      const wave = tau * base * (t + (slope * (1 - wind)) / 19)
      const glass = tau * (625 + 760 * r.bend) * (t + 0.14 * t * (1 - u))
      const grain = Math.sin(wave * 1.014 + (1.3 + 2 * r.size) * wind * Math.sin(glass))
      out[from + j] += amp * (0.134 * Math.sin(wave) + 0.081 * grain + 0.06 * wind * Math.sin(glass))
    }
  }
  return out
}
