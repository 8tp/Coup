import type { ActionType, Character, Faction, GameMode, TurnPhase } from '@/shared/types';

const glossary = {
  'character.Duke': 'بزرگ زاده',
  'character.Assassin': 'آدمکش',
  'character.Captain': 'فرمانده',
  'character.Ambassador': 'سفیر',
  'character.Contessa': 'شاه دخت',
  'character.Inquisitor': 'بازپرس',

  'action.Income': 'درآمد',
  'action.ForeignAid': 'کمک خارجی',
  'action.Coup': 'کودتا',
  'action.Tax': 'مالیات',
  'action.Assassinate': 'ترور',
  'action.Steal': 'سرقت',
  'action.Exchange': 'مبادله',
  'action.Convert': 'تبدیل',
  'action.Embezzle': 'اختلاس',
  'action.Examine': 'بررسی',

  'mode.Classic': 'کلاسیک',
  'mode.Reformation': 'اصلاحات',

  'faction.Loyalist': 'وفادار',
  'faction.Reformist': 'اصلاح‌طلب',

  'phase.AwaitingAction': 'انتخاب اقدام',
  'phase.AwaitingActionChallenge': 'پنجره چالش',
  'phase.AwaitingBlock': 'پنجره مسدودسازی',
  'phase.AwaitingBlockChallenge': 'پنجره چالش مسدودسازی',
  'phase.AwaitingInfluenceLoss': 'از دست دادن کارت',
  'phase.AwaitingExchange': 'مبادله',
  'phase.AwaitingExamineSelection': 'انتخاب کارت برای نمایش',
  'phase.AwaitingExamineDecision': 'بررسی',
  'phase.ActionResolved': 'حل شده',
  'phase.GameOver': 'پایان بازی',

  // Terms with no enum of their own (rules, tutorial, coach).
  'term.influence': 'نفوذ',
  'term.card': 'کارت',
  'term.claim': 'ادعا',
  'term.bluff': 'بلوف',
  'term.challenge': 'چالش',
  'term.block': 'مسدودسازی',
  'term.coin': '{count, plural, one {# سکه} other {# سکه}}',
  'term.reserve': 'ذخیره خزانه',
  'term.faction': 'جناح',
} satisfies Record<
  | `character.${Character}`
  | `action.${ActionType}`
  | `faction.${Faction}`
  | `mode.${GameMode}`
  | `phase.${TurnPhase}`,
  string
> & Record<string, string>;

export default glossary;
