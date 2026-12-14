// Обновление базы цен: версия базы, проверка перед заменой, проверка наличия новой базы, канал загрузки.
// Правила те же, что у серверной проверки (price_research/validate_prices.py): при критической проблеме
// новая база не применяется и остаётся предыдущая рабочая версия. Цены не дополняются и не исправляются.
import { normalizePriceDb } from './pricing.js';

const UNITS = new Set(['g', 'ml', 'pcs']);
const DAY = 86400000;

/** Пороговые значения проверки (одинаковые на устройстве и в GitHub Actions). */
export const LIMITS = {
  minOffers: 100,          // меньше — база явно неполная
  minOffersShare: 0.6,     // новая база должна содержать не меньше 60 % предложений предыдущей
  minChainShare: 0.4,      // по каждой сети предыдущей базы — не меньше 40 % её предложений
  minCoverageShare: 0.8,   // покрытие нужных рецептам продуктов — не меньше 80 % предыдущего
  maxBadUnitsShare: 0.05,  // предложений с ошибками в цене или единицах — не больше 5 %
  maxSuspiciousShare: 0.15, // цен, изменившихся больше чем втрое к предыдущей базе, — не больше 15 %
  suspiciousRatio: 3,
  maxAgeDays: 21,          // самая свежая цена старше — база устарела
  maxFutureDays: 2,
};

/** Идентификатор версии базы: дата формирования + число предложений (+ явная версия, если есть). */
export function priceVersion(db) {
  if (!db) return null;
  return db.version || `${db.generatedAt || 'нет даты'}|${(db.offers || []).length}`;
}

/** Более свежая из двух баз (по дате формирования). */
export function newerBase(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return String(a.generatedAt || '') >= String(b.generatedAt || '') ? a : b;
}

/** Продукты (productKey), которые нужны рецептам, — для проверки покрытия. */
export function requiredProductKeys(recipes, ingMap) {
  const keys = new Set();
  for (const r of recipes) for (const x of r.ingredients) {
    const ing = ingMap.get(x.id);
    if (ing && !ing.notCounted && ing.productKey) keys.add(ing.productKey);
  }
  return [...keys].sort();
}

function unitPrice(o) {
  if (o.isWeighted) return o.ppu || o.price;
  return o.price / o.packValue * (o.packUnit === 'pcs' ? 1 : 1000);
}

const groupKey = (o) => `${o.productKey}|${o.chain}|${o.isWeighted ? 'g' : o.packUnit}`;
// Ссылка у источника бывает общей для нескольких товаров, поэтому товар узнаём по названию и упаковке.
const itemKey = (o) => `${o.chain}|${o.name}|${o.isWeighted ? 'w' : o.packValue + o.packUnit}`;

/**
 * Проверка новой базы перед заменой рабочей.
 * @returns {{ ok: boolean, critical: string[], warnings: string[], stats: object }}
 */
