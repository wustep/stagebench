import { location } from './settings'
import { destination } from './morph'
import { category, categories, waves, organModels } from './sections'
import { synthBindings } from './synthBindings'
import type { Binding } from './bindings'
import { settings, models, types, activePoints, type Patch } from './settings'
import type { AudioStatus } from './audio'
type LivePrint = { p: Patch; status: AudioStatus; fault?: number }
import { memo } from 'react'
import { controls, displays, type Band, type Control } from './hardware'

const pale = '#bbc6d6',
  dark = '#171920',
  ink = '#fff6ef',
  ruby = '#8c1c27',
  plate = 'url(#panel)'
function box(x: number, y: number, w: number, h: number, fill = pale, r = 2, stroke = 'none') {
  return <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} stroke={stroke} strokeWidth=".85" />
}
function t(x: number, y: number, text: string, size = 5.1, color = ink, head = false) {
  return (
    <text x={x} y={y} fill={color} fontSize={size} textAnchor="middle" className={head ? 'heading' : ''}>
      {text}
    </text>
  )
}
function lamp(x: number, y: number, light = 0) {
  const color = ['#645e60', '#ff605a', '#beff1e', '#ffc528'][light]
  return (
    <g>
      <circle
        cx={x}
        cy={y}
        r="2.28"
        fill={color}
        stroke={light ? '#73342b' : '#0b0b0c'}
        strokeWidth=".44"
      />
      <circle cx={x - 0.55} cy={y - 0.6} r="1.2" fill="white" opacity={light ? 0.4 : 0.13} />
    </g>
  )
}
function textLed(x: number, y: number, label: string, light = 0, color = ink) {
  return (
    <>
      {lamp(x, y - 1.6, light)}
      {t(x + 3 + label.length * 1.12, y, label, 4.9, color)}
    </>
  )
}
function group(x: number, y: number, w: number, h: number, name: string) {
  const width = name.length * 3.45 + 6
  return (
    <>
      {box(x, y, w, h, 'none', 3, pale)}
      {box(x + w / 2 - width / 2, y - 2, width, 5, '#3c434e')}
      {t(x + w / 2, y + 1.7, name, 4.3, ink, true)}
    </>
  )
}
function selector(x: number, y: number, labels: string[], on: number, color = ink, fault?: number) {
  return (
    <>
      {box(x - 6, y - 12, 12, 24, '#28272a', 0, '#0a0a0b')}
      {labels.map((s, i) => {
        const side = i < 3 ? -1 : 1,
          cy = y + ((i % 3) - 1) * 8.4
        return (
          <g key={i}>
            {t(x + side * (8 + s.length * 1.15), cy + 1.6, s, 4.9, color)}
            <path
              transform={`translate(${x + side * 2.5} ${cy}) scale(${side} 1)`}
              d="M2.5 0L-1.5 -2.6V2.6Z"
              className={fault === i ? 'flash' : undefined}
              fill={fault === i ? '#ffc528' : on === i ? '#f4554a' : '#615e5e'}
            />
          </g>
        )
      })}
    </>
  )
}
function badge(x: number, y: number, name: string, w = 30, fill = pale, color = dark) {
  return (
    <>
      {box(x - w / 2, y - 5, w, 7, fill, 1)}
      {t(x, y, name, 4.8, color)}
    </>
  )
}
function Header({ band, p }: { p: Patch; band: 'organ' | 'piano' | 'synth' | 'effects' }) {
  const [x, end, w, title] = (
    {
      organ: [244, 583, 142, 'ORGAN'],
      piano: [587, 732, 145, 'PIANO'],
      synth: [955, 1384, 178, 'SYNTH'],
      effects: [1388, 1717, 148, 'LAYER EFFECTS'],
    } as const
  )[band]
  const on = controls.find((c) => c.band === band && c.name === 'Section on')!.x
  return (
    <>
      {box(band === 'effects' ? 1421 : x, 24, end - (band === 'effects' ? 1421 : x), 222, plate, 5)}
      {box(x, 16, w, 19, pale)}
      {box(x, 26, end - x, 9, pale)}
      {t(x + 5 + title.length * 2.82, band === 'effects' ? 28 : 27, title, 7.4, dark, true)}
      {band !== 'effects' && t(x + 14, 33, 'SECTION', 4.6, dark, true)}
      {band !== 'effects' && (
        <>
          {t(on - 53, 24, 'FX FOCUS', 4.7, dark)}
          {lamp(
            on - 45,
            29,
            (p.target < 2 ? 'piano' : p.target === 2 ? 'organ' : 'synth') === band ? 3 : 0,
          )}
          {t(on + 26, 28, 'SOLO ▼', 4.7, dark)}
        </>
      )}
      {t(on - 19, 23, 'ON', 4.6, dark)}
      {lamp(on - 19, 28, band === 'piano' ? +p.on : band === 'effects' ? +p.effects : +p[band].on)}
    </>
  )
}
function graph(
  p: Patch,
  key: string,
  step: number,
  scale: number,
  lit: boolean,
  color: string,
  off: string,
) {
  const range = p.ranges[key]
  if (range && step >= Math.floor(range[0] * scale) && step <= Math.round(range[1] * scale))
    return lit ? '#c9ff64' : '#488758'
  return lit ? color : off
}
function Layers({ band, p }: { p: Patch; band: 'piano' | 'organ' | 'synth' }) {
  const section = band === 'piano' ? p : p[band]
  const focus = section.parts[section.focus]
  const input = band === 'piano' ? p.parts[p.focus] : p[band]
  const last = activePoints(p).length
  const levels = controls.filter((c) => c.band === band && c.kind === 'fader')
  const oct = levels[0].x + (band === 'synth' ? 24 : 26)
  return (
    <>
      {levels.map(({ x }, i) => (
        <g key={x}>
          {box(x + 13.5, 39, 7, 72, '#23252a', 0)}
          {Array.from({ length: 12 }, (_, j) => (
            <rect
              key={j}
              x={x + 14.6}
              y={106 - j * 5.85}
              width="4.8"
              height="4"
              fill={graph(
                p,
                band + '.' + i + '.level',
                j,
                0.11,
                section.parts[i].level > j * 8.6,
                '#ace72e',
                '#595858',
              )}
              stroke="#ffffff44"
              strokeWidth=".55"
            />
          ))}
          {t(x - 2, 125, 'ABC'[i], 5.5, ink, true)}
          {t(x + 11, 125, 'AUX KB', 4.6, pale)}
          {lamp(x + 21, 123)}
          {badge(x + 9, 134, '   ON/OFF ▼', 30)}
          {lamp(x, 132, section.parts[i].enabled ? (section.focus === i ? 3 : 2) : 0)}
        </g>
      ))}
      {textLed(oct - 29, 160, 'SUSTPED', +input.sustain)}
      {textLed(oct + 3, 160, band === 'synth' ? 'PSTICK/RNG ▼' : 'PSTICK', +input.stick)}
      {band === 'synth' && t(1045, 157, 'PAN ▼')}
      {t(oct, 212, '◀ OCTAVE SHIFT ▶')}
      {t(oct, 235, '◀ KB ZONE ▶', 4.6)}
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          {lamp(
            oct - 12 + i * 8,
            239,
            last
              ? i >= Math.min(last, focus.zone.from) && i <= Math.min(last, focus.zone.to)
                ? 2
                : 0
              : focus.octave === 0
                ? i === 1 || i === 2
                  ? 2
                  : 0
                : i === (focus.octave < 0 ? 0 : 3)
                  ? 3
                  : 0,
          )}
        </g>
      ))}
    </>
  )
}
function Scale({ control: c, p }: { control: Control; p: Patch }) {
  const { x, y, ticks, legend, band } = c
  const light = band === 'synth' && y > 163 && ticks !== 'inverse'
  const color = light ? dark : ink
  const marks =
    ticks === 'eq'
      ? ['-15', '-10', '-5', '0', '5', '10', '15']
      : ticks === 'bipolar'
        ? ['-10', '-5', '0', '5', '10']
        : ticks === 'hz'
          ? ['200', '400', '600', '1K', '2K', '4K', '8K']
          : ticks === 'range'
            ? ['1', '2', '3', '4']
            : Array.from({ length: 11 }, (_, i) => String(i))
  return (
    <g transform={`translate(${x} ${y})`}>
      {ticks === 'inverse' && <path d="M-18 20V0a18 18 0 1 1 36 0v20z" fill={plate} />}
      {ticks === 'range' && <circle r="16" fill={ruby} />}
      {marks.map((s, i) => {
        const a = (i / (marks.length - 1) - 0.5) * (ticks === 'range' ? 3.3 : 4.56)
        return (
          <g key={i}>
            {t(Math.sin(a) * (ticks === 'hz' ? 17 : 14), -Math.cos(a) * 14 + 1.5, s, 4, color, true)}
          </g>
        )
      })}
      {t(0, 18, legend, 4.9, color)}
      {band !== 'performance' &&
        lamp(
          -Math.min(15, legend.length * 1.13 + 3),
          16,
          p.morphs.some((m) => m.key === destination(p, c.id)) ? 2 : 0,
        )}
    </g>
  )
}
function Performance({ p }: LivePrint) {
  return (
    <>
      {box(199, 41, 46, 205, 'none', 2, pale)}
      {box(199, 41, 46, 9)}
      {t(222, 45, 'ROTARY', 4.4, dark, true)}
      {t(222, 49, 'SPEAKER', 4.3, dark, true)}
      {t(220, 31, 'MASTER LEVEL')}
      {t(232, 56, 'ON')}
      {lamp(239, 54, +p.rotor.on)}
      {textLed(211, 139, 'ORGAN', +p.rotor.organ)}
      {textLed(210, 165, 'CLOSE MIC ▼')}
      {textLed(210, 178, 'STOP MODE', +p.rotor.stop)}
      {t(222, 202, 'ANGLE')}
      {textLed(209, 214, 'SLOW', p.rotor.fast || p.rotor.stop ? 0 : 2)}
      {textLed(230, 214, 'FAST', p.rotor.fast ? 2 : 0)}
      {textLed(211, 240, 'MORPH', p.morphs.some((m) => m.key === 'rotor.fast') ? 2 : 0)}
      <path d="M207 176h-3v36h3" fill="none" stroke={ink} strokeWidth=".7" />
      <g transform="translate(50 221)" stroke={ink} fill="none" strokeWidth="2.2">
        <path d="M0 16V2L1 5C5 -1 13 2 13 9V16M30 16V3H37M51 -2V16" />
        {[21.5, 44.5, 85, 99].map((x) => (
          <circle key={x} cx={x} cy="9.5" r="6.5" />
        ))}
        <path d="M71 3H61C57 3 57 9 61 9H67C72 9 72 15.5 67 15.5H57M73 -1V10Q73 16 79 16M73 3H79M91.5 3V16M105.5 3V16Q105 22 95 20M119 13A6.5 6.5 0 1 1 120 9H107M134 16V0L122 12H138" />
      </g>
      <text x="49" y="246" textLength="139" lengthAdjust="spacing" fill={ink} fontSize="4.5">
        HAMMER ACTION 73
      </text>
    </>
  )
}
function Organ({ p }: LivePrint) {
  const o = p.organ.parts[p.organ.focus]
  return (
    <>
      {group(327, 44, 58, 64, 'ORGAN MODEL')}
      {selector(355, 69, ['FARF', 'VOX', 'B3', 'PIPE 1', 'PIPE 2', 'B3 BASS'], [2, 1, 0, 3, 5, 4][o.model])}
      {group(385, 44, 80, 64, 'VIB / CHORUS')}
      {t(441, 59, 'C2    V3    C3')}
      {t(441, 78, 'V2    C1    V1')}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i}>
          {lamp(433 + (i % 3) * 8, 64 + Math.floor(i / 3) * 6, +([1, 5, 2, 4, 0, 3][i] === o.scanner))}
        </g>
      ))}
      {lamp(408, 98, +o.vibrato)}
      {t(408, 94, 'ON')}
      {group(465, 44, 109, 64, 'B3 PERCUSSION')}
      {['VOLUME', 'DECAY', 'HARMONIC'].map((s, i) => (
        <g key={s}>
          {t(488 + i * 32, 52, s, 4.6)}
          {textLed(477 + i * 32, 59, ['SOFT', 'FAST', 'THIRD'][i], +[o.soft, o.fast, o.third][i])}
        </g>
      ))}
      {textLed(477, 84, 'POLY ▼')}
      {lamp(534, 98, +o.percussion)}
      {t(534, 94, 'ON')}
      {textLed(272, 179, 'PRESET')}
      {t(281, 202, 'SYNC ▽')}
      {['BASS16', 'STR16', 'FLUTE8', 'OBOE8', 'TRMP8', 'STR8', 'FLUTE4', 'STR4', '2 2/3'].map((s, i) => {
        const x = 341 + i * 29.2
        return (
          <g key={s}>
            {t(
              x,
              117,
              [3, 5].includes(o.model) ? ['16′', '5⅓′', '8′', '4′', '2⅔′', '2′', '1⅗′', '1⅓′', '1′'][i] : s,
              4.55,
            )}
            {t(x, 121, ['16′', '8′', '4′', '2′', 'II', 'III', 'IV', '∿', '♯'][i], 4)}
            {t(x - 14, 244, ['16′', '5⅓′', '8′', '4′', '2⅔′', '2′', '1⅗′', '1⅓′', '1′'][i])}
            {box(x - 10, 123, 17, 71, pale, 0)}
            {box(x - 3.5, 124, 9.5, 68, '#282428', 0)}
            {Array.from({ length: 8 }, (_, j) => (
              <g key={j}>
                {t(x - 6.5, 132 + 8.35 * j, String(j + 1), 5.5, dark)}
                {box(
                  x - 2,
                  126 + j * 8.4,
                  6.5,
                  5.8,
                  graph(
                    p,
                    'organ.' + p.organ.focus + '.bar' + i,
                    j,
                    0.875,
                    j < Math.round(o.bars[i]),
                    '#ee594f',
                    '#595050',
                  ),
                  0.4,
                )}
              </g>
            ))}
          </g>
        )
      })}
    </>
  )
}
function Piano({ p, fault }: LivePrint) {
  const a = p.parts[p.focus]
  return (
    <>
      {t(678, 45, 'ACOUSTICS')}
      {textLed(665, 53, 'SOFT REL', +a.soft)}
      {textLed(665, 61, 'STRING RES', +a.res)}
      {textLed(665, 87, 'PED NOISE ▽', 0)}
      {t(678, 97, 'KB TOUCH')}
      {t(670, 104, 'MED')}
      {lamp(679, 102, +(a.touch !== 0))}
      {t(690, 109, 'LIGHT')}
      {t(670, 112, 'HEAVY')}
      {lamp(679, 110, +(a.touch !== 1))}
      {[45, 97].map((y) => (
        <g key={y}>
          {t(714, y, y === 45 ? 'UNISON' : 'DYN COMP')}
          {lamp(713, y + 6, (y === 45 ? a.unison : a.comp) >> 1)}
          {lamp(713, y + 14, (y === 45 ? a.unison : a.comp) & 1)}
          {t(708, y + 8, '2')}
          {t(708, y + 16, '1')}
          {t(719, y + 12, '3')}
        </g>
      ))}
      {t(627, 172, 'TIMBRE')}
      {['BRIGHT', 'MID', 'SOFT'].map((s, i) => (
        <g key={s}>
          {t(620, 180 + i * 8, s, 4.6)}
          {lamp(
            632,
            178 + i * 8,
            +(a.tone === 3 - i || (a.tone === 4 && i < 2) || (a.tone === 5 && i > 0)),
          )}
        </g>
      ))}
      {t(643, 185, 'DYNO 1', 4.4)}
      {t(643, 193, 'DYNO 2', 4.4)}
      {group(666, 138, 61, 104, 'PIANO SELECT')}
      {selector(
        697,
        156,
        ['ELECTRIC', 'UPRIGHT', 'GRAND', 'CLAV', 'DIGITAL', 'MISC'],
        [2, 1, 0, 3, 4, 5][a.type],
        ink,
        fault === undefined ? undefined : 2 - fault,
      )}
      {t(696, 191, 'INFO')}
      {t(696, 237, 'MODEL   LIST')}
    </>
  )
}
function Program({ p }: LivePrint) {
  const morph = (source: string) =>
    p.assign === source ? 3 : p.morphs.some((m) => m.source === source) ? 2 : 0
  return (
    <>
      {box(743, 18, 88, 37, plate)}
      {badge(787, 22, 'MORPH ASSIGN', 88)}
      {textLed(749, 30, 'WHEEL ▼', morph('wheel'))}
      {textLed(778, 30, 'A.T. ▼')}
      {textLed(803, 30, 'CTRLPED ▼', morph('pedal'))}
      {t(787, 54, '―  CLEAR MORPH  ―')}
      {badge(855, 22, 'SPLIT')}
      {badge(894, 22, 'MST CLK')}
      {badge(932, 22, 'TRANSP')}
      {lamp(844, 28, +(p.split && p.points[0].on))}
      {lamp(855, 28, +(p.split && p.points[1].on))}
      {lamp(866, 28, +(p.split && p.points[2].on))}
      {t(855, 36, 'ON / SET ▼')}
      {textLed(881, 30, 'TAP / SET ▼')}
      {textLed(919, 30, 'ON / SET ▼', +p.transposing)}
      {t(855, 58, 'SET KEY')}
      {textLed(882, 56, 'PEDAL TAP')}
      {t(932, 54, 'PANIC')}
      <g className={p.store ? 'flash' : undefined}>{textLed(750, 69, 'STORE', +!!p.store)}</g>

      {t(761, 93, 'STORE AS…')}
      {t(761, 98, 'PAGE NAME')}
      {lamp(789, 78)}
      {lamp(789, 93)}
      {t(789, 72, 'MIDI')}
      {t(789, 89, 'EXTERN')}
      {box(803, 64, 90, 35)}
      {badge(848, 66, 'PRESET LIBRARY', 58, ruby, ink)}
      {['ORGAN', 'PIANO', 'SYNTH'].map((s, i) => (
        <g key={s}>{textLed(810 + i * 27, 74, s, 0, dark)}</g>
      ))}
      {t(848, 97, '―  SINGLE LAYER  ―', 4.8, dark)}
      {t(932, 63, 'PROG VIEW')}
      {t(932, 85, 'PRESET NAME')}
      {box(915, 91, 34, 102, 'none', 3, pale)}
      {textLed(922, 99, 'SOLO', +p.solo)}
      {t(932, 122, 'UNDO')}
      {textLed(920, 134, 'SECTION')}
      {t(932, 138, 'EDIT ▼')}
      {t(932, 158, 'LAYER INIT')}
      {t(932, 168, 'MON / COPY')}
      {t(932, 190, 'PASTE ▼')}
      {box(924, 200, 22, 43)}
      {t(935, 206, 'SHIFT', 5, dark)}
      {t(935, 240, 'EXIT', 5, dark)}
      {t(767, 136, 'PROGRAM    LIST')}
      {t(767, 144, '◀  PAGE / CAT  ▶')}
      {t(767, 166, '◀     BANK     ▶')}
      {textLed(748, 176, 'LIVE MODE', +(p.slot >= 32))}
      {textLed(750, 202, 'NUM PAD')}
      {box(744, 207, 33, 36, plate)}
      {textLed(750, 213, 'LAYER', p.scene)}
      {t(763, 217, 'SCENE II')}
      {textLed(750, 241, 'PEDAL')}
      {box(787, 174, 122, 69, plate)}
      {badge(848, 179, 'PROGRAM', 122)}
      {['SYSTEM', 'SOUND', 'ORGANIZE', 'AUX KB', 'OUTPUT', 'PEDAL', 'MIDI', 'EXTERN'].map((s, i) => {
        const x = 805 + (i % 4) * 29,
          y = 187 + (i < 4 ? 0 : 30)
        return (
          <g key={s}>
            {textLed(x, y, String(i + 1), i === p.slot % 8 ? 1 : 0)}
            {t(x, y + 23, s, 4.7, pale)}
          </g>
        )
      })}
    </>
  )
}
function Synth({ p }: LivePrint) {
  const a = p.synth.parts[p.synth.focus]
  return (
    <>
      {badge(974, 175, '   KB HOLD', 30, ruby, ink)}
      {lamp(963, 173, +a.hold)}
      {textLed(999, 175, 'ARP RUN', +a.run)}
      {textLed(962, 201, 'EXCLUDE ▽')}
      {textLed(998, 201, 'KB SYNC ▽', +p.kbSync)}
      <path d="M1100 97v6l-11 13v6M1136 97v25M1172 97v6l11 13v6" stroke={pale} fill="none" />
      {[1089, 1136, 1183].map((x, i) => (
        <g key={x}>{t(x, 155, i ? 'LIST' : 'INFO')}</g>
      ))}
      {box(1194, 40, 38, 50)}
      {group(1194, 40, 38, 50, 'MODE')}
      {textLed(1202, 52, 'SAMPLES', 0, dark)}
      {textLed(1202, 60, 'ANALOG', 1, dark)}
      {textLed(1202, 86, 'EXTERN', 0, dark)}
      {t(1219, 102, 'WAVEFORM')}
      {textLed(1207, 107, 'KEEP EDITS ▽', 1)}
      {box(1210, 109, 18, 32, ruby)}
      {t(1219, 146, 'SOUND')}
      {t(1219, 151, 'INIT')}
      {group(1237, 40, 144, 58, 'ARPEGGIATOR / GATE')}
      {textLed(1295, 56, 'POLY', +(a.arp !== 0))}
      {textLed(1295, 64, 'ARP', +(a.arp !== 1))}
      {badge(1306, 61, 'GATE', 13)}
      {textLed(1360, 52, 'MENU')}
      {textLed(1356, 91, 'GROUP ▽')}
      {textLed(1283, 91, 'PATTERN ▽')}
      {badge(1257, 90, 'MST CLK', 27, a.arpSync ? '#da7724' : ruby, ink)}
      {box(1359, 53, 18, 32, ruby)}
      {group(1237, 98, 81, 56, 'VOICE')}
      {textLed(1245, 115, 'MONO', +(a.voice === 1))}
      {textLed(1245, 124, 'LEGATO', +(a.voice === 2))}
      {textLed(1245, 150, 'LO ▽   HI ▽', a.priority)}
      {group(1318, 98, 63, 56, 'VIBRATO')}
      {textLed(1359, 114, 'MENU')}
      {box(1358, 116, 18, 32, ruby)}
      {['WHL', 'DLY', 'ON'].map((s, i) => (
        <g key={s}>
          {t(1329, 109 + 8 * i, s)}
          {lamp(1338, 107 + 8 * i, +((i === 0 && a.vib === 2) || (i === 2 && a.vib === 1)))}
        </g>
      ))}
      {t(1347, 113, 'A.T.')}
      {t(1347, 121, 'PED')}
      {(
        [
          [1032, 86, 'LFO'],
          [1123, 95, 'OSCILLATORS'],
          [1223, 116, 'FILTER'],
          [1345, 36, 'AMP'],
        ] as const
      ).map(([x, w, s]) => (
        <g key={s}>
          {box(x, 160, w, s === 'AMP' ? 41 : 83, pale, 3)}
          {badge(x + w / 2, 162, s, s.length * 3.9 + 6, plate, ink)}
        </g>
      ))}
      {(
        [
          [1051, 'WAVEFORM', 'GROUP'],
          [1146, 'PITCH/SMP', 'ENV TO PITCH'],
          [1195, 'ENVELOPE', 'VELOCITY'],
          [1241, 'TYPE', 'GROUP'],
          [1281, 'ENVELOPE', 'VELOCITY'],
          [1364, 'ENVELOPE', 'VELOCITY'],
        ] as const
      ).map(([x, label, alt]) => (
        <g key={x}>
          {textLed(x - 12, 169, label, 0, dark)}
          {box(x - 15, 172, 30, 18, ruby, 0)}
          {textLed(
            x - 13,
            195,
            alt + ' ▽',
            x === 1146
              ? +a.pitchEnv
              : x === 1195
                ? a.oscEnv.velocity
                : x === 1281
                  ? a.filterEnv.velocity
                  : x === 1364
                    ? a.ampEnv.velocity
                    : 0,
            dark,
          )}
        </g>
      ))}
      {badge(1055, 239, 'MST CLK', 27, a.lfoSync ? '#da7724' : ruby, ink)}
      {t(1085, 213, 'OSC PITCH', 4.9, dark)}
      {t(1085, 222, 'OSC CTRL', 4.9, dark)}
      {lamp(1099, 211, a.lfoDest & 1)}
      {lamp(1099, 220, a.lfoDest >> 1)}
      {t(1110, 217, 'FILTER', 4.6, dark)}
      {t(1327, 206, 'FILTER', 5, dark)}
      {textLed(1322, 211, 'ON', +a.filter, dark)}
      {group(1345, 205, 36, 37, 'UNISON')}
      {lamp(1362, 212, a.unison >> 1)}
      {lamp(1362, 220, a.unison & 1)}
      {t(1356, 214, '2')}
      {t(1356, 222, '1')}
      {t(1369, 218, '3')}
    </>
  )
}
function Effects({ p }: LivePrint) {
  const on = true
  const m = settings(p, p.target, 'mod1'),
    n = settings(p, p.target, 'mod2'),
    amp = settings(p, p.target, 'ampEq')
  const d = settings(p, p.target, 'delay'),
    c = settings(p, p.target, 'compressor'),
    r = settings(p, p.target, 'reverb')
  return (
    <>
      {box(1388, 33, 33, 7)}
      {t(1404, 38, 'FX FOCUS', 4.6, dark, true)}
      {['ORGAN', 'PIANO', 'SYNTH'].map((s, i) => {
        const y = [55, 104, 154][i]
        return (
          <g key={s}>
            {t(1404, y, s)}
            {t(1404, y + 12, ['A B', 'A     B', 'A     B     C'][i])}
            {Array.from({ length: i + 1 }, (_, j) => (
              <g key={j}>
                {lamp(
                  1404 - i * 5.5 + j * 11,
                  y + 4,
                  (
                    i === 1
                      ? p.target < 2 && (p.group || p.target === j)
                      : i === 2
                        ? p.target >= 3 && (p.synth.group || p.target === 3 + j)
                        : p.target === 2
                  )
                    ? 3
                    : 0,
                )}
              </g>
            ))}
            {t(1404, y + 34, i ? 'GROUP ▽' : 'ALL FX OFF')}
          </g>
        )
      })}
      {box(1393, 201, 22, 43)}
      {t(1404, 207, 'SHIFT', 5, dark)}
      {t(1404, 241, 'EXIT', 5, dark)}
      {[0, 1].map((i) => {
        const y = 56 * i
        return (
          <g key={i}>
            {group(1425, i ? 95 : 37, 157, i ? 53 : 58, 'MOD ' + (i + 1))}
            {selector(
              1534,
              y + 56,
              i
                ? ['CHOR', 'FLANG', 'PHAS', 'VIBE', 'ENS', 'SPIN']
                : ['RM', 'TREM', 'A-PAN', 'A-WAH', 'WAH', 'PUMP'],
              !on ? -1 : i ? n.type : [2, 1, 0, 3, 4, 5][m.type],
            )}
            {t(1567, 57 + y, 'ON')}
            {lamp(1575, 55 + y, +(on && (i ? n : m).on))}
            {t(1534, y + 91, '└  VARIATION  ▽')}
            {lamp(1515, y + 81, 0)}
          </g>
        )
      })}
      {badge(1445, 90, 'MST CLK', 28, on && m.sync ? '#da7724' : ruby, ink)}
      {group(1425, 148, 156, 94, 'AMP SIM / EQ')}
      {t(1430, 154, 'ON')}
      {lamp(1430, 157, +(on && amp.on))}
      {selector(
        1540,
        165,
        ['SMALL', 'JC', 'TWIN', 'TO ROTARY', 'LP FILTER', 'HP FILTER'],
        on ? [-1, 2, 1, 0, 4, 5, 3][amp.type] : -1,
      )}
      {t(1540, 199, '└  VARIATION  ▽')}
      {lamp(1522, 189)}
      {t(1565, 199, 'ON')}
      {lamp(1574, 197, +(on && amp.on))}
      {group(1582, 37, 133, 118, 'DELAY')}
      {badge(1606, 94, 'MST CLK', 27, on && d.sync ? '#da7724' : ruby, ink)}
      {t(1649, 50, 'EFFECTS')}
      {t(1691, 82, 'FILTER')}
      {['CHOR', 'VIBE', 'ENS'].map((s, i) => (
        <g key={s}>
          {t(1640, 57 + i * 8, s)}
          {lamp(1650, 55 + i * 8, 0)}
        </g>
      ))}
      {t(1660, 61, 'FLAM')}
      {t(1660, 69, 'SPACE')}
      {t(1649, 100, 'VARIATION ▽')}
      {t(1684, 89, 'HP')}
      {lamp(1691, 87, +(on && d.filter >= 2))}
      {t(1684, 97, 'LP')}
      {lamp(1691, 95, +(on && d.filter & 1))}
      {t(1698, 93, 'BP')}
      {t(1691, 121, 'PING PONG ▽')}
      {box(1589, 105, 35, 38)}
      {textLed(1595, 112, 'TAP/SET ▼', 0, dark)}
      {textLed(1595, 139, 'ANALOG ▽', 0, dark)}
      {group(1582, 155, 48, 87, 'COMP')}
      {textLed(1590, 164, 'ACTIVE')}
      {textLed(1594, 206, 'FAST', +(on && c.fast))}
      {group(1630, 155, 85, 87, 'REVERB')}
      {textLed(1637, 164, 'BRIGHT', +(on && r.color === 1))}
      {textLed(1637, 173, 'DARK', +(on && r.color === 2))}
      {selector(1689, 171, ['ROOM', 'BOOTH', 'SPRING', 'STAGE', 'HALL', 'CATH'], on ? r.type : -1)}
      {t(1689, 205, 'VAR / CHORALE ▽')}
      {[
        [1695, 135],
        [1606, 224],
        [1695, 224],
      ].map(([x, y], i) => (
        <g key={x + '-' + y}>
          {t(x - 19, y - 3, 'ON')}
          {lamp(x - 19, y, +(on && [d, c, r][i].on))}
          {badge(
            x,
            y + 15,
            'GLOBAL ▽',
            29,
            on && [p.global.delay, p.global.compressor, p.global.reverb][i] ? '#dc7b20' : ruby,
            ink,
          )}
        </g>
      ))}
      <text transform="translate(1722 239) rotate(-90)" fill={ink} fontSize="4.4" letterSpacing=".5">
        HANDMADE IN SWEDEN BY CLAVIA DMI AB
      </text>
    </>
  )
}
// Deck artwork outside the OLEDs depends only on its section, routing and morph LEDs.
function printState(band: Band, p: Patch) {
  const common = [p.target, p.split, p.points, p.morphs, p.ranges]
  switch (band) {
    case 'performance':
      return JSON.stringify([p.rotor, p.morphs])
    case 'synth':
      return JSON.stringify([...common, p.synth, p.synthMenu, p.clock, p.kbSync])
    case 'organ':
      return JSON.stringify([...common, p.organ])
    case 'piano':
      return JSON.stringify([...common, p.on, p.parts, p.focus])
    case 'program':
      return JSON.stringify([
        p.slot,
        p.name,
        p.dirty,
        p.store,
        p.naming,
        p.list,
        p.menu,
        p.assign,
        p.morphs,
        p.transposing,
        p.transpose,
        p.clock,
        p.scene,
        p.split,
        p.points,
        p.focus,
        p.parts[p.focus].type,
        p.solo,
        p.organ.on,
        p.organ.focus,
        p.organ.parts[p.organ.focus].model,
      ])
    case 'effects':
      return JSON.stringify([
        p.effects,
        p.target,
        p.group,
        p.synth.group,
        p.global,
        p.morphs,
        ...(['mod1', 'mod2', 'delay', 'ampEq', 'compressor', 'reverb'] as const).map((k) =>
          settings(p, p.target, k),
        ),
      ])
  }
}
function Glass({ band, p, status, fault }: { band: Band } & LivePrint) {
  const part = p.parts[p.focus]
  const name = models[part.type]
  const title = 'Piano ' + 'AB'[p.focus] + ' · ' + types[part.type]
  const message =
    fault !== undefined
      ? types[fault] + ' error · fallback'
      : status.startsWith('Loading')
        ? 'LOADING · FALLBACK'
        : status.startsWith('Audio') || status.includes('unavailable')
          ? status
          : (part.type < 3 ? 'RECORDED' : 'SYNTHESIZED') + '  1/1'
  const d = displays.find((item) => item.section === band)
  if (!d) return null
  const program = band === 'program'
  const a = p.synth.parts[p.synth.focus]
  const fields: Record<string, Binding> = {}
  synthBindings(p, fields)
  const values = ['type', 'category', 'wave'].map((k) => fields['synth-oscillator-' + k].text)
  const top = location(p.slot) + ' ' + p.name
  const registration =
    'Organ ' + 'AB'[p.organ.focus] + ' · ' + organModels[p.organ.parts[p.organ.focus].model]
  const context =
    p.store === 'name'
      ? 'NAME ' + p.naming
      : p.store
        ? 'STORE → ' + location(p.slot)
        : p.menu === 'transpose'
          ? 'Transpose ' + p.transpose + ' st'
          : p.menu === 'clock'
            ? 'Clock ' + p.clock + ' BPM'
            : p.list
              ? 'Numeric list'
              : p.assign
                ? 'Morph ' + p.assign
                : p.menu === 'split'
                  ? 'Split · ' + (activePoints(p).length + 1) + ' zones'
                  : p.organ.on && p.menu !== 'model'
                    ? registration
                    : title
  const lines = program
    ? [
        top,
        context,
        context === registration ? 'Pno · ' + name : name,
        fault !== undefined ||
        status.startsWith('Audio') ||
        status.includes('unavailable') ||
        status.startsWith('Loading')
          ? message
          : 'Scene ' + (p.scene ? 'II' : 'I') + ' · ' + p.clock + ' BPM',
      ]
    : [
        'SYNTH ' + 'ABC'[p.synth.focus] + ' · ' + p.synthMenu,
        ...(p.synthMenu === 'Waveform'
          ? [waves[a.wave], categories[category(a.wave)] + ' · Analog', 'PITCH   CAT    WAVE']
          : values),
      ]
  const env = p.synthMenu === 'Filter ADR' ? a.filterEnv : p.synthMenu === 'Osc ADR' ? a.oscEnv : a.ampEnv
  return (
    <g
      id={band + '-oled'}
      role="img"
      aria-label={band + ' OLED, ' + lines.join(' ') + (program && p.dirty ? ' E' : '')}
      transform={'translate(' + d.x + ' ' + d.y + ')'}
    >
      {box(0, 0, d.w, d.h, '#090a0b', 0)}
      {box(1, 2, d.w - 2, d.h - 2, '#242627', 0)}
      <g className="pixels" fill="#8bc5db">
        {lines.map((line, i) => (
          <text
            key={i}
            x="4"
            y={12 + i * 11}
            fontSize={Math.min(i === 0 ? 8.2 : 7.5, (i === 0 ? 134 : 149) / line.length)}
          >
            {line}
          </text>
        ))}
        {program ? (
          <path d="M4 15h91" stroke="#8bc5db" strokeWidth=".6" />
        ) : (
          (p.synthMenu.endsWith('ADR') || p.synthMenu === 'Waveform') && (
            <path
              d={
                'M69 39L' +
                (70 + env.attack * 0.08) +
                ' 19L84 ' +
                (env.decay === 100 ? 19 : 38 - env.decay * 0.15) +
                'L' +
                (86 + env.release * 0.09) +
                ' 39'
              }
              fill="none"
              stroke="#9dd3e8"
              strokeWidth=".8"
            />
          )
        )}
      </g>
    </g>
  )
}
const drawings = {
  performance: Performance,
  organ: Organ,
  piano: Piano,
  program: Program,
  synth: Synth,
  effects: Effects,
}
export const Print = memo(
  function Print({ band, p, status, fault }: { band: Band } & LivePrint) {
    const Drawing = drawings[band]
    return (
      <g pointerEvents="none">
        <g aria-hidden="true">
          {band !== 'performance' && band !== 'program' && <Header p={p} band={band} />}
          {(band === 'synth' || band === 'organ' || band === 'piano') && <Layers p={p} band={band} />}
          <Drawing p={p} status={status} fault={fault} />
          {controls
            .filter((c) => c.band === band && c.ticks)
            .map((c) => (
              <Scale key={c.id} p={p} control={c} />
            ))}
        </g>
        <Glass p={p} status={status} fault={fault} band={band} />
        {band === 'program' && p.dirty && (
          <g transform="translate(887 109)">
            {box(0, 0, 8, 9, '#8bc5db', 1)}
            {t(4, 7, 'E', 7, dark)}
          </g>
        )}
      </g>
    )
  },
  (a, b) =>
    a.band === b.band &&
    a.status === b.status &&
    a.fault === b.fault &&
    printState(a.band, a.p) === printState(b.band, b.p),
)
