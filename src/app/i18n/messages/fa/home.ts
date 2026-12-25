/** fa `home`. */
const home = {
  srTitle: 'Coup Online: بازی کارت بلوف رایگان چند نفره آنلاین',
  tagline: 'بازی کارت بلوف، آنلاین با دوستان یا بات.',
  presenceOnline: '<fig>{count}</fig> آنلاین',
  presenceGames: '{count, plural, one {<fig>#</fig> بازی در حال اجرا} other {<fig>#</fig> بازی در حال اجرا}}',
  myStats: 'آمار من',

  playSection: 'بازی',
  nameLabel: 'نام شما',
  playVsBots: 'بازی در برابر بات',
  playVsBotsSub: 'شروع می‌شود · {count, plural, one {# رقیب} other {# رقیب}}',
  reformationAdds: "{reformation} دو جناح و {inquisitor} را اضافه می‌کند، که می‌تواند کارت یک رقیب را ببیند.",
  dealing: 'در حال توزیع…',
  quickPlay: 'بازی سریع',
  createRoom: 'ایجاد اتاق',
  joinRoom: 'پیوستن به اتاق',
  publicRoom: 'اتاق عمومی',
  publicRoomOn: 'در این صفحه فهرست شده است. هر کسی می‌تواند بپیوندد.',
  publicRoomOff: 'فقط کسانی که کد را دارند می‌توانند بپیوندد.',
  creating: 'در حال ایجاد…',
  createAndInvite: 'ایجاد و دعوت',
  codePlaceholder: 'کد',
  roomCode: 'کد اتاق',
  joining: 'در حال پیوستن…',
  join: 'پیوستن',

  learnTitle: 'آموزش بازی',
  learnSub: 'یک بازی راهنمایی شده، یک آموزش یا قوانین',

  openTables: 'میزهای باز',
  watchLive: 'تماشای زنده',
  browseAll: 'مشاهده همه',
  noPublicTables: 'در حال حاضر میز عمومی ندارد.',
  roomName: "{host}'s میز",
  roomPlayers: '<fig>{seats}</fig> بازیکنان',
  roomPlayersBetweenGames: '<fig>{seats}</fig> بازیکنان · در میان بازی‌ها',
  roomPlayersWatching: '<fig>{seats}</fig> بازیکنان · {watching} تماشاگر',
  roomFull: 'پر است',
  watch: 'تماشا',

  footer: '{min}–{max} بازیکنان · رایگان · بدون ثبت‌نام',
  source: 'منبع',
  sourceLabel: 'مشاهده منبع در GitHub',

  defaultSpectatorName: 'تماشاگر',
  defaultPlayerName: 'بازیکن',

  guidedGame: 'بازی راهنمایی شده',
  guidedGameSub: 'شما در برابر یک بات ملایم. یک مربی به شما نشان می‌دهد چه چیز را انجام دهید.',
  tutorial: 'آموزش را بگیرید',
  tutorialSub: '{count, plural, one {# درس کوتاه} other {# درس کوتاه}}. شما هر حرکت را روی یک میز کوچک امتحان می‌کنید.',
  rules: 'قوانین را بخوانید',
  rulesSub: 'شخصیت‌ها، اقدامات، چالش‌ها و مسدودسازی‌ها. Reformation هم.',
  practiceFoot: 'بات‌های بیشتر، قوانین دیگر، یا بدون مربی',
  practiceSetup: 'تنظیمات تمرین',

  installTitle: 'نصب Coup',
  installBody: 'سریع‌تر باز می‌شود و ذخیره‌های بازی روی Wi-Fi ضعیف بارگذاری می‌شوند.',
  install: 'نصب',
  installDismiss: 'بستن پیام نصب',
} satisfies Record<string, string>;

export default home;
