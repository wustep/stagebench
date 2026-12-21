# Stage 4 73 — browser study, Phase 2

The complete panel surface with a playable 73-key bed, a working Piano section (six types, two layers)
and working Layer Effects (six units per layer, a shared Rotary) and Master Level. Organ, Synth and
Program controls are decorative.

```sh
pnpm install
pnpm dev          # or: pnpm build && pnpm preview
pnpm test && pnpm typecheck && pnpm lint && pnpm build
```

## Playing

Pointer or touch, Web MIDI (velocity, CC64, pitch bend) or the computer keyboard: `A`–`'` notes,
`Z`/`X` octave, `C`/`V` velocity, `Space` sustain.

## Second functions (the ▽ legends)

Shift-click a control, or press a Shift button and then the control.

| Control | Shift function |
| --- | --- |
| Piano layer A / B | SUSTPED / PSTICK |
| Effect focus piano | Group mode |
| Delay, Compressor, Reverb ON | Global mode |
| Delay filter | Ping pong |
| Compressor amount | Fast release (Shift+Enter or Shift-click) |
| Transpose | Panic |

A layer button switches its layer on, focuses it, or — if it already has focus — switches it off.

## Where things are

- `IMPLEMENTATION_PLAN.md` — plan, hard gates, signal graph, provenance, deviations
- `IMPLEMENTATION_DETAILS.json` — every bundled audio file and its source
- `evidence/stage2-visual-audit.md` — captures and known deviations
- `scripts/build-samples.mjs` — how the sample sets were cut (needs the sample pack and ffmpeg)
- `scripts/browser-check.mjs`, `scripts/stress-check.mjs` — real-browser checks
- `scripts/visual-regression.mjs` — pixel comparison with the Phase 1 captures

## Credits

Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0). Wurlitzer EP200 and Yamaha CP80 samples by
Greg Sullivan (CC BY 3.0). Upright Piano KW by Gonzalo and Roberto, FreePats (CC0). Rhodes Mark I
samples by Jeff Learman (CC0).
