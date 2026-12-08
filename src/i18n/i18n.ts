// 表示言語の切り替え（日本語 / 英語）。既定は日本語で、選んだ言語はブラウザ（localStorage）に保存する。
import { ja, type MessageKey } from './messages.ja';
import { en } from './messages.en';

export type Language = 'ja' | 'en';
export type { MessageKey };

const STORAGE_KEY = 'pixel-art-water-physics-lab.language';
const TABLES: Record<Language, Record<MessageKey, string>> = { ja, en };

function loadLanguage(): Language {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (saved === 'ja' || saved === 'en') return saved;
  } catch {
    // プライベートモードなどで localStorage が使えない場合は既定値
  }
  return 'ja';
}

let current: Language = loadLanguage();
const listeners = new Set<(lang: Language) => void>();

export function getLanguage(): Language {
  return current;
}

export function setLanguage(lang: Language): void {
  if (lang === current) return;
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // 保存できなくても切り替え自体は行う
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  for (const fn of listeners) fn(lang);
}

/** 言語が変わったときに呼ぶ関数を登録する。戻り値で解除できる */
export function onLanguageChange(fn: (lang: Language) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 文言を取得する。{name} は params の値で置き換える */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let text = TABLES[current][key] ?? ja[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
  }
  return text;
}
