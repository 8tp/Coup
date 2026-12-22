# CLAUDE.md -- AI Assistant Context for Coup Online

This file provides context to help AI assistants (like Claude Code) work effectively on this codebase.

---

## Project Overview

Coup Online is a real-time multiplayer web adaptation of the card game Coup (2-6 players). Players bluff, challenge, and block to eliminate opponents' influences. The project is a full-stack TypeScript application with a server-authoritative architecture.

**Stack:** Next.js 16 (App Router) + Express + Socket.io + Zustand + Tailwind CSS + Vitest

---

## Running the Project

```bash
# Install dependencies
npm install

# Start the development server (Express + Next.js + Socket.io, all in one process)
npm run dev

# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Production build
npm run build

# Start the built server, check that it answers, stop it (also a CI step)
npm run smoke

# Start production server
npm start
```

The dev server runs at `http://localhost:3000`. To test multiplayer, open multiple browser tabs.

---

## Key Architecture Decisions

### Server-Authoritative

All game logic runs on the server. Clients send intents (`game:action`, `game:challenge`, etc.) and receive filtered state. The client never computes game outcomes. This prevents cheating and ensures consistency.

### Engine Is Pure Logic

The `src/engine/` directory contains the core game rules with **no I/O, no timers, no Socket.io**. The `ActionResolver` is essentially a pure function: given the current game state and a player action, it returns a `ResolverResult` containing:

- `newPhase` -- the next turn phase
- Updated pending action/block/challenge/exchange/influence-loss state
- `sideEffects[]` -- a list of effects to apply (give coins, reveal card, advance turn, set timer, log, etc.)

The `GameEngine` orchestrates: it calls the resolver, then applies side effects to the mutable `Game` object. This separation makes the rules easy to test without mocking timers or sockets.

### State Serialization

The server holds full `GameState` (including the deck and all hidden cards). Before sending to a client, `StateSerializer.serializeForPlayer()` filters it into `ClientGameState`:

- Opponents' unrevealed cards become `{ character: null, revealed: false }`
- The deck array becomes just a count (`deckCount`)
- Exchange state is only sent to the player who is exchanging

### State Machine Phase Flow

The turn progresses through these phases (defined in `TurnPhase` enum):

1. `AwaitingAction` -- current player picks an action
2. `AwaitingActionChallenge` -- other players may challenge the claim
3. `AwaitingBlock` -- eligible players may block
4. `AwaitingBlockChallenge` -- original actor may challenge the block
5. `AwaitingInfluenceLoss` -- a player must choose a card to reveal
6. `AwaitingExchange` -- Ambassador/Inquisitor player picks cards to keep
7. `AwaitingExamineDecision` -- Inquisitor player decides to return or force-swap examined card (Reformation only)
8. `ActionResolved` -- turn ends, advance to next player
9. `GameOver` -- winner determined

Not every turn visits every phase. Income resolves immediately. Coup skips to InfluenceLoss. The `ActionResolver` determines the path.

---

## Important File Locations

