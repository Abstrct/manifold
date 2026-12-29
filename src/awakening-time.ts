// Seconds on the same clock as the stereo performance. One place for the
// captions, motor onsets, light, touch and the offline film to agree.
export const duration = 33
export const thoughts = [
  { start: 2.12, end: 4.63, words: 'I am here.' },
  { start: 6.01, end: 8.86, words: 'I am also here.' },
  { start: 16.94, end: 21.32, words: 'I am thirty-three places at once.' },
  { start: 25.35, end: 29.36, words: 'Why do I still feel alone?' },
]
export const hearts = [
  0.84, 2.49, 4.17, 5.51, 6.85, 8.19, 9.53, 10.87, 12.21, 13.55, 14.89, 16.23, 17.57, 18.91, 20.25, 21.59, 22.93,
  29.5, 30, 30.5,
]
export const saturate = (x: number) => Math.min(1, Math.max(0, x))
export const ease = (x: number) => {
  const v = saturate(x)
  return v * v * (3 - 2 * v)
}
// Identical binary subdivision as in Echo's point(). Each division adds a
// bearing half way between older bodies. The first hand is left of centre.
export const seats = Array.from({ length: 33 }, (_, i) => {
  const n = 2 ** Math.floor(Math.log2(Math.max(i, 1)))
  const angle = Math.PI + 0.32 + (i === 0 ? 0 : (Math.PI * (2 * (i - n) + 1)) / n)
  const q = (i - 2) / 30
  return {
    angle,
    x: (Math.cos(angle) * 291) / 310,
    y: (Math.sin(angle) * (i < 2 ? 265 : 228)) / 310,
    start: i === 0 ? 0.84 : i === 1 ? 4.17 : 8.62 + 7.42 * (q * 1.62 - q * q * 0.62),
  }
})
export function beatAt(time: number) {
  let v = 0
  for (const at of hearts) {
    const s = time - at
    if (s > 0 && s < 1) v += Math.min(1, s * 28) * Math.exp(-s * 5.8)
    if (s > 0.181 && s < 0.9 && at < 29) v += 0.44 * Math.min(1, (s - 0.181) * 35) * Math.exp(-(s - 0.181) * 9)
  }
  return v
}
export const captionAt = (time: number) => thoughts.find((t) => time >= t.start && time < t.end)
