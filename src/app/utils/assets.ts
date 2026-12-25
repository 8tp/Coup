import { Character } from '@/shared/types';
import { registerDefault, resolveAsset } from '@/app/lib/assetResolver';

export const DEFAULT_BRAND_BANNER_ART = '/assets/brand/coup-wordmark-v3.webp';
export const DEFAULT_MENU_BACKGROUND_WIDE_ART = '/assets/backgrounds/menu-chamber-wide-v1.webp';
export const DEFAULT_MENU_BACKGROUND_TALL_ART = '/assets/backgrounds/menu-chamber-tall-v1.webp';

export const DEFAULT_CARD_BACK_ART = '/assets/cards/back-v3.webp';
export const DEFAULT_CARD_BACK_FOCUS_ART = '/assets/cards/focus/back-v3.webp';

export const DEFAULT_CHARACTER_CARD_ART: Record<Character, string> = {
  [Character.Duke]: '/assets/cards/duke-v3.webp',
  [Character.Assassin]: '/assets/cards/assassin-v3.webp',
  [Character.Captain]: '/assets/cards/captain-v3.webp',
  [Character.Ambassador]: '/assets/cards/ambassador-v3.webp',
  [Character.Contessa]: '/assets/cards/contessa-v3.webp',
  [Character.Inquisitor]: '/assets/cards/inquisitor-v3.webp',
};

export const DEFAULT_CHARACTER_CARD_FOCUS_ART: Record<Character, string> = {
  [Character.Duke]: '/assets/cards/focus/duke-v3.webp',
  [Character.Assassin]: '/assets/cards/focus/assassin-v3.webp',
  [Character.Captain]: '/assets/cards/focus/captain-v3.webp',
  [Character.Ambassador]: '/assets/cards/focus/ambassador-v4.webp',
  [Character.Contessa]: '/assets/cards/focus/contessa-v4.webp',
  [Character.Inquisitor]: '/assets/cards/focus/inquisitor-v3.webp',
};

export const CARD_ART_DIMENSIONS = { width: 512, height: 768 } as const;
export const BRAND_BANNER_DIMENSIONS = { width: 960, height: 347 } as const;

/** Register all default asset URLs with the resolver. Call once at app init. */
export function registerAssetDefaults(): void {
  registerDefault('brand.banner', DEFAULT_BRAND_BANNER_ART);
  registerDefault('backgrounds.menu_wide', DEFAULT_MENU_BACKGROUND_WIDE_ART);
  registerDefault('backgrounds.menu_tall', DEFAULT_MENU_BACKGROUND_TALL_ART);
  registerDefault('backgrounds.table', '');
  registerDefault('cards.back', DEFAULT_CARD_BACK_ART);
  registerDefault('cards.back_focus', DEFAULT_CARD_BACK_FOCUS_ART);
  for (const [char, url] of Object.entries(DEFAULT_CHARACTER_CARD_ART)) {
    registerDefault(`cards.${char}`, url);
  }
  for (const [char, url] of Object.entries(DEFAULT_CHARACTER_CARD_FOCUS_ART)) {
    registerDefault(`cards.${char}_focus`, url);
  }
}

export function BRAND_BANNER_ART(): string {
  return resolveAsset('brand.banner');
}

export function MENU_BACKGROUND_WIDE_ART(): string {
  return resolveAsset('backgrounds.menu_wide');
}

export function MENU_BACKGROUND_TALL_ART(): string {
  return resolveAsset('backgrounds.menu_tall');
}

export function TABLE_BACKGROUND_ART(): string {
  return resolveAsset('backgrounds.table');
}

export function CARD_BACK_ART(): string {
  return resolveAsset('cards.back');
}

export function CARD_BACK_FOCUS_ART(): string {
  return resolveAsset('cards.back_focus');
}

export function CHARACTER_CARD_ART(character: Character): string {
  return resolveAsset(`cards.${character}`);
}

export function CHARACTER_CARD_FOCUS_ART(character: Character): string {
  return resolveAsset(`cards.${character}_focus`);
}

export const CRITICAL_PRELOAD_IMAGES = [
  DEFAULT_BRAND_BANNER_ART,
] as const;

export const GAME_PREFETCH_IMAGES = [
  DEFAULT_CARD_BACK_FOCUS_ART,
  ...Object.values(DEFAULT_CHARACTER_CARD_FOCUS_ART),
] as const;