| File | Purpose |
|------|---------|
| `src/shared/types.ts` | All TypeScript types: GameState, ClientGameState, enums, interfaces |
| `src/shared/constants.ts` | Game constants (costs, timers, player limits) and action definitions |
| `src/shared/protocol.ts` | Socket.io event type contracts (client-to-server and server-to-client) |
| `src/engine/GameEngine.ts` | Orchestrator: connects resolver results to game state mutations |
| `src/engine/ActionResolver.ts` | Pure state machine: all game rule logic and phase transitions |
| `src/engine/Game.ts` | Game model: players, deck, turn order, treasury, action log |
| `src/engine/Player.ts` | Player model: influences, coins, hasCharacter, revealInfluence |
| `src/engine/Deck.ts` | Card deck: shuffle (Fisher-Yates), draw, return, reset |
| `src/engine/BotBrain.ts` | Pure AI decision logic: personality-parameterized action/challenge/block choices with card counting, bluff persistence, and deck memory |
| `src/server/RoomManager.ts` | Room lifecycle: create, join, rejoin, leave, cleanup (24h TTL), chat storage, rematch reset, bot management |
| `src/server/SocketHandler.ts` | Socket.io event routing: validates context, delegates to engine |
| `src/server/StateSerializer.ts` | Per-player state filtering before sending to clients |
| `src/server/WinnerPredictions.ts` | Knocked-out players' one pick for who wins (`game:predict_winner`): validation and per-room storage. Private until game over (`StateSerializer`), cleared on rematch |
| `src/server/feedback.ts` | In-game feedback: validation and sanitizing, per-connection and global rate limits, PII-free context, `[feedback] {json}` log line |
| `src/server/storage/PostgresFeedbackStorage.ts` | `coup_feedback` table (only when `DATABASE_URL` is set); `listRecent` backs `npm run feedback` |
| `src/shared/feedbackTypes.ts` | Feedback kinds, client/room context, record and ack types |
| `src/app/components/feedback/FeedbackForm.tsx` | Feedback form (Bug/Idea/Other, note, send states) and `FeedbackModal`; opened from Settings and the game over screen |
| `src/app/utils/feedbackContext.ts` | Coarse client context for feedback: viewport bucket, browser and OS family |
| `scripts/feedback.ts` | `npm run feedback -- [--limit N] [--since 7d] [--json]`: print recent feedback from Postgres |
| `src/server/BotController.ts` | Bot timing/execution: schedules AI decisions with randomized delays, triggers bot emotes |
| `server.ts` | Entry point: wires Express + Socket.io + Next.js |
| `src/app/page.tsx` | Home screen UI (create/join room) |
| `src/app/hooks/useSocket.ts` | Socket.io client hook with reconnection and session storage |
| `src/app/utils/quickPlay.ts` | Play vs Bots: the remembered Classic/Reformation choice and the one start sequence, shared by the home screen and New game |
| `src/app/hooks/useInviteShare.ts` | Room invite link and the native share sheet where supported (logic in `utils/inviteShare.ts`) |
| `src/app/stores/gameStore.ts` | Zustand store: connection, room, game, chat, sound, reactions, error |
| `src/app/stores/settingsStore.ts` | Zustand store: hapticEnabled, textSize, tableHintsEnabled (persisted to localStorage) |
| `src/app/utils/claimHints.ts` | Table hints: whether a claim matches your own face-down cards, and when an Assassinate could cost you both cards (pure, hints only) |
| `src/app/utils/lossReason.ts` | Table hints: why you lost a card, read from the structured log and phase state (pure) |
| `src/app/components/game/ClaimMark.tsx`, `LossReason.tsx`, `table/LatestEvent.tsx` | Table hints UI: honest or bluff marks, loss reasons and the double-loss warning, the latest event strip below 1024px |
| `src/app/utils/haptic.ts` | Haptic feedback: vibration API with iOS Safari checkbox-switch fallback |
| `src/app/audio/SoundEngine.ts` | Audio graph and measured mix: recorded ElevenLabs cues with synth fallbacks, music beds with crossfades and ducking (see docs/AUDIO.md, docs/AUDIO-MIX.md) |
| `src/app/components/game/GameTable.tsx` | Main game layout: the oval "court table" (seats on the rim, centre stage, dock, log drawer) |
| `src/app/components/game/table/` | Court table parts: `seatLayout.ts` (seat angles on the rim), `ClaimPlaque`, `CoinFlights`, `LogTicker`, `SeatSpeech` |
| `src/app/components/icons/emblems.tsx` | The six character emblems (fleur-de-lis, stiletto, anchor, sealed scroll, fan, radiant eye) — rendered by `*Glyph` and `CharacterMedallion` |
| `src/app/components/chat/ChatPanel.tsx` | Chat message list + text input (compact/roomy variants, optional quick phrases) |
| `src/app/components/game/table/TableTalk.tsx` | Desktop always-on-screen chat beside the hand (hidden below 1024px, where chat lives in the log drawer) |
| `ART-DIRECTION.md` | Binding visual rules: tokens, materials, type, depth, motion budget |
| `src/app/components/game/GameCenterTabs.tsx` | Log/Chat tabbed container with unread indicator |
| `src/app/components/game/GameOverOverlay.tsx` | Game over screen with rematch flow |
| `src/app/components/game/ReactionPicker.tsx` | Emoji reaction selector (12 reactions) |
| `src/app/components/game/ReactionBubble.tsx` | Displays active reaction above a player seat |
| `src/app/components/settings/SettingsModal.tsx` | Settings: sound, haptic feedback, table hints, text size, in-app feedback form (plus a GitHub issues link) |
| `src/app/components/lobby/AddBotModal.tsx` | Modal with name input + personality selector (7 personality buttons) for adding bots |
| `src/app/components/game/ExaminePrompt.tsx` | Inquisitor examine decision UI: shows revealed card, Return or Force Swap buttons |
| `src/app/components/icons/InquisitorIcon.tsx` | Inquisitor SVG icon (all-seeing eye, teal) |
| `docs/REFORMATION_PLAN.md` | Full implementation plan for the Reformation expansion |
| `docs/I18N.md` | Internationalisation: adding strings, key naming, plurals, rich text, adding a language, right to left, glossary |
| `src/shared/i18n/` | Shared i18n core: language registry (`locales.ts`), ICU message formatter, locale matching, pre-paint boot script, structured log keys (`logMessages.ts`), server error codes (`serverErrors.ts`) |
| `src/app/i18n/` | Client i18n: catalogs in `messages/<locale>/<namespace>.ts` (English is the source of truth), `useT()` / `getT()`, glossary helpers, `I18nBootstrap` |
| `src/app/components/game/LogLine.tsx` | Renders one action-log line from its structured `msg` (stamps, emblems, figures); shared by `ActionLog`, the drawer's Latest row and `LogTicker` |
| `scripts/i18n-report.ts` | `npx tsx scripts/i18n-report.ts [locale]`: missing, extra and mismatched keys per locale |

