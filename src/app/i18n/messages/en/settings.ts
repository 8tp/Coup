/** The Settings modal (`components/settings/SettingsModal.tsx`). */
const settings = {
  title: 'Settings',
  soundEffects: 'Sound effects',
  music: 'Music',
  musicVolume: 'Music volume',
  musicVolumeBalanced: 'Balanced',
  /** `{db}` arrives signed and formatted, for example "+3" or "-6". */
  musicVolumeDb: '{db} dB',
  haptics: 'Haptic feedback',
  reducedMotion: 'Reduced animation',
  textSize: 'Text size',
  textSizeNormal: 'Normal',
  textSizeLarge: 'Large',
  textSizeXl: 'Extra large',
  language: 'Language',
  languageAuto: 'Match my device',
  languageInProgress: 'Translation in progress',
  learning: 'Learning',
  tutorial: 'New player tutorial',
  coachedBots: 'Coached · {count, plural, one {# bot} other {# bots}}',
  help: 'Help and feedback',
  feedbackOpen: 'Report a bug or idea',
  githubIssue: 'Open a GitHub issue',

  // ── Table hints ──
  tableHints: 'Table hints',
  // One line under the switch: what it turns on.
  tableHintsHelp: 'Marks honest claims and bluffs, explains why you lost a card, and shows the latest event on phones.',

  // ── Resource packs ──
  resourcePacks: 'Resource packs',
  resourcePacksHelp: 'Packs override card art, backgrounds, SFX and music. Higher in the list wins.',
  removePack: 'Remove pack',
  addPack: 'Add pack (.zip)',
  packLoaded: 'loaded',
  packLoading: 'loading',
  moveUp: 'Move up',
  moveDown: 'Move down',
  packEnabled: 'enabled',
  packDisabled: 'disabled',
} satisfies Record<string, string>;

export default settings;
