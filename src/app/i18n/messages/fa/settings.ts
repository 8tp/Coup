/** fa `settings`. */
const settings = {
  title: 'تنظیمات',
  soundEffects: 'افکت‌های صوتی',
  music: 'موسیقی',
  musicVolume: 'حجم موسیقی',
  musicVolumeBalanced: 'متوازن',
  /** `{db}` arrives signed and formatted, for example "+3" or "-6". */
  musicVolumeDb: '{db} dB',
  haptics: 'لرزش',
  reducedMotion: 'کاهش حرکات',
  textSize: 'اندازه متن',
  textSizeNormal: 'عادی',
  textSizeLarge: 'بزرگ',
  textSizeXl: 'بسیار بزرگ',
  language: 'زبان',
  languageAuto: 'زبان دستگاه',
  languageInProgress: 'ترجمه در حال تکمیل',
  learning: 'یادگیری',
  tutorial: 'آموزش برای بازیکنان تازه',
  coachedBots: 'با مربی · {count, plural, one {# بات} other {# بات}}',
  help: 'کمک و بازخورد',
  feedbackOpen: 'گزارش خطا یا ارائه ایده',
  githubIssue: 'بازکردن GitHub Issues',

  // ── Table hints ──
  tableHints: 'نکات میز',
  // One line under the switch: what it turns on.
  tableHintsHelp: 'ادعاهای صادق و بلوف را علامت‌گذاری می‌کند، دلیل از دست دادن کارت را توضیح می‌دهد و آخرین رخداد را روی تلفن نمایش می‌دهد.',

  // ── Resource packs ──
  resourcePacks: 'بسته‌های منبع',
  resourcePacksHelp: 'بسته‌ها عکس کارت، پس‌زمینه‌ها، صداها و موسیقی را override می‌کنند. بالاتر در لیست اولویت دارد.',
  removePack: 'حذف بسته',
  addPack: 'افزودن بسته (.zip)',
  packLoaded: 'بارگذاری شده',
  packLoading: 'در حال بارگذاری',
  moveUp: 'بالا',
  moveDown: 'پایین',
  packEnabled: 'فعال',
  packDisabled: 'غیرفعال',
} satisfies Record<string, string>;

export default settings;
