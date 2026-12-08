// エントリーポイント
import './styles/main.css';
import { Application } from './app/Application';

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

function main(): void {
  setupPanelToggle();
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) {
    showFatal('このブラウザは WebGL2 に対応していないため、シミュレーションを実行できません。');
    return;
  }
  try {
    const app = new Application(canvas, document.getElementById('panel') as HTMLElement, document.getElementById('status') as HTMLElement);
    app.start();
    // 検証用（ブラウザのコンソール・自動テストから参照）
    (window as unknown as { __app: Application }).__app = app;
  } catch (e) {
    console.error(e);
    showFatal(`初期化に失敗しました: ${e instanceof Error ? e.message : String(e)}`);
  }
}

main();
