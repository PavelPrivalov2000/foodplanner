// Хранилище состояния: localStorage + версия схемы с миграциями, экспорт/импорт JSON.
// Обновление приложения не трогает пользовательские данные: перед миграцией делается резервная копия.
import { complexityFromLevel } from './filters.js';
import { EQUIPMENT, METHODS } from './constants.js';
import { syncPeople } from './nutrition.js';

export const STATE_KEY = 'foodplanner:v1';
export const PRICES_KEY = 'foodplanner:v1:prices';
export const BACKUP_KEY = 'foodplanner:backup';
// Предыдущая рабочая база цен (для отката) и ключ доступа к закрытому каналу цен — только на этом устройстве.
export const PRICES_PREV_KEY = 'foodplanner:v1:prices-prev';
export const TOKEN_KEY = 'foodplanner:v1:price-token';
export const SCHEMA = 2;

const STAPLES = ['salt', 'black_pepper', 'bay_leaf', 'paprika', 'vinegar'];

export function defaultSettings() {
  return {
    city: 'Санкт-Петербург',
    chains: ['Лента', 'Дикси', 'Пятёрочка'],
    adults: 2,
    children: 0,
    // Ориентир энергии на каждого взрослого (ккал/день) и возраст каждого ребёнка (энергия по возрасту).
    adultKcal: [2000, 2000],
    childAges: [],
    childKcal: [],
    planMode: 'balanced',
    period: { kind: 'week', days: 7 },
    startDate: null, // null — с сегодняшнего дня
    budget: 0,
    meals: {
      breakfast: { on: true, adults: null, children: null },
      lunch: { on: true, adults: null, children: null },
      dinner: { on: true, adults: null, children: null },
      snack: { on: false, adults: null, children: null },
    },
    restrictions: [],
    allergiesNote: '',
    dislikedIngredients: [],
    equipment: ['stove', 'oven', 'microwave'],
    methods: Object.keys(METHODS),
    complexity: complexityFromLevel(2),
    batch: { on: true, maxDays: 2 },
  };
}

export function defaultState() {
  return {
    schema: SCHEMA,
    onboarded: false,
    wizardStep: 0,
    settings: defaultSettings(),
    prefs: { ratings: {}, favorites: [], history: [] },
    plan: null,
    planMeta: null, // { settingsHash, report, generatedAt }
    shopping: { checked: {}, mode: 'cheapest', chain: null },
    pantry: STAPLES.map((id) => ({ ingId: id, qty: 0, unlimited: true })),
    manualPrices: [],
    // Обновление цен: канал, последняя проверка и загрузка, снимок суммы меню для предупреждения об изменении.
    priceChannel: { kind: 'builtin', repo: '', branch: 'main' },
    priceUpdate: { lastCheckAt: null, lastCheckStatus: null, lastCheckMessage: '', lastSuccessAt: null, lastVersion: null,
      snapshot: null, change: null },
    seed: 1,
    updatedAt: null,
  };
}

/** Миграции по номеру схемы. Каждая функция принимает состояние версии N и возвращает N+1. */
const MIGRATIONS = {
  // Этап 3: вместо «детской порции в процентах» — энергия каждого человека; режим составления рациона.
  1: (s) => {
    const st = { ...(s.settings || {}) };
    delete st.childCoef;
    st.planMode = st.planMode || 'balanced';
    syncPeople(st);
    return { ...s, settings: st, schema: 2 };
  },
};

/** Приводит любое сохранённое состояние к текущей схеме, добавляя недостающие поля по умолчанию. */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object') return defaultState();
  let s = { ...raw };
  let v = Number(s.schema) || 1;
  while (v < SCHEMA && MIGRATIONS[v]) { s = MIGRATIONS[v](s); v = s.schema; }
  if (v > SCHEMA) throw new Error('Файл создан более новой версией приложения');
  const d = defaultState();
  const out = { ...d, ...s, schema: SCHEMA };
  out.settings = syncPeople(deepFill(d.settings, s.settings || {}));
  out.prefs = { ...d.prefs, ...(s.prefs || {}) };
  out.shopping = { ...d.shopping, ...(s.shopping || {}) };
  if (!Array.isArray(out.pantry)) out.pantry = d.pantry;
  if (!Array.isArray(out.manualPrices)) out.manualPrices = [];
  out.priceChannel = { ...d.priceChannel, ...(s.priceChannel || {}) };
  out.priceUpdate = { ...d.priceUpdate, ...(s.priceUpdate || {}) };
  return out;
}

function deepFill(def, val) {
  if (Array.isArray(def)) return Array.isArray(val) ? val : def;
  if (def && typeof def === 'object') {
    const o = { ...def };
    for (const k of Object.keys(val || {})) {
      o[k] = k in def && def[k] !== null && typeof def[k] === 'object' ? deepFill(def[k], val[k]) : val[k];
    }
    return o;
  }
  return val ?? def;
}

export function createStore(storage) {
  function load() {
    let raw = null;
    try { raw = JSON.parse(storage.getItem(STATE_KEY) || 'null'); } catch { raw = null; }
    if (raw && Number(raw.schema) !== SCHEMA) storage.setItem(BACKUP_KEY, JSON.stringify(raw));
    return migrate(raw);
  }
  function save(state) {
    state.updatedAt = new Date().toISOString();
    storage.setItem(STATE_KEY, JSON.stringify(state));
  }
  function loadPrices(key = PRICES_KEY) {
    try { return JSON.parse(storage.getItem(key) || 'null'); } catch { return null; }
  }
  function savePrices(db, key = PRICES_KEY) {
    if (db) storage.setItem(key, JSON.stringify(db)); else storage.removeItem(key);
  }
  function getToken() { try { return storage.getItem(TOKEN_KEY) || ''; } catch { return ''; } }
  function setToken(t) { if (t) storage.setItem(TOKEN_KEY, t); else storage.removeItem(TOKEN_KEY); }
  function reset() {
    storage.removeItem(STATE_KEY);
    storage.removeItem(PRICES_KEY);
    storage.removeItem(PRICES_PREV_KEY);
    storage.removeItem(TOKEN_KEY);
  }
  return { load, save, loadPrices, savePrices, getToken, setToken, reset };
}

/**
 * Файл переноса данных. В него входят настройки, вкусы, меню, запасы, свои цены и (по желанию) рабочая база цен —
 * чтобы на новом устройстве сразу считалась стоимость. Ключ доступа к каналу цен в файл не попадает.
 */
export function exportJson(state, importedPrices) {
  return JSON.stringify({ app: 'FoodPlanner', format: 2, exportedAt: new Date().toISOString(), state, importedPrices: importedPrices || null }, null, 1);
}

export function parseImport(text) {
  const obj = JSON.parse(text);
  if (obj?.app !== 'FoodPlanner' || !obj.state) throw new Error('Это не файл экспорта FoodPlanner');
  return { state: migrate(obj.state), importedPrices: obj.importedPrices || null };
}

/** Короткий отпечаток настроек, влияющих на рацион, — чтобы предложить пересоздать меню после изменений. */
export function settingsHash(settings, prefs) {
  const s = JSON.stringify([settings, prefs?.ratings, prefs?.favorites]);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

export const ALL_EQUIPMENT = Object.keys(EQUIPMENT);
