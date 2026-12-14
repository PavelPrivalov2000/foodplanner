// Точка входа: загрузка данных, состояние, маршрутизация по hash, делегирование событий.
import { loadData } from './core/loader.js';
import { buildPriceIndex, normalizePriceDb } from './core/pricing.js';
import { buildContext, generatePlan, planReport, pinnedGroups } from './core/planner.js';
import { aggregateNeeds, buildShoppingList, recipeCost } from './core/shopping.js';
import { createStore, settingsHash, PRICES_PREV_KEY } from './core/store.js';
import { newerBase, priceVersion, checkForUpdate, downloadBase, requiredProductKeys, costSnapshot } from './core/priceupdate.js';
import { esc, icon, localToday } from './ui/util.js';
import { morph } from './ui/morph.js';
import * as Home from './ui/home.js';
import * as Wizard from './ui/wizard.js';
import * as Plan from './ui/plan.js';
import * as Recipes from './ui/recipes.js';
import * as Taste from './ui/taste.js';
import * as Shopping from './ui/shopping.js';
import * as Pantry from './ui/pantry.js';
import * as Settings from './ui/settings.js';
import * as Forms from './ui/forms.js';
import * as Missing from './ui/missing.js';

export const APP_VERSION = '1.5.1';

const NAV = [
  { route: 'home', label: 'Главная', icon: 'home' },
  { route: 'plan', label: 'Меню', icon: 'calendar' },
  { route: 'recipes', label: 'Рецепты', icon: 'book' },
  { route: 'shopping', label: 'Покупки', icon: 'cart' },
  { route: 'more', label: 'Ещё', icon: 'more' },
];
const MORE = [
  { route: 'taste', label: 'Мои вкусы', icon: 'taste' },
  { route: 'favorites', label: 'Избранное', icon: 'star' },
  { route: 'compare', label: 'Сравнение магазинов', icon: 'scale' },
  { route: 'missing', label: 'Недостающие цены', icon: 'tag' },
  { route: 'pantry', label: 'Запасы дома', icon: 'box' },
  { route: 'settings', label: 'Настройки', icon: 'settings' },
];

const SCREENS = {
  home: Home.render,
  setup: Wizard.render,
  plan: Plan.renderCalendar,
  day: Plan.renderDay,
  recipes: Recipes.renderCatalog,
  recipe: Recipes.renderRecipe,
  taste: Taste.renderTaste,
  favorites: Taste.renderFavorites,
  shopping: Shopping.renderList,
  compare: Shopping.renderCompare,
  pantry: Pantry.render,
  missing: Missing.render,
  settings: Settings.render,
  more: renderMore,
};

const ACTIONS = { ...Home.actions, ...Wizard.actions, ...Plan.actions, ...Recipes.actions, ...Taste.actions,
  ...Shopping.actions, ...Pantry.actions, ...Settings.actions, ...Forms.actions, ...Missing.actions };

