// Список покупок: суммирование ингредиентов рациона, вычет домашних запасов,
// округление до целых упаковок, сравнение корзины по магазинам.
import { bestQuote, freshness, round2, toOfferUnits } from './pricing.js';

/** Суммарная потребность в ингредиентах по всем блюдам, которые нужно приготовить. */
export function aggregateNeeds(plan, recipesById) {
  const needs = new Map();
  if (!plan) return needs;
  for (const day of plan.days) {
    for (const entries of Object.values(day.meals)) {
      for (const e of entries) {
        if (!e.cook) continue;
        const r = recipesById.get(e.recipeId);
        if (!r) continue;
        addRecipe(needs, r, e.portions);
      }
    }
  }
  return needs;
}

export function addRecipe(needs, r, portions, sign = 1) {
  const k = portions / r.servings;
  for (const x of r.ingredients) {
    const v = (needs.get(x.id) || 0) + sign * x.qty * k;
    if (v <= 1e-6) needs.delete(x.id); else needs.set(x.id, v);
  }
}

export function pantryMap(pantry = []) {
  const m = new Map();
  for (const p of pantry) m.set(p.ingId, p);
  return m;
}

/**
 * Расчёт одной позиции списка покупок.
 * mode: 'cheapest' — самый выгодный товар среди chains; 'single' — только в chain.
 */
export function lineFor(ingId, need, ctx) {
  const { ingMap, index, pantry, mode, chains, chain, today } = ctx;
  const ing = ingMap.get(ingId);
  if (!ing || ing.notCounted) return null;
  const p = pantry.get(ingId);
  const unlimited = !!p?.unlimited;
  const fromPantry = unlimited ? need : Math.min(p?.qty || 0, need);
  const toBuy = Math.max(0, need - fromPantry);
  const line = {
    ingId, name: ing.name, unit: ing.unit, group: ing.group, need, fromPantry, toBuy,
    atHome: unlimited ? 'есть дома' : (p?.qty ? p.qty : 0), staple: !!ing.staple,
    status: 'ok', quote: null, chain: null, cost: 0, leftover: 0, reason: null, freshness: null,
  };
  if (toBuy <= 1e-6) {
    line.status = 'home';
    line.leftover = unlimited ? null : (p.qty - fromPantry);
    return line;
  }
  const use = mode === 'single' ? [chain] : chains;
  const q = bestQuote(ing, toBuy, index, use);
  if (!q) {
    line.status = 'unknown';
    line.reason = !ing.productKey && !index.offersFor(ingId).length
      ? 'Цена этого продукта не собирается — можно ввести вручную'
      : (mode === 'single' ? `Нет подтверждённой цены в «${chain}»` : 'Нет подтверждённой цены в выбранных магазинах');
    return line;
  }
  line.quote = q;
  line.chain = q.offer.chain;
  line.cost = q.cost;
  // Стоимость только того, что уйдёт в блюда (доля упаковки), — отдельно от цены покупки целых упаковок.
  const used = toOfferUnits(ing, toBuy, q.offer);
  line.usedCost = used && q.buyAmount ? round2(q.cost * Math.min(1, used / q.buyAmount)) : q.cost;
  line.leftover = q.leftover + (unlimited ? 0 : Math.max(0, (p?.qty || 0) - fromPantry));
  line.freshness = freshness(q.offer.date, today);
  return line;
}

export function buildShoppingList(needs, ctx) {
  const lines = [];
  for (const [ingId, need] of needs) {
    // Штучные продукты (яйца, лимоны…) покупаются целыми: 13,5 яйца → 14.
    const ing = ctx.ingMap.get(ingId);
    const n = ing?.unit === 'pcs' ? wholePcs(need) : need;
    const l = lineFor(ingId, n, ctx);
    if (l) { if (n !== need) l.exactNeed = need; lines.push(l); }
  }
  lines.sort((a, b) => (a.group || '').localeCompare(b.group || '', 'ru') || a.name.localeCompare(b.name, 'ru'));
  return summarize(lines);
}

