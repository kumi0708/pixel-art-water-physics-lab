// 右側の設定パネル（技術検証用ダッシュボード）。DOM を直接組み立てる。
// 文言はすべて i18n の t() から取り、表示言語が変わったら作り直す（開閉状態は保つ）。
import type { BrushMode, CameraMode, DebugView, Settings, TimeOfDay } from '../app/Settings';
import { GRID_SIZES, MORPH_FACTORS, QUALITY_ORDER, RESOLUTION_MODES, WORLD_SIZE, type QualityName } from '../app/Config';
import { PRESET_NAMES, presetDescription, presetLabel } from '../terrain/TerrainPresets';
import { DEBUG_VIEWS, debugViewLabel } from '../debug/DebugRenderer';
import { t, type MessageKey } from '../i18n/i18n';

export interface PanelActions {
  togglePlay(): void;
  step(): void;
  reset(): void;
  regenerate(): void;
  removeDam(): void;
  setGrid(grid: number): void;
  setQuality(q: QualityName): void;
  resetCamera(): void;
  settingsChanged(): void;
}

type Updater = () => void;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class ControlPanel {
  readonly root: HTMLElement;
  private readonly s: Settings;
  private readonly actions: PanelActions;
  private readonly updaters: Updater[] = [];
  private readonly statEls = new Map<string, HTMLElement>();
  private playButton!: HTMLButtonElement;
  private damButton!: HTMLButtonElement;
  private presetInfo!: HTMLElement;
  /** セクションの開閉状態（言語切り替えで作り直しても保つ） */
  private readonly openState = new Map<string, boolean>();

  constructor(root: HTMLElement, settings: Settings, actions: PanelActions) {
    this.root = root;
    this.s = settings;
    this.actions = actions;
    this.build();
    // パネル上の入力がワールドへ伝わらないようにする
    for (const type of ['pointerdown', 'wheel', 'contextmenu']) root.addEventListener(type, (e) => e.stopPropagation());
  }

  /** 表示言語が変わったときに呼ぶ：中身を作り直し、セクションの開閉状態は引き継ぐ */
  rebuild(): void {
    this.build();
    this.refresh();
  }

  private build(): void {
    this.root.querySelectorAll('details.section').forEach((d) => {
      const key = (d as HTMLElement).dataset.key;
      if (key) this.openState.set(key, (d as HTMLDetailsElement).open);
    });
    this.root.innerHTML = '';
    this.root.setAttribute('aria-label', t('app.panelLabel'));
    this.updaters.length = 0;
    this.statEls.clear();
    this.buildSimulation();
    this.buildWater();
    this.buildTerrain();
    this.buildErosion();
    this.buildRendering();
    this.buildDebug();
  }

  private section(key: MessageKey, open = true): HTMLElement {
    const d = el('details', 'section');
    d.dataset.key = key;
    d.open = this.openState.get(key) ?? open;
    d.appendChild(el('summary', undefined, t(key)));
    const body = el('div', 'section-body');
    d.appendChild(body);
    this.root.appendChild(d);
    return body;
  }

  private row(parent: HTMLElement, label: string, control: HTMLElement, valueEl?: HTMLElement): void {
    const r = el('label', 'row');
    r.appendChild(el('span', 'row-label', label));
    r.appendChild(control);
    if (valueEl) r.appendChild(valueEl);
    parent.appendChild(r);
  }

  private slider(
    parent: HTMLElement,
    label: string,
    opts: { min: number; max: number; step: number; get: () => number; set: (v: number) => void; fmt?: (v: number) => string; onCommit?: () => void },
  ): void {
    const input = el('input');
    input.type = 'range';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    const value = el('span', 'row-value');
    const fmt = opts.fmt ?? ((v: number) => v.toFixed(2));
    const update = () => {
      input.value = String(opts.get());
      value.textContent = fmt(opts.get());
    };
    input.addEventListener('input', () => {
      opts.set(parseFloat(input.value));
      value.textContent = fmt(opts.get());
      this.actions.settingsChanged();
    });
    if (opts.onCommit) input.addEventListener('change', () => opts.onCommit?.());
    this.updaters.push(update);
    update();
    this.row(parent, label, input, value);
  }

  private select<T extends string | number>(parent: HTMLElement, label: string, options: { value: T; label: string }[], get: () => T, set: (v: T) => void): HTMLSelectElement {
    const sel = el('select');
    for (const o of options) {
      const opt = el('option', undefined, o.label);
      opt.value = String(o.value);
      sel.appendChild(opt);
    }
    const update = () => {
      sel.value = String(get());
    };
    sel.addEventListener('change', () => {
      const raw = sel.value;
      const match = options.find((o) => String(o.value) === raw);
      if (match) set(match.value);
      this.actions.settingsChanged();
    });
    this.updaters.push(update);
    update();
    this.row(parent, label, sel);
    return sel;
  }

  private checkbox(parent: HTMLElement, label: string, get: () => boolean, set: (v: boolean) => void): void {
    const input = el('input');
    input.type = 'checkbox';
    const update = () => {
      input.checked = get();
    };
    input.addEventListener('change', () => {
      set(input.checked);
      this.actions.settingsChanged();
    });
    this.updaters.push(update);
    update();
    this.row(parent, label, input);
  }

  private buttons(parent: HTMLElement, defs: { label: string; onClick: () => void; title?: string }[]): HTMLButtonElement[] {
    const wrap = el('div', 'buttons');
    const out: HTMLButtonElement[] = [];
    for (const d of defs) {
      const b = el('button', undefined, d.label);
      b.type = 'button';
      if (d.title) b.title = d.title;
      b.addEventListener('click', d.onClick);
      wrap.appendChild(b);
      out.push(b);
    }
    parent.appendChild(wrap);
    return out;
  }

  private stat(parent: HTMLElement, key: string, label: string): void {
    const r = el('div', 'stat');
    r.appendChild(el('span', 'stat-label', label));
    const v = el('span', 'stat-value', '–');
    r.appendChild(v);
    parent.appendChild(r);
    this.statEls.set(key, v);
  }

  private buildSimulation(): void {
    const s = this.s;
    const body = this.section('section.simulation');
    const [play] = this.buttons(body, [
      { label: t('sim.pause'), onClick: () => this.actions.togglePlay() },
      { label: t('sim.step'), onClick: () => this.actions.step(), title: t('sim.stepTitle') },
      { label: t('sim.reset'), onClick: () => this.actions.reset(), title: t('sim.resetTitle') },
    ]);
    this.playButton = play;
    this.slider(body, t('sim.speed'), { min: 0.1, max: 4, step: 0.05, get: () => s.simulation.speed, set: (v) => (s.simulation.speed = v), fmt: (v) => `${v.toFixed(2)}×` });
    this.select(
      body,
      t('sim.quality'),
      QUALITY_ORDER.map((q) => ({ value: q, label: t(`quality.${q}` as MessageKey) })),
      () => s.simulation.quality,
      (v) => this.actions.setQuality(v),
    );
    this.select(
      body,
      t('sim.grid'),
      GRID_SIZES.map((g) => ({ value: g, label: t('sim.gridOption', { n: g, cell: (WORLD_SIZE / g).toFixed(3) }) })),
      () => s.simulation.grid,
      (v) => this.actions.setGrid(v),
    );
    this.slider(body, t('sim.substeps'), {
      min: 1,
      max: 8,
      step: 1,
      get: () => s.simulation.substeps,
      set: (v) => (s.simulation.substeps = Math.round(v)),
      fmt: (v) => `${v} (${Math.round(60 * v)} Hz)`,
    });
    this.slider(body, t('sim.maxSteps'), { min: 2, max: 32, step: 1, get: () => s.simulation.maxStepsPerFrame, set: (v) => (s.simulation.maxStepsPerFrame = Math.round(v)), fmt: (v) => String(v) });
    this.checkbox(body, t('sim.autoQuality'), () => s.simulation.autoQuality, (v) => (s.simulation.autoQuality = v));
  }

  private buildWater(): void {
    const p = this.s.sim;
    const body = this.section('section.water');
    this.slider(body, t('water.waveHeight'), { min: 0, max: 1.2, step: 0.01, get: () => p.waveHeight, set: (v) => (p.waveHeight = v), fmt: (v) => `${v.toFixed(2)} m` });
    this.slider(body, t('water.waveFrequency'), { min: 0.05, max: 0.8, step: 0.01, get: () => p.waveFrequency, set: (v) => (p.waveFrequency = v), fmt: (v) => `${v.toFixed(2)} Hz (${(1 / v).toFixed(1)} s)` });
    this.slider(body, t('water.waveDirection'), { min: -60, max: 60, step: 1, get: () => p.waveDirectionOffset, set: (v) => (p.waveDirectionOffset = v), fmt: (v) => `${v.toFixed(0)}°` });
    this.slider(body, t('water.gravity'), { min: 1, max: 20, step: 0.01, get: () => p.gravity, set: (v) => (p.gravity = v), fmt: (v) => `${v.toFixed(2)} m/s²` });
    this.slider(body, t('water.friction'), { min: 0, max: 3, step: 0.01, get: () => p.friction, set: (v) => (p.friction = v), fmt: (v) => `${v.toFixed(2)}×` });
    this.slider(body, t('water.sourceStrength'), { min: 0.1, max: 6, step: 0.1, get: () => this.s.water.waterSourceStrength, set: (v) => (this.s.water.waterSourceStrength = v), fmt: (v) => `${v.toFixed(1)} m/s` });
    this.slider(body, t('water.riverFlow'), { min: 0, max: 4, step: 0.05, get: () => p.riverFlow, set: (v) => (p.riverFlow = v), fmt: (v) => `${v.toFixed(2)}×` });
    this.slider(body, t('water.foamStrength'), { min: 0, max: 3, step: 0.05, get: () => p.foamStrength, set: (v) => (p.foamStrength = v) });
    this.slider(body, t('water.foamDecay'), { min: 0.2, max: 10, step: 0.1, get: () => p.foamDecay, set: (v) => (p.foamDecay = v), fmt: (v) => `${v.toFixed(1)} s` });
  }

  private buildTerrain(): void {
    const tr = this.s.terrain;
    const b = this.s.brush;
    const body = this.section('section.terrain');
    this.select(
      body,
      t('terrain.preset'),
      PRESET_NAMES.map((k) => ({ value: k, label: presetLabel(k) })),
      () => tr.preset,
      (v) => {
        tr.preset = v;
        this.actions.regenerate();
      },
    );
    this.presetInfo = el('div', 'note');
    body.appendChild(this.presetInfo);
    this.updaters.push(() => {
      this.presetInfo.textContent = presetDescription(tr.preset);
    });
    this.slider(body, t('terrain.seed'), { min: 1, max: 999, step: 1, get: () => tr.seed, set: (v) => (tr.seed = Math.round(v)), fmt: (v) => String(v), onCommit: () => this.actions.regenerate() });
    this.slider(body, t('terrain.beachSlope'), { min: 0.4, max: 2.5, step: 0.05, get: () => tr.beachSlope, set: (v) => (tr.beachSlope = v), fmt: (v) => `${v.toFixed(2)}×`, onCommit: () => this.actions.regenerate() });
    this.slider(body, t('terrain.roughness'), { min: 0, max: 2, step: 0.05, get: () => tr.roughness, set: (v) => (tr.roughness = v), fmt: (v) => `${v.toFixed(2)}×`, onCommit: () => this.actions.regenerate() });
    const [dam] = this.buttons(body, [
      { label: t('terrain.removeDam'), onClick: () => this.actions.removeDam(), title: t('terrain.removeDamTitle') },
      {
        label: t('terrain.newSeed'),
        onClick: () => {
          tr.seed = 1 + Math.floor(Math.random() * 999);
          this.actions.regenerate();
        },
      },
    ]);
    this.damButton = dam;
    const modes: BrushMode[] = ['addWater', 'removeWater', 'raiseTerrain', 'lowerTerrain', 'smoothTerrain', 'addRock', 'generateWave'];
    this.select(
      body,
      t('brush.mode'),
      modes.map((m) => ({ value: m, label: t(`brush.${m}` as MessageKey) })),
      () => b.mode,
      (v) => (b.mode = v),
    );
    this.slider(body, t('brush.radius'), { min: 0.3, max: 6, step: 0.1, get: () => b.radius, set: (v) => (b.radius = v), fmt: (v) => `${v.toFixed(1)} m` });
    this.slider(body, t('brush.strength'), { min: 0.05, max: 1, step: 0.05, get: () => b.strength, set: (v) => (b.strength = v) });
    this.slider(body, t('brush.falloff'), { min: 0, max: 1, step: 0.05, get: () => b.falloff, set: (v) => (b.falloff = v) });
    this.select(
      body,
      t('touch.mode'),
      [
        { value: 'brush', label: t('touch.brush') },
        { value: 'camera', label: t('touch.camera') },
      ],
      () => this.s.rendering.touchMode,
      (v) => (this.s.rendering.touchMode = v),
    );
  }

  private buildErosion(): void {
    const p = this.s.sim;
    const body = this.section('section.erosion', false);
    this.checkbox(body, t('erosion.enable'), () => p.erosionEnabled, (v) => (p.erosionEnabled = v));
    this.slider(body, t('erosion.strength'), { min: 0, max: 5, step: 0.05, get: () => p.erosionStrength, set: (v) => (p.erosionStrength = v), fmt: (v) => `${v.toFixed(2)} /s` });
    this.slider(body, t('erosion.deposition'), { min: 0, max: 5, step: 0.05, get: () => p.depositionStrength, set: (v) => (p.depositionStrength = v), fmt: (v) => `${v.toFixed(2)} /s` });
    this.slider(body, t('erosion.capacity'), { min: 0, max: 0.08, step: 0.001, get: () => p.sedimentCapacity, set: (v) => (p.sedimentCapacity = v), fmt: (v) => v.toFixed(3) });
    this.slider(body, t('erosion.threshold'), { min: 0.05, max: 1.5, step: 0.01, get: () => p.erosionThreshold, set: (v) => (p.erosionThreshold = v), fmt: (v) => `${v.toFixed(2)} m/s` });
    this.slider(body, t('erosion.bedrock'), { min: 10, max: 10000, step: 10, get: () => p.bedrockResistance, set: (v) => (p.bedrockResistance = v), fmt: (v) => `${v.toFixed(0)}×` });
    this.select(
      body,
      t('erosion.morph'),
      MORPH_FACTORS.map((m) => ({ value: m, label: `${m}×` })),
      () => p.morphFactor,
      (v) => (p.morphFactor = v),
    );
  }

  private buildRendering(): void {
    const r = this.s.rendering;
    const body = this.section('section.rendering', false);
    this.select(
      body,
      t('render.resolution'),
      RESOLUTION_MODES.map((m) => ({ value: m.height, label: m.height === 0 ? t('render.native') : m.label })),
      () => r.resolutionHeight,
      (v) => (r.resolutionHeight = v),
    );
    const cams: CameraMode[] = ['isometric', 'topDown', 'perspective', 'freeOrbit'];
    this.select(
      body,
      t('render.camera'),
      cams.map((c) => ({ value: c, label: t(`camera.${c}` as MessageKey) })),
      () => r.cameraMode,
      (v) => (r.cameraMode = v),
    );
    this.buttons(body, [{ label: t('render.resetCamera'), onClick: () => this.actions.resetCamera() }]);
    const times: TimeOfDay[] = ['morning', 'noon', 'sunset', 'night'];
    this.select(
      body,
      t('render.timeOfDay'),
      times.map((v) => ({ value: v, label: t(`time.${v}` as MessageKey) })),
      () => r.timeOfDay,
      (v) => (r.timeOfDay = v),
    );
    this.checkbox(body, t('render.reflection'), () => r.reflection, (v) => (r.reflection = v));
    this.slider(body, t('render.transparency'), { min: 0, max: 1, step: 0.05, get: () => r.transparency, set: (v) => (r.transparency = v) });
    this.select(
      body,
      t('render.waterColor'),
      [
        { value: 'banded', label: t('render.banded') },
        { value: 'smooth', label: t('render.smooth') },
      ],
      () => r.waterStyle,
      (v) => (r.waterStyle = v),
    );
    this.select(
      body,
      t('render.quantization'),
      [0, 32, 16, 8, 4].map((n) => ({ value: n, label: n === 0 ? t('render.off') : t('render.levels', { n }) })),
      () => r.quantization,
      (v) => (r.quantization = v),
    );
    this.checkbox(body, t('render.dithering'), () => r.dithering, (v) => (r.dithering = v));
    this.checkbox(body, t('render.grid'), () => r.showGrid, (v) => (r.showGrid = v));
    this.checkbox(body, t('render.wireframe'), () => r.wireframe, (v) => (r.wireframe = v));
  }

  private buildDebug(): void {
    const d = this.s.debug;
    const body = this.section('section.debug', false);
    this.select(
      body,
      t('debug.view'),
      DEBUG_VIEWS.map((v) => ({ value: v.id as DebugView, label: debugViewLabel(v.id) })),
      () => d.view,
      (v) => (d.view = v),
    );
    this.checkbox(body, t('debug.stats'), () => d.stats, (v) => (d.stats = v));
    this.slider(body, t('debug.interval'), { min: 0.25, max: 5, step: 0.25, get: () => d.readbackInterval, set: (v) => (d.readbackInterval = v), fmt: (v) => `${v.toFixed(2)} s` });
    const stats: [string, MessageKey][] = [
      ['fps', 'stat.fps'],
      ['frame', 'stat.frame'],
      ['steps', 'stat.steps'],
      ['physics', 'stat.physics'],
      ['cfl', 'stat.cfl'],
      ['grid', 'stat.grid'],
      ['render', 'stat.render'],
      ['water', 'stat.water'],
      ['waterBalance', 'stat.waterBalance'],
      ['sources', 'stat.sources'],
      ['sediment', 'stat.sediment'],
      ['sedBalance', 'stat.sedBalance'],
      ['depth', 'stat.depth'],
      ['gpu', 'stat.gpu'],
      ['format', 'stat.format'],
      ['ext', 'stat.ext'],
    ];
    for (const [k, key] of stats) this.stat(body, k, t(key));
  }

  setStat(key: string, value: string): void {
    const e = this.statEls.get(key);
    if (e && e.textContent !== value) e.textContent = value;
  }

  /** 外部から設定が変わったときに表示を合わせる */
  refresh(): void {
    for (const u of this.updaters) u();
    this.playButton.textContent = this.s.simulation.playing ? t('sim.pause') : t('sim.play');
    this.damButton.disabled = this.s.terrain.preset !== 'damBreak';
  }
}
