/**
 * Controls the specs exclude. They move or press, change nothing and are listed
 * here, in the credits panel and in the binding audit.
 */
export const UNSUPPORTED: Readonly<Record<string, string>> = {
  'morph-aftertouch': 'Aftertouch morph source: browser keyboards have no aftertouch',
  'preset-organ': 'Organ preset library',
  'preset-piano': 'Piano preset library',
  'preset-synth': 'Synth preset library',
  'section-edit': 'Section Edit and Layer Init',
  'monitor-copy': 'Monitor, Copy and Paste',
  'organ-preset': 'Drawbar Preset/Live modes and drawbar sync',
  'fx-delay-effect': 'Delay feedback effects',
}

/** Functional controls with a documented limit. */
export const LIMITED: Readonly<Record<string, string>> = {
  'synth-mode': 'Locked to Analog: Samples mode and Extern are not offered',
}
