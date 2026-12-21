/** Panel units to physical units. Shared by the audio graph and the displays. */

const exp = (from: number, to: number, position: number) => from * (to / from) ** (position / 10)

/** Master Level: unity at the power-up position (9.5), silent at zero. */
export const masterGain = (level: number) => (level / 9.5) ** 2
/** Layer fader: unity at the top, silent at the bottom. */
export const layerGain = (level: number) => (level / 10) ** 1.6

export const lfoHz = (rate: number) => exp(0.1, 10, rate)
export const ringModHz = (rate: number) => exp(30, 3000, rate)

/** Delay TEMPO knob: clockwise is faster, so the time gets shorter. */
export const delaySeconds = (tempo: number) => exp(1.5, 0.02, tempo)
export const tempoForSeconds = (seconds: number) =>
  Math.min(10, Math.max(0, (10 * Math.log(seconds / 1.5)) / Math.log(0.02 / 1.5)))
export const delayFeedback = (value: number) => (value / 10) * 0.92

/** The FREQ knob follows its printed scale: 200 Hz to 8 kHz. */
export const midHz = (freq: number) => exp(200, 8000, freq)
/** Gain/Res in filter mode: -15..15 dB becomes filter resonance in dB. */
export const resonanceDb = (mid: number) => ((mid + 15) / 30) * 18

export const percent = (value: number) => `${Math.round(value * 10)}%`
export const hertz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${hz < 10 ? hz.toFixed(1) : Math.round(hz)} Hz`)
export const decibels = (db: number) => `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`
export const milliseconds = (s: number) => `${Math.round(s * 1000)} ms`