export function checkBase(db, { prev = null, requiredKeys = [], today = new Date().toISOString().slice(0, 10) } = {}) {
  const critical = [], warnings = [];
  const stats = { offers: 0, chains: {}, coverage: 0, required: requiredKeys.length, badUnits: 0, suspicious: 0, latestDate: null };
  // 1. Структура
  if (!db || db.schema !== 'foodplanner-prices/1' || !Array.isArray(db.offers)) {
    return { ok: false, critical: ['Неверная структура файла: ожидается foodplanner-prices/1 со списком offers'], warnings, stats };
  }
  if (!db.generatedAt || Number.isNaN(Date.parse(db.generatedAt))) critical.push('Нет корректной даты формирования базы (generatedAt)');
  // 2. Единицы, цены, даты
  const good = [];
  const todayMs = Date.parse(today + 'T00:00:00Z');
  let future = 0, noDate = 0;
  for (const o of db.offers) {
    const okUnit = o && typeof o.productKey === 'string' && o.productKey && typeof o.chain === 'string' && o.chain
      && UNITS.has(o.packUnit) && o.packValue > 0 && o.price > 0 && Number.isFinite(o.price)
      && (!o.isWeighted || (o.ppu || o.price) > 0);
    if (!okUnit) { stats.badUnits++; continue; }
    if (!o.date || Number.isNaN(Date.parse(o.date))) noDate++;
    else {
      if (Date.parse(o.date.slice(0, 10) + 'T00:00:00Z') - todayMs > LIMITS.maxFutureDays * DAY) future++;
      if (!stats.latestDate || o.date > stats.latestDate) stats.latestDate = o.date.slice(0, 10);
    }
    good.push(o);
  }
  stats.offers = good.length;
  if (db.offers.length && stats.badUnits / db.offers.length > LIMITS.maxBadUnitsShare) {
    critical.push(`Ошибки в цене или единицах измерения у ${stats.badUnits} из ${db.offers.length} предложений`);
  } else if (stats.badUnits) warnings.push(`Отброшено предложений с ошибками в цене или единицах: ${stats.badUnits}`);
  if (future) critical.push(`Цены с датой в будущем: ${future}`);
  if (noDate) warnings.push(`Предложений без даты цены: ${noDate}`);
  if (!stats.latestDate) critical.push('Ни у одной цены нет даты актуальности');
  else {
    const age = Math.round((todayMs - Date.parse(stats.latestDate + 'T00:00:00Z')) / DAY);
    stats.ageDays = age;
    if (age > LIMITS.maxAgeDays) critical.push(`Самая свежая цена — ${stats.latestDate} (${age} дн. назад): база устарела`);
  }
  // 3. Количество предложений
  const prevGood = (prev?.offers || []).filter((o) => o && o.price > 0 && UNITS.has(o.packUnit));
  if (stats.offers < LIMITS.minOffers) critical.push(`Слишком мало предложений: ${stats.offers} (нужно не меньше ${LIMITS.minOffers})`);
  if (prevGood.length && stats.offers < prevGood.length * LIMITS.minOffersShare) {
    critical.push(`Предложений стало заметно меньше: ${stats.offers} вместо ${prevGood.length}`);
  }
  // 4. Торговые сети
  for (const o of good) stats.chains[o.chain] = (stats.chains[o.chain] || 0) + 1;
  const prevChains = {};
  for (const o of prevGood) prevChains[o.chain] = (prevChains[o.chain] || 0) + 1;
  for (const [ch, n] of Object.entries(prevChains)) {
    const now = stats.chains[ch] || 0;
    if (!now) critical.push(`Пропала сеть «${ch}» (было ${n} предложений)`);
    else if (now < n * LIMITS.minChainShare) critical.push(`Сеть «${ch}»: ${now} предложений вместо ${n}`);
  }
  if (!Object.keys(stats.chains).length) critical.push('В базе нет ни одной торговой сети');
  // 5. Покрытие продуктов, нужных рецептам
  const have = new Set(good.map((o) => o.productKey));
  stats.coverage = requiredKeys.filter((k) => have.has(k)).length;
  if (requiredKeys.length && prevGood.length) {
    const prevHave = new Set(prevGood.map((o) => o.productKey));
    const prevCov = requiredKeys.filter((k) => prevHave.has(k)).length;
    stats.prevCoverage = prevCov;
    if (stats.coverage < prevCov * LIMITS.minCoverageShare) critical.push(`Покрытие продуктов упало: ${stats.coverage} из ${requiredKeys.length} вместо ${prevCov}`);
    const lost = requiredKeys.filter((k) => prevHave.has(k) && !have.has(k));
    if (lost.length) warnings.push(`Пропали цены продуктов: ${lost.join(', ')}`);
  }
  // 6. Подозрительные цены: тот же товар (название + упаковка) подорожал или подешевел больше чем втрое;
  //    для нового товара — цена за кг/л/шт выходит за втрое расширенный диапазон цен этого продукта в той же сети.
  if (prevGood.length) {
    const same = new Map(), range = new Map();
    for (const o of prevGood) {
      same.set(itemKey(o), unitPrice(o));
      const k = groupKey(o), u = unitPrice(o), r = range.get(k);
      range.set(k, r ? [Math.min(r[0], u), Math.max(r[1], u)] : [u, u]);
    }
    const examples = [];
    for (const o of good) {
      const u = unitPrice(o), was = same.get(itemKey(o)), r = range.get(groupKey(o));
      const bad = was ? (u / was > LIMITS.suspiciousRatio || was / u > LIMITS.suspiciousRatio)
        : r ? (u > r[1] * LIMITS.suspiciousRatio || u < r[0] / LIMITS.suspiciousRatio) : false;
      if (bad) { stats.suspicious++; if (examples.length < 5) examples.push(`${o.name} (${o.chain})`); }
    }
    if (good.length && stats.suspicious / good.length > LIMITS.maxSuspiciousShare) {
      critical.push(`Слишком много резких изменений цен: ${stats.suspicious} из ${good.length}`);
    } else if (stats.suspicious) warnings.push(`Резкое изменение цены (больше чем втрое): ${stats.suspicious}, например: ${examples.join('; ')}`);
  }
  return { ok: critical.length === 0, critical, warnings, stats };
}