/** Округление штучной потребности вверх до целого (с допуском на погрешность расчёта). */
export function wholePcs(q) { return Math.max(1, Math.ceil(q - 0.05)); }

export function summarize(lines) {
  const buy = lines.filter((l) => l.status === 'ok');
  const unknown = lines.filter((l) => l.status === 'unknown');
  const home = lines.filter((l) => l.status === 'home');
  const stale = buy.filter((l) => l.freshness && l.freshness.level !== 'fresh');
  return {
    lines, buy, unknown, home, stale,
    knownTotal: round2(buy.reduce((s, l) => s + l.cost, 0)),
    consumedTotal: round2(buy.reduce((s, l) => s + (l.usedCost ?? l.cost), 0)),
    complete: unknown.length === 0,
  };
}

/** Сравнение полной корзины: каждая сеть отдельно и «выгодный микс». */
export function compareStores(needs, ctx, chains) {
  const rows = chains.map((ch) => {
    const s = buildShoppingList(needs, { ...ctx, mode: 'single', chain: ch });
    return { chain: ch, total: s.knownTotal, unknown: s.unknown.length, items: s.buy.length, complete: s.complete, summary: s };
  });
  const mix = buildShoppingList(needs, { ...ctx, mode: 'cheapest', chains });
  const byChain = {};
  for (const l of mix.buy) byChain[l.chain] = (byChain[l.chain] || 0) + l.cost;
  return { rows, mix: { total: mix.knownTotal, unknown: mix.unknown.length, complete: mix.complete, byChain, summary: mix } };
}

/** Быстрая оценка стоимости корзины для планировщика (с кэшем). */
export function makeCostModel(ctx) {
  const cache = new Map();
  function itemCost(ingId, need) {
    if (need <= 1e-6) return { cost: 0, unknown: false };
    const key = ingId + '|' + Math.round(need * 10);
    let v = cache.get(key);
    if (!v) {
      const l = lineFor(ingId, need, ctx);
      v = !l ? { cost: 0, unknown: false } : { cost: l.cost, unknown: l.status === 'unknown' };
      cache.set(key, v);
    }
    return v;
  }
  function total(needs) {
    let cost = 0, unknown = 0;
    for (const [id, q] of needs) {
      const v = itemCost(id, q);
      cost += v.cost;
      if (v.unknown) unknown++;
    }
    return { cost: round2(cost), unknown };
  }
  /** Изменение стоимости при добавлении (sign=1) или удалении (sign=-1) рецепта. */
  function delta(needs, r, portions, sign = 1) {
    const k = portions / r.servings;
    let dCost = 0, dUnknown = 0;
    for (const x of r.ingredients) {
      const before = needs.get(x.id) || 0;
      const after = Math.max(0, before + sign * x.qty * k);
      const a = itemCost(x.id, before), b = itemCost(x.id, after);
      dCost += b.cost - a.cost;
      dUnknown += (b.unknown ? 1 : 0) - (a.unknown ? 1 : 0);
    }
    return { cost: dCost, unknown: dUnknown };
  }
  return { itemCost, total, delta };
}

/**
 * Стоимость блюда на заданное число порций.
 * consumed — цена того, что уйдёт в блюдо (доли упаковок); purchase — если покупать только для него целыми упаковками.
 * Если хотя бы у одного продукта нет подтверждённой цены, complete = false и суммы считаются неполными.
 */
export function recipeCost(r, portions, ctx) {
  const k = portions / r.servings;
  let consumed = 0, purchase = 0;
  const unknown = [];
  for (const x of r.ingredients) {
    const l = lineFor(x.id, x.qty * k, ctx);
    if (!l || l.status === 'home') continue;
    if (l.status === 'unknown') { unknown.push(l.name); continue; }
    consumed += l.usedCost ?? l.cost;
    purchase += l.cost;
  }
  return { consumed: round2(consumed), purchase: round2(purchase), perPortion: round2(consumed / portions), unknown, complete: unknown.length === 0 };
}
