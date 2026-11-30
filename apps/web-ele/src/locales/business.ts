import { computed } from 'vue';
import { i18n } from '@vben/locales';
import sourceKeys from './business-source-keys.json';
import englishSource from './langs/en-US/business.json?raw';
import chineseSource from './langs/zh-CN/business.json?raw';

export const businessLocale = computed(() => i18n.global.locale.value || 'zh-CN');
const keys: Record<string, string> = sourceKeys;
const english: Record<string, string> = JSON.parse(englishSource);
const chinese: Record<string, string> = JSON.parse(chineseSource);
const dictionaries: Record<string, Record<string, string>> = { 'zh-CN': chinese, 'en-US': english };

/** Stable translation keys for legacy metadata shared with the server. Never apply to user content. */
export function businessMessageKey(source: string) {
  return keys[source] ? `business.${keys[source]}` : source;
}

export function businessMessage(key: string, params: Record<string, unknown> = {}, fallback = key) {
  const localKey = key.replace(/^business\./, '');
  const template = dictionaries[businessLocale.value]?.[localKey] || dictionaries['zh-CN']![localKey];
  if (i18n.global.te(key)) return i18n.global.t(key, params);
  return typeof template === 'string' ? template.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match)) : fallback;
}

/** Translate only known interface labels; unknown labels retain their original text. */
export function bt(source: string | undefined, params: Record<string, unknown> = {}) {
  if (!source) return '';
  return businessMessage(businessMessageKey(source), params, source);
}

/** Table identity must stay stable when a displayed column label changes language. */
export function sourceLabel(label: string) {
  const entry = Object.entries(english).find(([, value]) => value === label);
  return entry ? (chinese as Record<string, string>)[entry[0]] || label : label;
}

interface MenuNode { meta?: {title?: string}; children?: MenuNode[] }
export function localizeMenuTitles<T extends MenuNode>(routes: T[]): T[] {
  return routes.map(route => ({ ...route, ...(route.meta ? {meta: {...route.meta,title:businessMessageKey(route.meta.title || '')}} : {}), ...(route.children ? {children:localizeMenuTitles(route.children)} : {}) })) as T[];
}