// ── Канал загрузки ─────────────────────────────────────────────────────────

/**
 * Откуда приложение берёт обновления базы цен.
 * builtin — файлы data/prices-meta.json и data/prices.json рядом с приложением (локальная версия на Mac
 *           или опубликованная версия, если публикация цен разрешена);
 * github  — закрытый репозиторий GitHub с базой цен; читается с ключом доступа «только чтение»,
 *           который хранится только на этом устройстве и не попадает в экспорт.
 */
export function channelRequest(channel, file, token) {
  if (channel?.kind === 'github' && channel.repo) {
    const repo = channel.repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    const branch = encodeURIComponent(channel.branch || 'main');
    return {
      url: `https://api.github.com/repos/${repo}/contents/data/${file}?ref=${branch}`,
      headers: { Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    };
  }
  return { url: `data/${file}`, headers: {} };
}

/**
 * Проверка наличия новой базы. fetchJson(url, headers) — fetch в браузере или подмена в тестах.
 * @returns {Promise<{status:'none'|'available'|'error', meta?:object, message:string}>}
 */
export async function checkForUpdate({ fetchJson, channel, token, current }) {
  let meta;
  try {
    const rq = channelRequest(channel, 'prices-meta.json', token);
    meta = await fetchJson(rq.url, rq.headers);
  } catch (e) {
    return { status: 'error', message: describeFetchError(e, channel) };
  }
  if (!meta || !meta.version) return { status: 'error', message: 'Файл состояния базы цен повреждён' };
  const curVersion = priceVersion(current);
  const newer = !current || (meta.version !== curVersion && String(meta.generatedAt || '') > String(current.generatedAt || ''));
  if (newer) return { status: 'available', meta, message: `Доступна база цен от ${meta.generatedAt?.slice(0, 10)}` };
  return { status: 'none', meta, message: 'Установлена последняя база цен' };
}

/** Скачивает базу, приводит к формату приложения и проверяет её. Ничего не заменяет само. */
export async function downloadBase({ fetchJson, channel, token, prev, requiredKeys, today }) {
  const rq = channelRequest(channel, 'prices.json', token);
  let raw;
  try { raw = await fetchJson(rq.url, rq.headers); } catch (e) { return { ok: false, critical: [describeFetchError(e, channel)], warnings: [] }; }
  let db;
  try { db = normalizePriceDb(raw); } catch (e) { return { ok: false, critical: [String(e.message || e)], warnings: [] }; }
  const check = checkBase(db, { prev, requiredKeys, today });
  return { ...check, db };
}

function describeFetchError(e, channel) {
  const m = String(e?.message || e);
  if (/401|403/.test(m)) return 'Нет доступа к базе цен: проверьте ключ доступа в настройках канала';
  if (/404/.test(m)) return channel?.kind === 'github' ? 'Файл базы цен не найден в репозитории' : 'Файл базы цен не опубликован вместе с приложением';
  if (/Failed to fetch|NetworkError|Load failed|offline/i.test(m)) return 'Нет связи с сервером: проверьте интернет';
  return 'Не удалось получить базу цен: ' + m;
}

/** Снимок стоимости меню при данной версии цен — чтобы предупредить об изменении суммы после обновления. */
export function costSnapshot(list, version) {
  return { version, total: list.knownTotal, unknown: list.unknown.length, complete: list.complete };
}