const app = {
  version: APP_VERSION,
  data: null,
  state: null,
  store: createStore(window.localStorage),
  importedPrices: null,
  today: localToday(),
  ui: { catalog: { q: '', cat: 'all', onlyAllowed: true }, compareOpen: false, shoppingGroup: 'group' },
  cache: {},
  route: { name: 'home', params: [] },
  scrollMem: {},
  navStack: [typeof location !== 'undefined' ? (location.hash || '#/') : '#/'],
  navBack: false,

  /** Рабочая база цен: более свежая из встроенной и загруженной на этом устройстве. */
  prices() { return newerBase(this.importedPrices, this.data.basePrices); },
  activeIsImported() { return !!this.importedPrices && this.prices() === this.importedPrices; },
  priceUpdateAvailable: null,
  index() {
    return this.cache.index ||= buildPriceIndex(this.prices(), this.data.ingMap, this.state.manualPrices);
  },
  ctx() {
    return this.cache.ctx ||= buildContext({
      recipes: this.data.recipes, ingMap: this.data.ingMap, index: this.index(), settings: this.state.settings,
      prefs: this.state.prefs, pantry: this.state.pantry, today: this.today, shopping: this.state.shopping,
    });
  },
  needs() { return this.cache.needs ||= aggregateNeeds(this.state.plan, this.data.byId); },
  shoppingList() { return this.cache.list ||= buildShoppingList(this.needs(), this.ctx().costCtx); },
  /** Стоимость блюда (доли упаковок и покупка целыми упаковками) — с кэшем до следующего изменения. */
  recipeCost(r, portions = r.servings) {
    this.cache.rc ||= new Map();
    const key = r.id + (r._v || '') + '|' + portions;
    if (!this.cache.rc.has(key)) this.cache.rc.set(key, recipeCost(r, portions, this.ctx().costCtx));
    return this.cache.rc.get(key);
  },
  store_(name) { return this.data.stores.find((x) => x.name === name) || { name, mark: name[0], color: '#fff', bg: '#9a8f86' }; },
  report() {
    if (!this.state.plan) return null;
    return this.cache.report ||= planReport(this.state.plan, this.ctx(), this.state.planMeta?.problems || [], 0);
  },
  planOutdated() {
    return !!this.state.plan && this.state.planMeta?.settingsHash !== settingsHash(this.state.settings, this.state.prefs);
  },
  invalidate() { this.cache = {}; },
  pointerDown: false,
  pendingRender: false,
  requestRender() { if (this.pointerDown) this.pendingRender = true; else this.render(); },

  /** Изменить состояние, сохранить, пересчитать и перерисовать. */
  commit(fn, { render = true } = {}) {
    fn(this.state);
    this.store.save(this.state);
    this.invalidate();
    if (render) this.render();
  },

  generate({ newSeed = false } = {}) {
    if (newSeed) this.state.seed = (this.state.seed || 1) + 1;
    this.invalidate();
    const settings = { ...this.state.settings, startDate: this.state.settings.startDate || this.today };
    const { plan, report } = generatePlan({
      recipes: this.data.recipes, ingMap: this.data.ingMap, index: this.index(), settings,
      prefs: this.state.prefs, pantry: this.state.pantry, today: this.today, shopping: this.state.shopping,
      pinned: pinnedGroups(this.state.plan),
    }, this.state.seed || 1);
    this.commit((s) => {
      s.plan = plan;
      s.planMeta = { settingsHash: settingsHash(s.settings, s.prefs), problems: report.problems,
        optimizeSteps: report.optimizeSteps, generatedAt: new Date().toISOString() };
      s.shopping.checked = {};
    }, { render: false });
    return report;
  },

  /**
   * Ориентировочная стоимость закупки без ограничения бюджета: предварительное меню по текущим настройкам.
   * Сумма — только по подтверждённым ценам; продукты без цены считаются отдельно (расчёт неполный).
   */
  estimateBudget(mode) {
    const settings = { ...this.state.settings, budget: 0, startDate: this.state.settings.startDate || this.today };
    if (mode) settings.planMode = mode;
    const { report } = generatePlan({
      recipes: this.data.recipes, ingMap: this.data.ingMap, index: this.index(), settings,
      prefs: this.state.prefs, pantry: this.state.pantry, today: this.today, shopping: this.state.shopping,
    }, this.state.seed || 1);
    return { cost: report.knownCost, unknown: report.unknownCount, days: settings.period.days, mode: settings.planMode };
  },

  /** Сохранить загруженную базу. keepPrev — сохранить текущую рабочую базу для отката. */
  setImportedPrices(db, { keepPrev = false } = {}) {
    if (keepPrev) { const cur = this.prices(); if (cur && cur !== db) { try { this.store.savePrices(cur, PRICES_PREV_KEY); } catch { /* нет места */ } } }
    this.importedPrices = db;
    this.store.savePrices(db);
    if (db && this.state?.priceUpdate) { this.state.priceUpdate.importedAt = new Date().toISOString(); this.store.save(this.state); }
    this.invalidate();
  },
  hasPrevPrices() { return !!this.store.loadPrices(PRICES_PREV_KEY); },

  /**
   * Настроен ли источник автоматического обновления цен: закрытый репозиторий или файлы базы рядом с приложением
   * (локальная версия на Mac). В опубликованной версии без базы цен обновление ручное — импортом файла.
   */
  autoPrices() {
    const ch = this.state.priceChannel;
    return (ch?.kind === 'github' && !!ch.repo) || !!this.data.basePrices;
  },

  async fetchJson(url, headers = {}) {
    const r = await fetch(url, { cache: 'no-store', headers });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },

  /** Проверить, есть ли новая база цен. silent — без сообщений (автоматическая проверка при запуске). */
  async checkPrices({ silent = false } = {}) {
    if (!this.autoPrices()) {
      // Источник не настроен — это не ошибка: цены обновляются импортом файла.
      if (this.state.priceUpdate.lastCheckStatus === 'error') this.commit((s) => { s.priceUpdate.lastCheckStatus = null; s.priceUpdate.lastCheckMessage = ''; }, { render: !silent });
      if (!silent) this.toast('Автообновление не настроено — загрузите файл базы цен');
      return { status: 'manual' };
    }
    const res = await checkForUpdate({ fetchJson: (u, h) => this.fetchJson(u, h), channel: this.state.priceChannel,
      token: this.store.getToken(), current: this.prices() });
    this.priceUpdateAvailable = res.status === 'available' ? res.meta : null;
    this.commit((s) => {
      s.priceUpdate.lastCheckAt = new Date().toISOString();
      s.priceUpdate.lastCheckStatus = res.status;
      s.priceUpdate.lastCheckMessage = res.message;
      if (res.meta) s.priceUpdate.remote = { generatedAt: res.meta.generatedAt, latestDate: res.meta.latestDate, offers: res.meta.offers,
        lastSuccessAt: res.meta.lastSuccessAt || null, lastAttempt: res.meta.lastAttempt || null, source: res.meta.source || null };
    }, { render: !silent || res.status === 'available' });
    if (!silent) this.toast(res.message);
    return res;
  },

  /** Загрузить новую базу, проверить и только при успехе заменить рабочую. Меню не пересоздаётся. */
  async applyPriceUpdate() {
    const res = await downloadBase({ fetchJson: (u, h) => this.fetchJson(u, h), channel: this.state.priceChannel,
      token: this.store.getToken(), prev: this.prices(), requiredKeys: requiredProductKeys(this.data.recipes, this.data.ingMap), today: this.today });
    if (!res.ok) {
      this.priceUpdateAvailable = null;
      this.commit((s) => { s.priceUpdate.lastCheckStatus = 'error'; s.priceUpdate.lastCheckMessage = 'Новая база не применена: ' + res.critical.join('; '); });
      this.toast('Новая база цен не применена — оставлена прежняя');
      return res;
    }
    try { this.setImportedPrices(res.db, { keepPrev: true }); } catch (e) {
      this.toast('Не хватает места для базы цен на устройстве'); return { ok: false, critical: [String(e.message || e)] };
    }
    this.priceUpdateAvailable = null;
    this.commit((s) => {
      s.priceUpdate.lastSuccessAt = new Date().toISOString();
      s.priceUpdate.lastVersion = priceVersion(res.db);
      s.priceUpdate.lastCheckStatus = 'none';
      s.priceUpdate.lastCheckMessage = `Загружена база от ${String(res.db.generatedAt).slice(0, 10)}` + (res.warnings.length ? ` (замечаний: ${res.warnings.length})` : '');
    });
    this.toast('Цены обновлены. Меню не менялось — пересчитана только стоимость.');
    return res;
  },

  /**
   * Следит за версией базы цен. Если версия сменилась, а меню то же — запоминает, как изменилась сумма,
   * чтобы показать предупреждение. Само меню при обновлении цен не пересоздаётся.
   */
  trackPriceChange() {
    const db = this.prices();
    if (!this.state?.plan || !db) return;
    const v = priceVersion(db);
    const planAt = this.state.planMeta?.generatedAt || null;
    const snap = this.state.priceUpdate.snapshot;
    const now = { ...costSnapshot(this.shoppingList(), v), planAt };
    const same = (a, b) => a.total === b.total && a.unknown === b.unknown;
    if (!snap || snap.planAt !== planAt) { this.state.priceUpdate.snapshot = now; this.store.save(this.state); return; }
    if (snap.version === v) { if (!same(snap, now)) { this.state.priceUpdate.snapshot = now; this.store.save(this.state); } return; }
    this.state.priceUpdate.change = { from: snap.total, to: now.total, fromUnknown: snap.unknown, toUnknown: now.unknown,
      fromVersion: snap.version, toVersion: v, baseDate: String(db.generatedAt || '').slice(0, 10), at: new Date().toISOString() };
    this.state.priceUpdate.snapshot = now;
    this.store.save(this.state);
  },

  go(hash) { if (location.hash === hash) this.render(); else location.hash = hash; },

  toast(msg, action) {
    const box = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="toast-btn">${esc(action.label)}</button>` : ''}`;
    if (action) el.querySelector('button').onclick = () => { action.run(); el.remove(); };
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), action ? 6000 : 3200);
    setTimeout(() => el.remove(), action ? 6500 : 3700);
  },

  openSheet(html, { onMount, wide = false } = {}) {
    const root = document.getElementById('sheet');
    root.innerHTML = `<div class="sheet-backdrop" data-action="closeSheet"></div>
      <div class="sheet-panel ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
        <div class="sheet-grip"></div>
        <button class="icon-btn sheet-close" data-action="closeSheet" aria-label="Закрыть">${icon('close')}</button>
        <div class="sheet-body">${html}</div></div>`;
    root.classList.add('open');
    document.body.classList.add('noscroll');
    onMount?.(root.querySelector('.sheet-body'));
  },
  closeSheet() {
    const root = document.getElementById('sheet');
    root.classList.remove('open');
    document.body.classList.remove('noscroll');
    root.innerHTML = '';
  },
  confirm(text, okLabel = 'Да', danger = false) {
    return new Promise((resolve) => {
      this.openSheet(`<h3 class="sheet-title">${esc(text)}</h3>
        <div class="row gap end mt">
          <button class="btn ghost" data-confirm="0">Отмена</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" data-confirm="1">${esc(okLabel)}</button></div>`, {
        onMount: (body) => body.querySelectorAll('[data-confirm]').forEach((b) => {
          b.onclick = () => { this.closeSheet(); resolve(b.dataset.confirm === '1'); };
        }),
      });
    });
  },

  render() {
    this.pendingRender = false;
    const view = document.getElementById('view');
    const [name, ...params] = parseHash();
    let route = name || 'home';
    if (!this.state.onboarded && route !== 'setup' && route !== 'settings') route = 'setup';
    const sameRoute = this.route.name === route && this.route.params.join('/') === params.join('/');
    this.routeChanged = this.route.name !== route;
    this.route = { name: route, params };
    const fn = SCREENS[route] || Home.render;
    let html;
    try { this.trackPriceChange(); } catch (e) { console.warn('trackPriceChange', e); }
    try { html = fn(this, params); } catch (e) {
      console.error(e);
      html = `<div class="page"><div class="card warn-card"><b>Ошибка отображения экрана.</b><p class="muted">${esc(e.message)}</p>
        <a class="btn" href="#/home">На главную</a></div></div>`;
    }
    if (sameRoute && view.firstChild) {
      // Тот же экран: меняем только изменившиеся элементы — прокрутка, раскрытые блоки и фокус остаются на месте.
      morph(view, originNote() + html);
    } else {
      view.innerHTML = originNote() + html;
      // Возврат назад (например, из рецепта) — на прежнее место списка; переход вперёд — к началу экрана.
      const saved = this.navBack ? this.scrollMem[location.hash || '#/'] : null;
      window.scrollTo(0, saved || 0);
      if (!this.navBack && this.routeChanged) { view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); }
    }
    this.navBack = false;
    renderNav(this, route);
    if (route === 'taste') Taste.mount(this, view);
  },
};

