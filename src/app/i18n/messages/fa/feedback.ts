/** fa `feedback`. */
const feedback = {
  title: 'ارسال بازخورد',
  kindLabel: 'نوع یادداشت',
  'kind.bug': 'خطا',
  'kind.idea': 'ایده',
  'kind.other': 'سایر',
  'placeholder.bug': 'بگویید چه اتفاقی افتاد و چه انتظاری داشتید.',
  'placeholder.idea': 'بگویید چه چیزی را تغییر یا اضافه می‌کنید.',
  'placeholder.other': 'هر چیزی را بگویید.',
  noteLabel: 'یادداشت شما',
  privacy: 'بدون نام یا کد اتاق شما ارسال می‌شود.',
  send: 'ارسال',
  sending: 'در حال ارسال',
  retry: 'دوباره تلاش کنید',
  sent: 'ارسال شد. از یادداشت متشکریم.',
  sentDetail: 'مستقیما به توسعه‌دهنده می‌رود.',
  writeAnother: 'نوشتن یکی دیگر',
  githubInstead: 'باز کردن بلاغ GitHub',
  'error.invalid': 'نمی‌توان این یادداشت را ارسال کرد. دوباره تلاش کنید.',
  'error.empty': 'ابتدا چند کلمه بنویسید.',
  'error.too_long': 'کمتر از {max} کاراکتر نگه دارید.',
  'error.rate_limited': 'چند یادداشت ارسال کرده‌اید. چند دقیقه بعد دوباره تلاش کنید.',
  'error.busy': 'در حال حاضر یادداشت‌های زیادی در حال ارسال است. چند دقیقه بعد دوباره تلاش کنید.',
  'error.server_error': 'ارسال نشد. اتصال خود را بررسی کنید و دوباره تلاش کنید.',
} satisfies Record<`kind.${string}` | `placeholder.${string}` | `error.${string}`, string> & Record<string, string>;

export default feedback;
