import { memo } from 'react'
import { CHASSIS } from '../hardware/types'
import { SPLIT_NAMES } from '../state/keyboard'
import { useControlValue } from './hooks'

const { width: W, height: H } = CHASSIS
/** Rear sockets and stand brackets that peek over the top edge: [centre x, half width]. */
const SOCKETS = [[292, 34], [575, 52], [1440, 26], [1580, 26], [1830, 26], [1960, 26], [2150, 26], [2280, 26], [2415, 26], [3100, 30], [3640, 30], [3905, 30], [4508, 30], [5760, 34], [6060, 30], [7270, 28], [8455, 50], [8720, 32]] as const
const BRACKETS = [2648, 6116] as const
/** Lamps along the front edge, one per key a split can sit at. */
const SPLIT_LAMPS = [[1235, 1458], [1830, 1458], [2622, 1457], [3218, 1457], [4010, 1455], [4605, 1454], [5402, 1453], [5996, 1452], [6790, 1451], [7386, 1449], [8181, 1448]] as const
function SplitLamp({ at }: { at: number }) {
  const state = useControlValue(`lamp.split-key-${at}`)
  const [x, y] = SPLIT_LAMPS[at]!
  return <circle className="split-lamp" data-split-key={SPLIT_NAMES[at]} data-on={state > 0} data-blink={state === 2 || undefined} cx={x} cy={y} r={10.5} stroke="#26080b" strokeWidth={3} />
}
const JACKS: ReadonlyArray<readonly [number, number, ...string[]]> = [
  [1222, 244, 'MONITOR', 'IN'], [1348, 244, 'HEADPHONES'], [1478, 244, 'OUT 1'], [1619, 244, 'OUT 2'], [1757, 244, 'OUT 3'], [1896, 244, 'OUT 4'],
  [2034, 244, 'CONTROL', 'PEDAL'], [2172, 244, 'ORGAN', 'SWELL'], [2310, 243, 'SUSTAIN', 'PEDAL'], [2471, 243, 'TRIPLE', 'PEDAL'],
  [3267, 242, 'MIDI IN'], [3444, 242, 'MIDI OUT'], [3610, 242, 'ROTOR PEDAL'], [3749, 241, 'USB'], [3887, 241, 'FOOT SWITCH'],
  [5547, 239, 'AC IN'], [5938, 238, 'POWER ON/OFF'],
]

/** The single continuous body: end cheeks, top rail, deck, front lip and the well the keys sit in. */
export const Chassis = memo(function Chassis() {
  return (
    <svg className="chassis" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="deck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a1c27" /><stop offset="0.03" stopColor="#8d2430" /><stop offset="0.06" stopColor="#ad5a60" />
          <stop offset="0.09" stopColor="#8d2a35" /><stop offset="0.16" stopColor="#862731" /><stop offset="0.6" stopColor="#74202a" />
          <stop offset="0.88" stopColor="#6d1c25" /><stop offset="0.93" stopColor="#681c25" /><stop offset="0.965" stopColor="#4b0e16" />
          <stop offset="0.985" stopColor="#5d1c24" /><stop offset="1" stopColor="#2c070b" />
        </linearGradient>
        <linearGradient id="cheek" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3d080e" /><stop offset="0.14" stopColor="#6b111b" /><stop offset="0.55" stopColor="#79151f" /><stop offset="1" stopColor="#4d0b12" />
        </linearGradient>
        <linearGradient id="cheek-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.15" /><stop offset="0.035" stopColor="#ffb9b9" stopOpacity="0.22" />
          <stop offset="0.07" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id="under-lip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.85" /><stop offset="1" stopColor="#000" stopOpacity="0" />
        </linearGradient>
        <pattern id="grain" width="46" height="640" patternUnits="userSpaceOnUse">
          <path d="M8 0q5 160 0 320t0 320M22 0q-6 200 1 380t-1 260M37 0q4 120-1 300t1 340" stroke="#2f0509" strokeOpacity="0.35" strokeWidth="3" fill="none" />
        </pattern>
      </defs>
      {BRACKETS.map((x) => (
        <g key={x}>
          <path d={`M${x} 96L${x + 28} 8q3-8 12-8H${x + 178}q8 0 13 6L${x + 218} 30L${x + 244} 96z`} fill="#3b3d3f" />
          <circle cx={x + 86} cy={46} r={25} fill="#111" />
        </g>
      ))}
      {SOCKETS.map(([x, half]) => <rect key={x} x={x - half} y={64} width={half * 2} height={40} rx={14} fill="#26292a" />)}
      <path id="body" d={`M0 170Q0 72 98 72H${W - 98}Q${W} 72 ${W} 170V${H - 80}Q${W} ${H} ${W - 80} ${H}H${W - 130}L${W - 170} ${H - 20}H170L130 ${H}H80Q0 ${H} 0 ${H - 80}z`} fill="#5a0c13" />
      <path d={`M150 72H${W - 150}V1572H150z`} fill="url(#deck)" />
      {[0, W - 150].map((x) => {
        const outer = x === 0
        const d = outer
          ? `M0 170Q0 72 98 72H150V${H - 6}L130 ${H}H80Q0 ${H} 0 ${H - 80}z`
          : `M${W} 170Q${W} 72 ${W - 98} 72H${x}V${H - 6}L${W - 130} ${H}H${W - 80}Q${W} ${H} ${W} ${H - 80}z`
        return (
          <g key={x}>
            <path d={d} fill="url(#cheek)" /><path d={d} fill="url(#grain)" /><path d={d} fill="url(#cheek-shade)" />
          </g>
        )
      })}
      <path d={`M150 206V1480M${W - 150} 206V1480`} stroke="#2c070b" strokeWidth={6} />
      {/* Inner cheek blocks either side of the keys, then the dark key well. */}
      <path d={`M150 1560H267V2832H150zM${W - 261} 1560H${W - 150}V2832H${W - 261}z`} fill="#67131c" />
      <path d={`M150 1560H267V2832H150zM${W - 261} 1560H${W - 150}V2832H${W - 261}z`} fill="url(#grain)" />
      <path d={`M150 1572H${W - 150}V1640H150z`} fill="url(#under-lip)" />
      <path d={`M260 1572H${W - 254}V2834H${W - 150}V2886H150V2834H260z`} fill="#0a0a0b" />
      {JACKS.map(([x, y, ...lines]) => lines.map((line, i) => (
        <text key={line + x} className="print legend white" x={x} y={y + 9 + i * 21} fontSize={25} textAnchor="middle">{line}</text>
      )))}
      <path d="M1532 244h36M1809 244h36" stroke="#e9eaee" strokeWidth={3} />
      {SPLIT_LAMPS.map(([x], at) => <SplitLamp key={x} at={at} />)}
    </svg>
  )
})
