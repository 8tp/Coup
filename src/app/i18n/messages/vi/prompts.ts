import type { NamespaceTranslation } from '../../schema';

/** vi `prompts`. */
const prompts: NamespaceTranslation<'prompts'> = {
  // ── Buttons ──
  challenge: 'Thách thức',
  pass: 'Bỏ qua',
  blockWith: 'Chặn bằng {character}',
  dontBlock: 'Không chặn',
  bluffHint: 'Thách thức nếu bạn nghĩ họ đang bịp. Nếu họ không bịp, bạn mất một lá.',

  // ── Challenge window ──
  declaredBlock: '<b>{blocker}</b> sẽ chặn bằng {character} nếu {action} được tiến hành.',
  youClaimed: 'Bạn tuyên bố có <c>{character}</c> để {action}',
  youClaimedOn: 'Bạn tuyên bố có <c>{character}</c> để {action} <b>{target}</b>',
  youClaimedNo: 'Bạn tuyên bố <c>không có {character}</c> để {action}',
  waitingChallenge: '{count, plural, =0 {Đang chờ người chơi thách thức hoặc bỏ qua.} other {Đang chờ {names} thách thức hoặc bỏ qua.}}',
  youWillBlock: 'Bạn sẽ chặn bằng <c>{character}</c> nếu {action} được tiến hành.',
  waitingFor: '{count, plural, =0 {Đang chờ người chơi.} other {Đang chờ {names}.}}',
  passedCanBlock: 'Bạn đã bỏ qua lượt thách thức. Bạn vẫn có thể chặn.',
  passedWaiting: '{count, plural, =0 {Bạn đã bỏ qua. Đang chờ người chơi.} other {Bạn đã bỏ qua. Đang chờ {names}.}}',
  claim: '{actor} tuyên bố có {character} để {action}',
  claimOn: '{actor} tuyên bố có {character} để {action} {target}',
  claimStealFrom: '{actor} tuyên bố có {character} để {action} của {target}',
  claimAtYou: '{actor} tuyên bố có {character} để {action} bạn',
  claimStealFromYou: '{actor} tuyên bố có {character} để {action} của bạn',
  claimNo: '{actor} tuyên bố không có {character} để {action}',
  embezzleHint: 'Thách thức nếu bạn nghĩ họ có {character}. Nếu họ không có, bạn mất một lá.',
  'blockHint.Assassinate': '{count, plural, =1 {Chặn bằng {who} hoặc mất một lá. Bạn được tuyên bố có {who} dù không giữ lá đó.} other {Chặn bằng {who} hoặc mất một lá. Bạn được tuyên bố có một trong hai dù không giữ lá nào.}}',
  'blockHint.Steal': '{count, plural, =1 {Chặn bằng {who} để giữ xu. Bạn được tuyên bố có {who} dù không giữ lá đó.} other {Chặn bằng {who} để giữ xu. Bạn được tuyên bố có một trong hai dù không giữ lá nào.}}',
  'blockHint.other': '{count, plural, =1 {Chặn bằng {who} để ngăn hành động này. Bạn được tuyên bố có {who} dù không giữ lá đó.} other {Chặn bằng {who} để ngăn hành động này. Bạn được tuyên bố có một trong hai dù không giữ lá nào.}}',

  // ── Block window ──
  yourActionUnless: '{action} của bạn sẽ diễn ra trừ khi <b>{target}</b> chặn.',
  yourActionUnlessAnyone: '{action} của bạn sẽ diễn ra trừ khi có người chặn.',
  usesOn: '<b>{actor}</b> dùng {action} lên <b>{target}</b>.',
  waitingTarget: 'Đang chờ <b>{target}</b> chặn hoặc cho qua.',
  sameFactionForeignAid: 'Bạn không thể chặn {action} của <b>{actor}</b>. Hai bạn cùng phe, và cả hai phe vẫn còn trong ván.',
  blockPassed: 'Bạn đã bỏ qua.',
  blockPassedWaiting: 'Bạn đã bỏ qua. Đang chờ {names}.',
  assassinating: '{actor} đang ám sát bạn',
  assassinatingHint: 'Chặn bằng {character} hoặc mất một lá. Bạn được tuyên bố có {character} dù không giữ lá đó.',
  stealing: '{actor} đang cướp {count, plural, other {# xu của bạn}}',
  stealingHint: 'Chặn bằng {blockers} để giữ {count, plural, other {# xu}}. Bạn được tuyên bố có một trong hai dù không giữ lá nào.',
  foreignAid: '{actor} đang nhận {action} (+{count, plural, other {# xu}})',
  foreignAidHint: 'Tuyên bố có {character} để không cho họ lấy {count, plural, other {# xu}}. Bạn được tuyên bố có {character} dù không giữ lá đó.',
  uses: '{actor} dùng {action}',
  canBlock: 'Bạn có thể chặn.',

  // ── Block challenge window ──
  youClaimedBlock: 'Bạn tuyên bố có <c>{character}</c> để chặn.',
  acceptedWaiting: '{count, plural, =0 {Bạn chấp nhận lượt chặn. Đang chờ người chơi.} other {Bạn chấp nhận lượt chặn. Đang chờ {names}.}}',
  blockClaim: '{blocker} tuyên bố có <c>{character}</c> để chặn {action}',
  blockClaimPlain: '{blocker} tuyên bố có <c>{character}</c> để chặn',

  // ── Losing a card ──
  'loss.coup': 'Bạn bị Đảo chính',
  'loss.assassination': 'Bạn bị ám sát',
  'loss.challenge_lost': 'Bạn thua lượt thách thức',
  'loss.challenge_failed_defense': 'Bạn bị lộ bịp',
  'loss.embezzle_failed': 'Bạn bị phát hiện có {character}',
  'loss.default': 'Chọn lá bài sẽ mất',
  tapToLose: 'Chạm vào một lá để bỏ nó. Lá đó sẽ lật ngửa.',
  mustChoose: '<b>{name}</b> phải chọn một lá để mất.',
  'lossWatch.coup': 'Đảo chính',
  'lossWatch.assassination': 'Ám sát',
  'lossWatch.challenge_lost': 'Thua thách thức',
  'lossWatch.challenge_failed_defense': 'Lộ bịp',
  'lossWatch.embezzle_failed': 'Biển thủ thất bại',
  'lossWatch.default': 'Phải mất một lá',

  // ── Exchange ──
  exchangeInProgress: 'Đang đổi bài',
  // Vietnamese puts the action first: "Đổi bài · Đại sứ".
  exchangeTitle: '{action} · {character}',
  exchangeHint: 'Chạm {count, plural, other {# lá}} để giữ. Số còn lại trả về chồng bài.',
  keepSelected: 'Giữ các lá đã chọn ({selected}/{total})',

  // ── Examine ──
  examinedCard: 'Lá bài của {name}',
  forceSwapHint: 'Buộc đổi sẽ đưa lá này vào chồng bài và họ rút một lá mới.',
  examineReturn: 'Trả lại',
  forceSwap: 'Buộc đổi',
  showTo: 'Chọn một lá cho {name} xem',
  showToInquisitor: 'Chọn một lá cho {character} xem',
  showHint: 'Chỉ người tra xét thấy lá này. Họ có thể trả lại, hoặc buộc bạn đổi lấy một lá mới.',

  // ── Challenge reveal ──
  'reveal.skip': 'Bỏ qua phần lật bài',
  'reveal.newCard': 'Lá ảnh hưởng mới đang úp',
  'reveal.showsAllNo': '{name} lật mọi lá và <c>không có {character}</c>',
  'reveal.reveals': '{name} lật ra <c>{character}</c>',
  'reveal.doesNotHave': '{name} không có <c>{character}</c>',
  'reveal.challengeFails': 'Thách thức thất bại',
  'reveal.caught': 'Lộ bịp',
  'reveal.mustLose': '{name} phải mất một lá',
  'reveal.swap': '{count, plural, =1 {Lá vừa lật được trộn lại vào chồng bài, rồi rút một lá thay thế.} other {Các lá vừa lật được trộn lại vào chồng bài, rồi rút các lá thay thế.}}',

  // ── Table hints ──
  'risk.both': 'Bạn có 2 lá. Thách thức sai hoặc bị lộ khi bịp {character} sẽ mất cả hai: một lá vì sai lầm, một lá vì ám sát.',
  'risk.challenge': 'Bạn có 2 lá. Thách thức sai sẽ mất cả hai: một lá vì thách thức, một lá vì ám sát.',
  'risk.block': 'Bạn có 2 lá. Bị lộ khi bịp {character} sẽ mất cả hai: một lá vì bịp, một lá vì ám sát.',
  'why.coup': '{by} phát động Đảo chính nhắm vào bạn. Không thể chặn hay thách thức Đảo chính.',
  'why.assassination': '{by} đã ám sát bạn và lượt ám sát không bị chặn.',
  'why.wrongChallenge': 'Bạn thách thức lời tuyên bố có {character} của {other}, và họ có thật. Thách thức sai mất một lá.',
  'why.wrongBlockChallenge': 'Bạn thách thức lượt chặn bằng {character} của {other}, và họ có thật. Thách thức sai mất một lá.',
  'why.claimBluff': 'Bạn tuyên bố có {character} dù không có, và {by} đã thách thức. Bị lộ bịp mất một lá.',
  'why.blockBluff': 'Bạn chặn bằng {character} dù không có, và {by} đã thách thức. Bị lộ bịp mất một lá.',
  'why.embezzleWrongChallenge': 'Bạn thách thức lời tuyên bố không có {character} của {other}, và họ không có thật. Thách thức sai mất một lá.',
  'why.embezzleCaught': 'Bạn tuyên bố không có {character} dù đang có, và {by} đã thách thức. Bị lộ bịp mất một lá.',
  'why.bothWrongChallenge': 'Mất 2 lá trong một lượt. Một lá vì bạn thách thức lời tuyên bố có {character} của {other}, và họ có thật. Một lá vì lượt ám sát, do thách thức sai không chặn được nó.',
  'why.bothCaughtBlock': 'Mất 2 lá trong một lượt. Một lá vì {by} lật tẩy cú bịp {character} của bạn. Một lá vì lượt ám sát của {assassin}, do cú bịp bị lộ không chặn được nó.',
};

export default prompts;
