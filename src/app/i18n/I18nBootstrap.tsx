'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { isLandingPath, landingLocaleFromPath } from '@/shared/i18n/locales';
import { useSettingsStore } from '../stores/settingsStore';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useT } from './react';
import { activateLocale, LANDING_LOCALES, landingPathFor, resolvePreferredLocale, setLandingSession } from './runtime';
import { registerAssetDefaults, MENU_BACKGROUND_WIDE_ART, MENU_BACKGROUND_TALL_ART } from '../utils/assets';
import { loadAllPackOverrides, invalidateCache } from '../lib/assetResolver';
import { registerPack } from '../lib/resourcePackLoader';
import { useResourcePackStore } from '../stores/resourcePackStore';

/**
 * Mounted once in the root layout. Renders nothing.
 *
 * After hydration (which renders the language the server rendered: English,
 * or a landing page's own) it resolves the locale, loads its catalog and
 * switches. Then:
 *
 * - Arriving at a landing page re-resolves: `/pt-br` is Portuguese and this
 *   tab remembers it (so `/game/ABCD`, reloaded mid-game, stays Portuguese);
 *   `/` forgets it and uses the saved or browser language.
 * - Moving from a landing page into the app (`/lobby/ABCD`, `/game/ABCD`)
 *   keeps the language on screen.
 * - A choice in Settings > Language, made on a landing page, moves to the
 *   landing page of that language (`/pt-br` → `/es`, or `/`), which is a
 *   normal navigation, so Back returns to the previous one. Made anywhere
 *   else, it switches in place.
 */
export function I18nBootstrap() {
  const pathname = usePathname();
  const router = useRouter();
  const started = useRef(false);
  const t = useT();
  const packsReady = useResourcePackStore((st) => st.packsReady);
  const setPacksReady = useResourcePackStore((st) => st.setPacksReady);

  // Register default asset URLs with the resource-pack resolver so packs can override them.
  registerAssetDefaults();

  // Load pack overrides and register the built-in pack BEFORE anything renders,
  // so there is no flash of default assets followed by pack assets.
  useEffect(() => {
    void (async () => {
      await loadAllPackOverrides();
      await registerPack(
        'coup-example-low',
        'Modern Resource Pack',
        '1.0.0',
        '/resource-packs/low',
        false,
      );
      invalidateCache();
      setPacksReady(true);
    })();
  }, []);

  // Once packs are ready, apply pack-aware menu backgrounds (CSS can't read the resolver).
  const revision = useResourcePackStore((st) => st.revision);
  const active = useResourcePackStore((st) => st.active);
  useEffect(() => {
    if (!packsReady) return;
    const body = document.body;
    body.style.setProperty('--menu-bg-wide', `url(${MENU_BACKGROUND_WIDE_ART()})`);
    body.style.setProperty('--menu-bg-tall', `url(${MENU_BACKGROUND_TALL_ART()})`);
  }, [revision, active, packsReady]);

  // The tab title in the reader's language on `/`, the lobby and the other
  // app routes, which all carry the English landing page's metadata. A
  // translated landing page (`/pt-br`) has its own from the server, and the
  // table (`/game/...`) sets its own.
  const ownTitle = pathname.startsWith('/game/') || (pathname !== '/' && isLandingPath(pathname, LANDING_LOCALES));
  useDocumentTitle(ownTitle ? null : t('seo.title'));

  useEffect(() => {
    const landing = landingLocaleFromPath(pathname, LANDING_LOCALES);
    if (landing) setLandingSession(landing);
    else if (pathname === '/') setLandingSession(null);
    else if (started.current) return; // into the app: keep the language on screen
    started.current = true;
    void activateLocale(resolvePreferredLocale(useSettingsStore.getState().locale));
  }, [pathname]);

  useEffect(() => useSettingsStore.subscribe((state, prev) => {
    if (state.locale === prev.locale) return;
    setLandingSession(null);
    const here = window.location.pathname;
    if (isLandingPath(here, LANDING_LOCALES)) {
      const target = landingPathFor(state.locale ?? resolvePreferredLocale(null, null));
      if (target !== here) {
        router.push(target);
        return; // the pathname effect above switches once the new page is on screen
      }
    }
    void activateLocale(resolvePreferredLocale(state.locale));
  }), [router]);

  return null;
}