/**
 * Основной адрес приложения — http://localhost:8765. Для браузера 127.0.0.1 и localhost — разные
 * источники с отдельным хранилищем, поэтому на 127.0.0.1 показываем подсказку о переносе данных
 * (экспорт здесь → импорт там). Автоматически ничего не переносится и не удаляется.
 */
export const MAIN_ORIGIN = 'http://localhost:8765';
function originNote() {
  if (typeof location === 'undefined' || location.hostname !== '127.0.0.1') return '';
  const url = MAIN_ORIGIN + location.pathname + location.hash;
  return `<div class="page origin-note"><div class="note warn">${icon('warn')}<div><b>Вы открыли приложение по адресу 127.0.0.1.</b>
    Основной адрес — <a href="${esc(url)}">localhost:8765</a>. Браузер хранит данные этих адресов раздельно.
    Чтобы перенести настройки и меню: нажмите «Экспорт в файл» здесь, затем откройте localhost:8765 и выберите «Импорт из файла» в разделе «Ещё → Настройки».
    <div class="row gap mt-s"><button class="btn small primary" data-action="exportData">${icon('download')} Экспорт в файл</button>
    <a class="btn small ghost" href="${esc(url)}">Открыть localhost:8765</a></div></div></div></div>`;
}

function parseHash() {
  return decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
}

