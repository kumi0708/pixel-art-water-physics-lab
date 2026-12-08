// GPU リソースの破棄をまとめて管理する

export interface Disposable {
  dispose(): void;
}

export class ResourceManager {
  private items: Disposable[] = [];

  track<T extends Disposable>(item: T): T {
    this.items.push(item);
    return item;
  }

  disposeAll(): void {
    // 生成と逆順に破棄する
    for (let i = this.items.length - 1; i >= 0; i--) {
      try {
        this.items[i].dispose();
      } catch (e) {
        console.warn('dispose に失敗しました', e);
      }
    }
    this.items = [];
  }
}