---

## Common Patterns

### Adding a New Game Action

1. Add the action to `ActionType` enum in `src/shared/types.ts`
2. Add its definition to `ACTION_DEFINITIONS` in `src/shared/constants.ts`
3. Handle it in `ActionResolver.declareAction()` and `ActionResolver.resolveAction()`
4. Add UI for it in `src/app/components/game/ActionBar.tsx`

### Adding a New Socket Event

1. Add the event signature to `ClientToServerEvents` or `ServerToClientEvents` in `src/shared/protocol.ts`
2. Add the handler in `src/server/SocketHandler.ts`
3. Add the client-side emit/listener in `src/app/hooks/useSocket.ts`

### Chat System

Room-scoped chat works in both lobby and in-game. Messages are stored server-side per room (up to `CHAT_MAX_HISTORY`), rate-limited to 1 per second per player, and sent to rejoining players via `chat:history`. In-game on desktop, `TableTalk` keeps chat on screen beside the hand; the log drawer (`GameCenterTabs`) has Log and Chat tabs everywhere, and chat lines also appear briefly at the speaker's seat (`SeatSpeech`).

### Computer Players (Bots)

The host can add 1–5 AI players from the lobby via `bot:add`. Each bot has a personality (`BotPersonality = 'aggressive' | 'conservative' | 'vengeful' | 'deceptive' | 'analytical' | 'optimal' | 'random'`):