function renderNav(app, route) {
  const nav = document.getElementById('tabbar');
  const hide = route === 'setup';
  nav.hidden = hide;
  document.body.classList.toggle('no-nav', hide);
  const inMore = MORE.some((m) => m.route === route) || route === 'more';
  const activeOf = (r) => r === route || (r === 'plan' && route === 'day') || (r === 'recipes' && route === 'recipe') || (r === 'more' && inMore);
  const list = matchMedia('(min-width: 900px)').matches ? [...NAV.filter((n) => n.route !== 'more'), ...MORE] : NAV;
  nav.innerHTML = `<div class="brand">${icon('pan')}<span>Меню <b>дома</b></span></div>` + list.map((n) => `
    <a href="#/${n.route}" class="tab ${activeOf(n.route) && !(n.route === 'more' && false) ? 'active' : ''}" ${activeOf(n.route) ? 'aria-current="page"' : ''}>
      ${icon(n.icon)}<span>${n.label}</span></a>`).join('');
}

function renderMore(app) {
  return `<div class="page">
    <header class="page-head"><h1>Ещё</h1></header>
    <div class="menu-list">${MORE.map((m) => `
      <a class="menu-item card" href="#/${m.route}">${icon(m.icon, 'accent')}<span>${m.label}</span>${icon('chevron', 'muted')}</a>`).join('')}
    </div>
    <p class="muted small center mt">Версия ${APP_VERSION} · данные хранятся только на этом устройстве</p>
  </div>`;
}

