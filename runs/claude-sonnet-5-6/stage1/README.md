# Stage 4 73 — browser study, Phase 1

The complete panel surface with a playable 73-key bed and one grand piano voice. Only keys and sustain
make sound; every panel control is decorative.

```sh
pnpm install
pnpm dev          # or: pnpm build && pnpm preview
pnpm test && pnpm typecheck && pnpm lint && pnpm build
```

Play with pointer or touch, Web MIDI (velocity and CC64), or the computer keyboard: `A`–`'` notes,
`Z`/`X` octave, `C`/`V` velocity, `Space` sustain.

- `IMPLEMENTATION_PLAN.md` — plan and hard gates
- `evidence/stage1-visual-audit.md` — measurements and known deviations
- `scripts/build-samples.mjs` — how the bundled samples were cut (needs the sample pack and ffmpeg)
- `scripts/browser-check.mjs` — real-browser layout, input and audio check

Grand piano: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0.
