// 画面下部のステータスバー：FPS / GPU / Grid / Physics / Status

export class StatusBar {
  private readonly fields = new Map<string, HTMLElement>();

  constructor(root: HTMLElement) {
    root.innerHTML = '';
    for (const key of ['fps', 'gpu', 'grid', 'physics', 'status']) {
      const span = document.createElement('span');
      span.className = `status-${key}`;
      root.appendChild(span);
      this.fields.set(key, span);
    }
  }

  set(key: 'fps' | 'gpu' | 'grid' | 'physics' | 'status', text: string, warn = false): void {
    const e = this.fields.get(key);
    if (!e) return;
    if (e.textContent !== text) e.textContent = text;
    e.classList.toggle('warn', warn);
  }
}
