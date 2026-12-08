// エントリーポイント
import './styles/main.css';
import { Application } from './app/Application';
import { getLanguage, onLanguageChange, setLanguage, t } from './i18n/i18n';

function showFatal(message: string): void {
  const el = document.getElementById('fatal');
  if (!el) return;
  el.hidden = false;
  el.textContent = message;
}

function setupPanelToggle(): void {
  const button = document.getElementById('panel-toggle') as HTMLButtonElement;
  const app = document.getElementById('app') as HTMLElement;
  const narrow = window.matchMedia('(max-width: 820px)');
  const set = (open: boolean) => {
    app.classList.toggle('panel-collapsed', !open);
    button.setAttribute('aria-expanded', String(open));
  };
  // スマートフォンでは最初は折りたたむ
  set(!narrow.matches);
  button.addEventListener('click', () => set(app.classList.contains('panel-collapsed')));
}

/** HTML に直接書いてある文言（ヘッダー）を現在の言語に合わせる */
function applyStaticTexts(): void {
  document.documentElement.lang = getLanguage();
  const subtitle = document.getElementById('subtitle');
  if (subtitle) subtitle.textContent = t('app.subtitle');
  const settings = document.getElementById('panel-toggle');
  if (settings) settings.textContent = t('app.settings');
  document.getElementById('panel')?.setAttribute('aria-label', t('app.panelLabel'));
  const lang = document.getElementById('lang-toggle');
  if (lang) {
    // ボタンには「切り替え先」の言語名を、その言語で表示する
    lang.textContent = t('app.language');
    lang.title = t('app.languageTitle');
    lang.setAttribute('lang', getLanguage() === 'ja' ? 'en' : 'ja');
  }
}

function setupLanguageToggle(): void {
  applyStaticTexts();
  onLanguageChange(applyStaticTexts);
  document.getElementById('lang-toggle')?.addEventListener('click', () => setLanguage(getLanguage() === 'ja' ? 'en' : 'ja'));
}

function main(): void {
  setupLanguageToggle();
  setupPanelToggle();
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) {
    showFatal(t('fatal.noWebgl2'));
    return;
  }
  try {
    const app = new Application(canvas, document.getElementById('panel') as HTMLElement, document.getElementById('status') as HTMLElement);
    app.start();
    // 検証用（ブラウザのコンソール・自動テストから参照）
    (window as unknown as { __app: Application }).__app = app;
  } catch (e) {
    console.error(e);
    showFatal(t('fatal.init', { error: e instanceof Error ? e.message : String(e) }));
  }
}

main();