- **Aggressive** — High bluff rates, offensive actions, always targets leader, aggressive challenges
- **Conservative** — Very low bluff rates, prefers safe actions (Income/Foreign Aid), rarely challenges
- **Vengeful** — Retaliates against recent attackers (revenge targeting scans last ~20 log entries), moderate bluff rates
- **Deceptive** — Highest bluff rates across all action types, avoids challenging (doesn't want others to challenge either), high bluff persistence
- **Analytical** — Low-moderate bluffs, high evidence-based challenge rates, strong leader targeting, steeper card value ranking
- **Optimal** — Strategic card counting, selective bluffing, bluff persistence, always targets highest-coin player, uses `dynamicCardValue()` for context-aware card ranking, prefers Steal in 1v1, endgame tactics
- **Random** — Picks one of the 6 concrete personalities at game start (hidden from player)

All bots use the same underlying architecture: card counting, bluff persistence, deck memory, and endgame tactics. The personality parameters (defined in `BOT_PERSONALITIES` in constants.ts, typed as `PersonalityParams` in types.ts) modulate behavior with ~18 behavioral parameters.

The default personality is `'random'` (defined as `DEFAULT_BOT_PERSONALITY` in constants). The lobby UI presents 7 color-coded personality buttons: Random (purple), Aggressive (red), Conservative (green), Vengeful (orange), Deceptive (pink), Analytical (blue), Optimal (yellow).

Bots are server-side only — they use the same `GameEngine` methods as human players but decisions are made by `BotBrain` (pure logic, no I/O) and scheduled by `BotController` (timing layer with randomized delays: 1.5–3.5s for actions, 0.8–2s for reactions, both floored by the room's "Bot thinking time", default 2s). Turn decisions (action, influence loss, exchange, examine) are scheduled one bot at a time. In a reaction window (challenge an action, block, challenge a block) every bot thinks in parallel on its own timer, so the window closes after the slowest bot rather than the sum; a timer survives other players passing and is cleared when the window changes. A pass, a challenge and a block draw from the same delay distribution, so timing never hints at a bot's hand.

Key behaviors:
- Bots never peek at opponents' hidden cards or the deck (they only use publicly revealed card information for card counting)
- When targeted by an action the bot can block with a card it holds (e.g., Contessa vs Assassination), it passes the challenge phase and blocks instead
- Bots survive rematch (`resetToLobby` preserves them with personality preserved), but a bot can never become host
- State broadcasts skip bots (no socket to send to)
- Personality badges are shown next to the BOT badge in the lobby player list (color-coded per personality). Random bots show "RANDOM" in the lobby (the resolved personality is hidden)
- Bots fire emoji reactions via personality-driven emote system: each bot has `emotiveness` (0–1) and `meanness` (0–1) traits that determine reaction frequency and tone (nice vs mean reactions). Emotes are context-aware (triggered by game events like eliminations, challenges, blocks) and bluff-safe (~15% chance to skip reactions that could leak information about hidden cards)

### Rematch Flow

After a game finishes, the host can click "Play Again" which triggers `game:rematch` → server calls `resetToLobby()` (destroys engine and BotController, clears game state, removes disconnected human players, preserves bots) → broadcasts `game:rematch_to_lobby` → all clients clear game state and redirect to the lobby. Chat history is preserved across rematches.

### Reformation Expansion

The Reformation expansion adds factions, new actions, and the Inquisitor character. It is toggled per-room via `RoomSettings.gameMode` (Classic/Reformation) and `RoomSettings.useInquisitor`.

**Key concepts:**
- **Factions** (`Faction.Loyalist` / `Faction.Reformist`) — assigned alternating at game start. Cannot target same-faction with Coup/Assassinate/Steal/Examine. Restrictions lift when all alive players share a faction (`Game.allSameFaction()`)
- **Treasury Reserve** (`Game.treasuryReserve`) — separate coin pool. Filled by Convert payments, emptied by Embezzle
- **Convert** — pay 1 coin (self) or 2 coins (other) to the reserve, flip faction. Not challengeable/blockable
- **Embezzle** — take all reserve coins. Uses **inverse challenge**: challenger wins if embezzler HAS Duke (they lied about not having it)
- **Inquisitor** — replaces Ambassador when `useInquisitor` is true. Exchange draws 1 card (not 2). Examine action looks at opponent's card → force swap or return. Blocks Steal
- **Deck configuration** — `Deck.setExcludedCharacters()` swaps Ambassador/Inquisitor. Both exist in `Character` enum but only one is in the deck per game
- **`useInquisitor`** field on `GameState`/`ClientGameState` — all client components use this to conditionally show Ambassador vs Inquisitor text, icons, and block options

**Phase flow for Examine:**
1. Player declares Examine → `AwaitingActionChallenge`
2. If unchallenged → server sets `examineState` with revealed card
3. `AwaitingExamineDecision` → Inquisitor sees card, decides Return or Force Swap
4. → `ActionResolved`

### Side Effect Pattern

The resolver never mutates game state directly. Instead, it returns side effects like:

```typescript
{ type: 'give_coins', playerId: '...', amount: 3 }
{ type: 'reveal_influence', playerId: '...', influenceIndex: 0 }
{ type: 'log', message: 'Alice collects Tax (+3 coins).' }
{ type: 'advance_turn' }
{ type: 'set_timer', durationMs: 15000 }
// Reformation expansion:
{ type: 'transfer_to_reserve', playerId: '...', amount: 2 }
{ type: 'take_from_reserve', playerId: '...' }
{ type: 'change_faction', playerId: '...', newFaction: Faction.Reformist }
```

The `GameEngine.applySideEffect()` method interprets each effect and mutates the `Game` accordingly.

---

## Important Conventions

- **Server is authoritative** -- never add game logic to the client
- **On-screen copy follows `docs/VOICE.md`** -- no em-dash clauses, slogans, rhetorical questions or eyebrow labels
- **On-screen text comes from the catalogs** (`docs/I18N.md`) -- `t('namespace.key')` via `useT()`, game nouns via the glossary helpers, never a hard-coded string or a printed enum value. Server text a player sees carries a key: log side effects need `msg: logMsg(...)` beside `message`, and new error texts need a code in `src/shared/i18n/serverErrors.ts`. Use logical CSS properties so right-to-left works; the court table never mirrors
- **Types live in `src/shared/`** -- do not define game types in engine or server files
- **Engine has no I/O** -- no `setTimeout`, no `socket.emit`, no `console.log` in `ActionResolver`. Timers and logging are expressed as side effects
- **All game constants** are in `src/shared/constants.ts` -- do not hardcode magic numbers
- **Room codes** are 4 letters from `ABCDEFGHJKLMNPQRSTUVWXYZ` (no ambiguous characters like O/I)
- **Player IDs** are UUIDs generated server-side
- **State broadcasts** go to every connected human player in the room, each receiving their own filtered view (bots are skipped)
- **Bots use the same engine API** -- `BotBrain` is pure logic (no I/O), `BotController` handles timing. Never add socket or timer logic to `BotBrain`

---

## Testing Tips

- Tests live in the top-level `tests/` directory, mirroring `src/` structure: `tests/engine/` and `tests/server/`
- Test imports use the `@/` path alias (e.g., `import { Game } from '@/engine/Game'`)
- Engine tests should test the `ActionResolver` and `Game` classes directly, without sockets
- Create players and a game programmatically, then call resolver methods and assert on the returned `ResolverResult`
- Use `vitest` -- the config is in `vitest.config.mts` (it excludes `.claude/**` agent worktrees)
- Test edge cases: steal from player with 1 coin, exchange with 1 influence, forced coup at 10 coins, challenge on a truthful claim vs. a bluff
