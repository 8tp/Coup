/** fa `common`. */
const common = {
  done: 'انجام',
  close: 'بستن',
  cancel: 'لغو',
  back: 'بازگشت',
  /** Label of the gear button that opens the Settings modal (home, lobby). */
  settings: 'تنظیمات',
  /** Screen-reader name for a dialog that has no visible title. */
  dialog: 'گفتگو',
  /** A short duration next to a timer or slider, for example "15s". Keep it short. */
  secondsShort: '{seconds}s',
  /** Screen-reader text for a countdown. */
  secondsRemaining: '{seconds, plural, one {# ثانیه باقی مانده} other {# ثانیه باقی مانده}}',
} satisfies Record<string, string>;

export default common;
