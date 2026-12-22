/**
 * What the panel prints but this instrument leaves out. The status bar lists all of it, and a test holds the
 * first list against the controls that have no binding, so nothing can be silently dead.
 */
export const UNSUPPORTED_CONTROLS: Readonly<Record<string, string>> = {
  'organ.preset': 'the Organ PRESET and SYNC button (the drawbars are always live)',
  'program.morph-aftertouch': 'aftertouch (A.T.) as a morph source',
  'program.preset-organ': 'the Preset Library', 'program.preset-piano': 'the Preset Library', 'program.preset-synth': 'the Preset Library',
  'program.section-edit': 'Section Edit and Layer Init',
  'program.monitor-copy': 'Monitor, Copy and Paste',
  'synth.mode': 'the Synth Samples and Extern modes',
  'effects.delay-effect': 'Delay feedback effects and Analog mode',
}
/** Second functions and settings of controls that otherwise work. */
export const UNSUPPORTED_FUNCTIONS: readonly string[] = [
  'effect Variations and Reverb Chorale', 'Mod 1 pedal mode', 'Rotary close mic and stop angle',
  'pedal noise and half-pedaling', 'soft and sostenuto pedals', 'piano size and Info view', 'the Piano list view',
  'the System, Sound, Organize, Aux KB, Output, Pedal, MIDI and Extern menus under Shift + the Program buttons', 'Num Pad',
  'program category sorting and more than one bank', 'the external keyboard and Extern section', 'organ swell pedal and tonewheel modes',
  'SOLO on the section buttons', 'ALL FX OFF', 'scene pedal and pedal tap tempo', 'external MIDI clock',
  'arpeggiator patterns', 'KB Hold Exclude', 'LFO, Filter and Arpeggiator Group', 'synth layer panning', 'vibrato from pedal or aftertouch', 'pitch stick range',
]
export const unsupportedText = () => [...new Set(Object.values(UNSUPPORTED_CONTROLS)), ...UNSUPPORTED_FUNCTIONS].join('; ')
