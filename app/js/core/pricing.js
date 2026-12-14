// Цены: индекс предложений, расчёт стоимости с округлением до целых упаковок, свежесть данных.
// Правило: цена либо подтверждена (выгрузка источника или ручной ввод), либо её нет. Ничего не выдумываем.
import { PRICE_STALE_DAYS, PRICE_VERY_STALE_DAYS } from './constants.js';

const DAY = 86400000;

export function daysBetween(isoDate, today) {
  if (!isoDate) return null;
  const a = Date.parse(isoDate.slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(today.slice(0, 10) + 'T00:00:00Z');
  return Math.round((b - a) / DAY);
}

export function freshness(isoDate, today) {
  const d = daysBetween(isoDate, today);
  if (d === null) return { level: 'unknown', days: null, label: 'дата неизвестна' };
  if (d > PRICE_VERY_STALE_DAYS) return { level: 'very_stale', days: d, label: `устарела: ${d} дн.` };
  if (d > PRICE_STALE_DAYS) return { level: 'stale', days: d, label: `${d} дн. назад` };
  return { level: 'fresh', days: d, label: d <= 0 ? 'сегодня' : `${d} дн. назад` };
}

/** Приводит базу цен любого поддерживаемого формата к формату приложения. */
export function normalizePriceDb(raw) {
  if (!raw) throw new Error('Пустой файл цен');
  if (raw.schema === 'foodplanner-prices/1' && Array.isArray(raw.offers)) return { ...raw, offers: raw.offers.map(inferWeighted) };
  // Сырой файл модуля сбора (price_research/data/prices_*.json, schema_version 1.0)
  if (raw.schema_version && Array.isArray(raw.records)) {
    return {
      schema: 'foodplanner-prices/1',
      city: raw.city,
      source: 'Шопоклик (публичные страницы)',
      sourceUrl: 'https://spb.shopoclick.ru',
      attribution: 'Цены: Шопоклик',
      generatedAt: raw.generated_at,
      offers: raw.records.map(recordToOffer).filter(Boolean).map(inferWeighted),
    };
  }
  throw new Error('Неизвестный формат файла цен');
}

export function recordToOffer(r) {
  if (r.price == null || !r.pack_unit) return null;
  return {
    productKey: r.product_key, chain: r.chain, store: r.store_label, name: r.name, brand: r.brand,
    packValue: r.is_weighted ? 1000 : r.pack_value, packUnit: r.pack_unit, isWeighted: !!r.is_weighted,
    price: r.price, ppu: r.price_per_unit, ppuBasis: r.price_per_unit_basis,
    date: r.price_date, url: r.url, belowUsual: r.below_usual, source: r.source,
  };
}

const SIZE_IN_NAME = /\d+([.,]\d+)?\s*(г|гр|кг|мл|л|шт)(?![а-яё])/i;

/**
 * Товары «на развес», у которых источник указал цену за 100 г или 1 кг без размера упаковки
 * (в названии нет веса), считаются развесными: покупаются с шагом 100 г, а не целыми «упаковками по 100 г».
 * Цена за кг при этом берётся из источника, ничего не придумывается.
 */
export function inferWeighted(o) {
  if (o.isWeighted || o.packUnit !== 'g' || !(o.packValue === 100 || o.packValue === 1000)) return o;
  if (SIZE_IN_NAME.test(o.name || '')) return o;
  const ppu = o.ppuBasis === 'kg' && o.ppu ? o.ppu : o.price * (1000 / o.packValue);
  return { ...o, isWeighted: true, packValue: 1000, ppu, price: ppu, inferredWeighted: true };
}

/** Индекс: ингредиент -> предложения. Ручные цены пользователя имеют приоритет в своей сети. */
export function buildPriceIndex(priceDb, ingMap, manualPrices = []) {
  const byKey = new Map();
  for (const o of priceDb?.offers || []) {
    if (!byKey.has(o.productKey)) byKey.set(o.productKey, []);
    byKey.get(o.productKey).push(o);
  }
  const manualByIng = new Map();
  for (const m of manualPrices) {
    const ing = ingMap.get(m.ingId);
    if (!ing || !(m.price > 0) || !(m.packValue > 0)) continue;
    const offer = {
      productKey: ing.productKey, chain: m.chain, store: m.chain, name: m.name || ing.name, brand: null,
      packValue: m.isWeighted ? 1000 : m.packValue, packUnit: m.isWeighted ? 'g' : (m.packUnit || ing.unit),
      isWeighted: !!m.isWeighted, price: m.price, ppu: m.isWeighted ? m.price : null,
      date: m.date, url: null, source: 'manual', manualId: m.id, use: m.use === 'store' ? 'store' : 'manual',
    };
    if (!manualByIng.has(m.ingId)) manualByIng.set(m.ingId, []);
    manualByIng.get(m.ingId).push(offer);
  }
  const baseFor = (ingId, chain) => {
    const ing = ingMap.get(ingId);
    const base = ing?.productKey ? (byKey.get(ing.productKey) || []) : [];
    return base.filter((o) => !chain || o.chain === chain);
  };
  return {
    meta: priceDb ? { source: priceDb.source, sourceUrl: priceDb.sourceUrl, attribution: priceDb.attribution,
      generatedAt: priceDb.generatedAt, city: priceDb.city, latestDate: latestDate(priceDb) } : null,
    /**
     * Ручная цена заменяет базу в своей сети. Если у ручной цены выбрано «использовать цену магазина»
     * (use: 'store') и в базе появилась подтверждённая цена этой сети, берётся цена базы; иначе — ручная.
     */
    offersFor(ingId, chain) {
      const base = baseFor(ingId, chain);
      const baseChains = new Set(base.map((o) => o.chain));
      const manual = (manualByIng.get(ingId) || [])
        .filter((o) => (!chain || o.chain === chain) && !(o.use === 'store' && baseChains.has(o.chain)));
      const manualChains = new Set(manual.map((o) => o.chain));
      const fromDb = base.filter((o) => !manualChains.has(o.chain));
      return [...manual, ...fromDb];
    },
    /** Только предложения базы (без ручных цен) — для сравнения «моя цена / цена магазина». */
    baseOffersFor: baseFor,
    chains() {
      return [...new Set((priceDb?.offers || []).map((o) => o.chain))];
    },
    /** Сколько продуктов справочника имеют цену в сети. */
    offerCount(chain) {
      return new Set((priceDb?.offers || []).filter((o) => o.chain === chain).map((o) => o.ingId || o.productKey)).size;
    },
  };
}

function latestDate(db) {
  let best = null;
  for (const o of db.offers || []) if (o.date && (!best || o.date > best)) best = o.date;
  return best;
}

/** Перевод потребности ингредиента в единицы упаковки предложения. null — несовместимо. */
export function toOfferUnits(ing, qty, offer) {
  const u = ing.unit, pu = offer.packUnit;
  if (u === pu) return qty;
  if (u === 'ml' && pu === 'g') return qty * (ing.density || 1);
  if (u === 'g' && pu === 'ml') return qty / (ing.density || 1);
  if (u === 'pcs' && pu === 'g' && ing.gramsPerUnit) return qty * ing.gramsPerUnit;
  return null;
}

/** Стоимость покупки нужного количества по одному предложению. */
export function quoteOffer(ing, needQty, offer) {
  const need = toOfferUnits(ing, needQty, offer);
  if (need === null || need <= 0) return null;
  if (offer.isWeighted) {
    const ppu = offer.ppu ?? offer.price;
    const buy = Math.ceil(need / 100 - 1e-9) * 100; // развес: взвешиваем с шагом 100 г
    return { offer, packs: null, buyAmount: buy, cost: round2(buy / 1000 * ppu),
      leftover: buy - need, packPrice: ppu, unitLabel: 'кг' };
  }
  const packs = Math.max(1, Math.ceil(need / offer.packValue - 1e-9));
  return { offer, packs, buyAmount: packs * offer.packValue, cost: round2(packs * offer.price),
    leftover: packs * offer.packValue - need, packPrice: offer.price, unitLabel: 'уп.' };
}

/** Лучшее предложение для количества в одной сети (или среди списка сетей). */
export function bestQuote(ing, needQty, index, chains) {
  let best = null;
  const better = (q) => !best || q.cost < best.cost - 0.001 || (Math.abs(q.cost - best.cost) < 0.001 && q.leftover < best.leftover);
  for (const chain of chains) {
    const offers = index.offersFor(ing.id, chain);
    for (const offer of offers) {
      const q = quoteOffer(ing, needQty, offer);
      if (q && better(q)) best = q;
    }
    if (offers.length > 1) { const m = mixedQuote(ing, needQty, offers); if (m && m.cost < (best?.cost ?? Infinity) - 1) best = m; }
  }
  return best;
}

/**
 * Две разные фасовки одного продукта в одном магазине (например, 900 г + 450 г) — если так дешевле,
 * чем брать несколько одинаковых упаковок. В списке покупок это одна строка с обеими фасовками.
 */
export function mixedQuote(ing, needQty, offers) {
  const list = offers.filter((o) => !o.isWeighted && o.packValue > 0 && o.price > 0);
  let best = null;
  for (let i = 0; i < list.length; i++) for (let j = 0; j < list.length; j++) {
    const A = list[i], B = list[j];
    if (i === j || A.packUnit !== B.packUnit || A.packValue < B.packValue) continue;
    const need = toOfferUnits(ing, needQty, A);
    if (need === null || need <= 0) continue;
    const maxA = Math.ceil(need / A.packValue - 1e-9);
    for (let a = 1; a < maxA; a++) {
      const b = Math.max(1, Math.ceil((need - a * A.packValue) / B.packValue - 1e-9));
      const cost = round2(a * A.price + b * B.price);
      const amount = a * A.packValue + b * B.packValue;
      if (!best || cost < best.cost - 0.001) {
        best = { offer: A, packs: a + b, buyAmount: amount, cost, leftover: amount - need, packPrice: A.price, unitLabel: 'уп.',
          parts: [{ offer: A, packs: a }, { offer: B, packs: b }] };
      }
    }
  }
  return best;
}

export function round2(x) { return Math.round(x * 100) / 100; }
