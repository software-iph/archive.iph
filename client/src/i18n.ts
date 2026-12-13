// Interface language: Arabic (default, right-to-left) or English (left-to-right).
// The choice is kept on this device. Changing it reloads the page, so every screen simply calls t().
export type Lang = 'ar' | 'en';

const KEY = 'lang';
export const lang: Lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
export const isAr = lang === 'ar';
export const dir: 'rtl' | 'ltr' = isAr ? 'rtl' : 'ltr';

/** Pick the text for the current language: t('عربي', 'English'). */
export const t = (ar: string, en: string) => (isAr ? ar : en);

export const setLang = (next: Lang) => {
  if (next === lang) return;
  localStorage.setItem(KEY, next);
  window.location.reload();
};

/** Locale for dates and numbers. Arabic keeps Western digits (0-9), as used in IPH documents. */
export const locale = isAr ? 'ar-LY-u-nu-latn' : 'en-GB';

if (typeof document !== 'undefined') {
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
  document.title = t('نظام IPH — الترميز والأرشيف', 'IPH — Coding & Archive');
}