// ── События ────────────────────────────────────────────────────────────────
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const name = el.dataset.action;
  if (name === 'closeSheet') { app.closeSheet(); return; }
  const fn = ACTIONS[name];
  if (!fn) { console.warn('Нет действия', name); return; }
  if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
  fn(app, el.dataset, el, e);
});
document.addEventListener('pointerdown', () => { app.pointerDown = true; }, true);
const pointerEnd = () => {
  app.pointerDown = false;
  if (app.pendingRender) setTimeout(() => { if (app.pendingRender) app.render(); }, 30);
};
document.addEventListener('pointerup', pointerEnd, true);
document.addEventListener('pointercancel', pointerEnd, true);
document.addEventListener('change', (e) => Forms.onChange(app, e));
document.addEventListener('input', (e) => Forms.onInput(app, e));
document.addEventListener('toggle', (e) => {
  const k = e.target.dataset?.keep;
  if (!k) return;
  app.ui.open ||= new Set();
  if (e.target.open) app.ui.open.add(k); else app.ui.open.delete(k);
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') app.closeSheet(); });
// Если файл изображения блюда не загрузился, убираем его — под ним уже нарисована иконка категории.
document.addEventListener('error', (e) => { const t = e.target; if (t?.tagName === 'IMG' && t.closest('.photo')) t.remove(); }, true);
// Запоминаем прокрутку каждого экрана и отличаем «назад» от перехода вперёд — чтобы возвращаться на то же место.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('scroll', () => { app.scrollMem[location.hash || '#/'] = window.scrollY; }, { passive: true });
window.addEventListener('hashchange', (e) => {
  const to = new URL(e.newURL).hash || '#/';
  const st = app.navStack;
  app.navBack = st.length > 1 && st[st.length - 2] === to;
  if (app.navBack) st.pop(); else { st.push(to); if (st.length > 50) st.shift(); }
  app.navCount = (app.navCount || 0) + 1;
  app.closeSheet();
  app.render();
});
let lastWide = matchMedia('(min-width: 900px)').matches;
window.addEventListener('resize', () => {
  const wide = matchMedia('(min-width: 900px)').matches;
  if (wide !== lastWide) { lastWide = wide; renderNav(app, app.route.name); }
});

// ── Запуск ─────────────────────────────────────────────────────────────────
async function boot() {
  const readJson = async (p) => {
    const r = await fetch(p, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${p}: ${r.status}`);
    return r.json();
  };
  try {
    app.data = await loadData(readJson);
  } catch (e) {
    document.getElementById('view').innerHTML = `<div class="page"><div class="card warn-card">
      <b>Не удалось загрузить данные приложения</b><p class="muted">${esc(e.message)}</p></div></div>`;
    return;
  }
  app.state = app.store.load();
  const imp = app.store.loadPrices();
  if (imp) { try { app.importedPrices = normalizePriceDb(imp); } catch { app.importedPrices = null; } }
  document.getElementById('splash')?.remove();
  app.render();
  registerSW();
  try { navigator.storage?.persist?.(); } catch { /* браузер может не поддерживать */ }
  // Автоматическая проверка новой базы цен — не чаще раза в 12 часов и только при наличии сети.
  const last = Date.parse(app.state.priceUpdate.lastCheckAt || 0) || 0;
  if (app.autoPrices() && navigator.onLine !== false && Date.now() - last > 12 * 3600e3) setTimeout(() => app.checkPrices({ silent: true }).catch(() => {}), 1500);
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const ask = (w) => app.toast('Доступна новая версия приложения', {
      label: 'Обновить', run: () => w.postMessage('skipWaiting') });
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w);
      });
    });
  }).catch((e) => console.warn('SW', e));
  // Перезагрузка нужна только при переходе на новую версию. При самом первом открытии сайта service worker
  // начинает управлять страницей впервые — перезагружать её не нужно (иначе пропадёт начатая настройка).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return; reloaded = true; location.reload();
  });
}

window.__app = app; // для отладки и браузерных проверок
boot();
