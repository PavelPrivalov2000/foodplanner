// Автоматическое составление рациона без ИИ: детерминированный подбор с оценкой блюд + локальная оптимизация бюджета.
//
// Принципы:
//  * порции и приёмы пищи не урезаются ради бюджета — меняются только блюда;
//  * стоимость считается по реальной корзине: с упаковками, запасами дома и выбранными магазинами;
//  * продукты без подтверждённой цены не получают выдуманную стоимость; планировщик лишь
//    предпочитает блюда, у которых цены известны (штраф в оценке, а не в рублях);
//  * цена — не единственная цель: учитываются разнообразие (белок, гарнир, основные продукты за день
//    и за неделю), овощи и фрукты, энергия, белок, клетчатка и ограничение колбасных изделий.
import { MEAL_ORDER } from './constants.js';
import { checkRecipe } from './filters.js';
import { addRecipe, makeCostModel, pantryMap } from './shopping.js';
import { portionsFor as portionsForN, mealTarget, planNutrition, dayNutrition, REF_KCAL } from './nutrition.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Режимы составления рациона. Коэффициенты — веса в оценке блюда. */
export const PLAN_MODES = {
  economy: {
    name: 'Максимальная экономия', short: 'Экономия',
    hint: 'Самые доступные блюда',
    cost: 3.5, variety: 0.55, nutrition: 0.6, unknown: 4, fruitUnknown: 3, maxUsesPerWeek: 3, processedPerWeek: 2, maxDaysPerWeek: 4, proteinDaysPerWeek: 5, cannedDaysPerWeek: 3, extras: 'energy',
  },
  balanced: {
    name: 'Сбалансированное домашнее питание', short: 'Баланс',
    hint: 'Разные белки и гарниры, овощи каждый день',
    cost: 1.1, variety: 1, nutrition: 1, unknown: 3, fruitUnknown: 1, maxUsesPerWeek: 2, processedPerWeek: 1, maxDaysPerWeek: 3, proteinDaysPerWeek: 4, cannedDaysPerWeek: 2, extras: 'full',
  },
  variety: {
    name: 'Максимальное разнообразие', short: 'Разнообразие',
    hint: 'Почти без повторов за неделю',
    cost: 0.5, variety: 1.7, nutrition: 1, unknown: 2.5, fruitUnknown: 1, maxUsesPerWeek: 1, processedPerWeek: 1, maxDaysPerWeek: 2, proteinDaysPerWeek: 4, cannedDaysPerWeek: 2, extras: 'full',
  },
};

/** Ориентир сытности приёма пищи на взрослого (2000 ккал/день), для обратной совместимости. */
export const MEAL_KCAL = { breakfast: 500, lunch: 700, dinner: 560, snack: 240 };
export const DAY_KCAL_LOW = 1500;
const kcalOf = (r) => r?.nutrition?.kcal || 0;

export function addDays(iso, n) {
  const d = new Date(iso.slice(0, 10) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const portionsFor = portionsForN;

export function activeMeals(settings) {
  return MEAL_ORDER.filter((m) => settings.meals[m]?.on);
}

/** Какие блюда могут закрыть приём пищи. */
function rolesFor(meal) {
  if (meal === 'breakfast' || meal === 'snack') return { complete: ['complete', 'side', 'soup'], main: false };
  return { complete: ['complete', 'soup'], main: true };
}

/** Дополнения к лёгкому приёму пищи: салат или овощной гарнир к обеду/ужину, фрукт или салат к завтраку. */
function isExtraFor(r, meal) {
  if (meal === 'lunch' || meal === 'dinner') {
    return r.role === 'side' && (r.category === 'salad' || r.category === 'veg') && r.mealTypes.some((m) => m === 'lunch' || m === 'dinner');
  }
  if (meal === 'breakfast') {
    return (r.category === 'snack' && r.fruitG >= 100 && r.ingredientCount <= 2) || (r.category === 'salad' && r.mealTypes.includes('breakfast'));
  }
  return false;
}

export function buildContext({ recipes, ingMap, index, settings, prefs, pantry, today, shopping }) {
  const allowed = recipes.filter((r) => checkRecipe(r, settings, prefs).ok);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const chains = settings.chains?.length ? settings.chains : index.chains();
  const mode = shopping?.mode === 'single' ? 'single' : 'cheapest';
  const chain = shopping?.chain && chains.includes(shopping.chain) ? shopping.chain : chains[0];
  const costCtx = { ingMap, index, pantry: pantryMap(pantry), mode, chains, chain, today };
  const cost = makeCostModel(costCtx);
  const unk = new Map();
  /** Сколько ингредиентов блюда не имеют подтверждённой цены (и не лежат дома). */
  const unknownIngs = (r) => {
    if (!unk.has(r.id)) {
      const list = r.ingredients.filter((x) => cost.itemCost(x.id, x.qty).unknown);
      const fruit = list.filter((x) => ingMap.get(x.id)?.cls === 'fruit');
      // «мелочь»: чеснок, зелень, лимон — до 15 г на порцию. Цена всё равно неизвестна (итог неполный),
      // но такое блюдо не стоит исключать из выбора так же строго, как блюдо без цены на основной продукт.
      const minor = list.filter((x) => ingMap.get(x.id)?.cls !== 'fruit' && ingMap.get(x.id)?.unit === 'g' && x.qty / (r.servings || 1) <= 15);
      unk.set(r.id, { n: list.length, fruit: fruit.length, minor: minor.length });
    }
    return unk.get(r.id).n;
  };
  const unknownFruit = (r) => { unknownIngs(r); return unk.get(r.id).fruit; };
  const unknownMinor = (r) => { unknownIngs(r); return unk.get(r.id).minor; };
  const planMode = PLAN_MODES[settings.planMode] ? settings.planMode : 'balanced';
  return { recipes, allowed, byId, ingMap, index, settings, prefs: prefs || {}, pantry, today, costCtx, cost,
    unknownIngs, unknownFruit, unknownMinor, planMode, modeCfg: PLAN_MODES[planMode] };
}

function prefScore(r, prefs) {
  let s = 0;
  if (prefs.favorites?.includes(r.id)) s += 4;
  if (prefs.ratings?.[r.id] === 'like') s += 2.5;
  return s;
}

function candidatesFor(meal, ctx) {
  const roles = rolesFor(meal);
  const list = ctx.allowed.filter((r) => r.mealTypes.includes(meal));
  return {
    complete: list.filter((r) => roles.complete.includes(r.role)),
    mains: roles.main ? list.filter((r) => r.role === 'main') : [],
    sides: roles.main ? ctx.allowed.filter((r) => r.role === 'side' && r.mealTypes.includes(meal)) : [],
    extras: ctx.allowed.filter((r) => isExtraFor(r, meal)),
  };
}

function batchSpan(r, d, meal, grid, ctx) {
  const b = ctx.settings.batch;
  if (!b?.on || !r.batch?.ok) return 1;
  const max = Math.min(r.batch.maxDays, b.maxDays || 3, grid.length - d);
  let k = 1;
  while (k < max && !grid[d + k][meal]) k++;
  return k;
}

/** Учёт того, что уже стоит в рационе по дням (для разнообразия). */
function newDayState() {
  return { protein: new Map(), base: new Map(), ings: new Set(), cats: new Set(), processed: 0, kcal: 0, veg: 0, fruit: 0, p: 0, f: 0, fib: 0, fish: 0 };
}
function bump(map, k) { if (k) map.set(k, (map.get(k) || 0) + 1); }
const MEATY = new Set(['chicken', 'turkey', 'pork', 'beef', 'offal', 'processed', 'canned_meat', 'semi', 'fish', 'canned_fish', 'seafood', 'surimi']);
const FISHY = new Set(['fish', 'canned_fish', 'seafood']);
const SOFT_BASE = new Set(['bread', 'flour']);
// Дешёвые «консервные» белки: ограничиваются строже, чтобы экономия не превращалась в тушёнку каждый день.
const CANNED = new Set(['canned_meat', 'canned_fish', 'processed', 'semi', 'surimi']);

/** Лимиты повторов в днях за период (не в приготовлениях: заготовка на 2 дня — это 2 дня одного блюда). */
function repeatLimits(M, days) {
  const k = Math.max(1, days / 7);
  return {
    recipe: Math.max(1, Math.round((M.maxDaysPerWeek || 3) * k)),
    side: Math.max(2, Math.round(((M.maxDaysPerWeek || 3) + 2) * k)),
    protein: (cls) => Math.max(1, Math.round((CANNED.has(cls) ? (M.cannedDaysPerWeek || 2) : (M.proteinDaysPerWeek || 4)) * k)),
  };
}
const limitedProtein = (cls) => cls && MEATY.has(cls);

/**
 * Генерация рациона. Возвращает { plan, report }.
 */
export function generatePlan(input, seed = 1) {
  const ctx = buildContext(input);
  const { settings, modeCfg: M } = ctx;
  const days = Math.max(1, Math.min(62, settings.period.days | 0));
  const meals = activeMeals(settings);
  const rnd = mulberry32(seed);
  const grid = Array.from({ length: days }, () => ({}));
  const ds = Array.from({ length: days }, newDayState);
  const needs = new Map();
  const lastUsed = new Map();
  const uses = new Map();
  const daysUsed = new Map(); // блюдо → дни, когда его едят (без дополнений)
  const protDays = new Map(); // класс белка основного блюда → дни
  const RL = repeatLimits(M, days);
  const catByMealDay = Array.from({ length: days }, () => ({}));
  let uid = 0;

  const totalPortions = meals.reduce((s, m) => s + portionsFor(settings, m), 0) * days;
  const perPortionBudget = settings.budget > 0 ? settings.budget / Math.max(1, totalPortions) : 0;
  const costWeight = perPortionBudget > 0 ? M.cost / perPortionBudget : M.cost * 0.008;
  const maxUses = Math.max(1, Math.round(M.maxUsesPerWeek * Math.max(1, days / 7)));
  const processedLimit = Math.max(1, Math.round(M.processedPerWeek * Math.max(1, days / 7)));
  let processedUsed = 0;

  const window = (d) => {
    const from = Math.max(0, d - 6), to = Math.min(days - 1, d + 1);
    const protein = new Map(), base = new Map();
    let fish = 0;
    for (let i = from; i <= to; i++) {
      for (const [k, v] of ds[i].protein) protein.set(k, (protein.get(k) || 0) + v);
      for (const [k, v] of ds[i].base) base.set(k, (base.get(k) || 0) + v);
      fish += ds[i].fish;
    }
    return { protein, base, fish };
  };

  /** Штрафы и бонусы за разнообразие для набора блюд items (основное + гарнир) в дни d..d+k-1. */
  const varietyScore = (items, d, meal, k) => {
    let s = 0;
    const prot = items.map((r) => r.proteinCls).filter(Boolean);
    const bases = items.map((r) => r.baseCls).filter(Boolean);
    const ingsList = items.flatMap((r) => r.mainIngs || []);
    const processed = items.some((r) => r.processed);
    for (let i = d; i < d + k; i++) {
      const st = ds[i];
      for (const p of prot) if (st.protein.has(p)) s -= MEATY.has(p) ? 3.2 : 2.2;
      for (const b of bases) if (st.base.has(b)) s -= SOFT_BASE.has(b) ? 0.8 : 2.6;
      for (const g of ingsList) if (st.ings.has(g)) s -= 1.2;
      for (const r of items) if (st.cats.has(r.category) && r.category !== 'salad') s -= 1.2;
      if (processed && st.processed > 0) s -= 9;
      // Полуфабрикаты и колбасные изделия в один день — перебор «быстрой» еды.
      if ((processed || prot.includes('semi')) && (st.processed > 0 || st.protein.has('semi'))) s -= 4;
      const prev = i > 0 ? catByMealDay[i - 1][meal] : null;
      if (prev && items[0].category === prev) s -= meal === 'breakfast' ? 1.4 : 2;
    }
    const w = window(d);
    for (const p of prot) if (MEATY.has(p) || p === 'egg') s -= 0.7 * (w.protein.get(p) || 0);
    for (const b of bases) if (!SOFT_BASE.has(b)) s -= 0.8 * (w.base.get(b) || 0);
    if (prot.some((p) => FISHY.has(p)) && w.fish === 0 && (meal === 'lunch' || meal === 'dinner')) s += 1.2;
    if (processed) s -= processedUsed >= processedLimit ? 8 : 1.5;
    return s * M.variety;
  };

  /**
   * Сытность и баланс приёма пищи (на стандартную порцию). Учитывается не только энергия, но и доля жиров,
   * клетчатка и овощи — и для самого приёма пищи, и для дня в целом (по уже выбранным блюдам дня).
   */
  const firstMeal = meals[0], lastMeal = meals[meals.length - 1];
  const nutritionScore = (items, d, meal) => {
    const target = mealTarget(meal, meals);
    let kcal = 0, p = 0, f = 0, fib = 0, veg = 0, fruit = 0;
    for (const r of items) { kcal += kcalOf(r); p += r.nutrition.p; f += r.nutrition.f; fib += r.nutrition.fib || 0; veg += r.vegG || 0; fruit += r.fruitG || 0; }
    let s = 0;
    s -= 0.01 * Math.max(0, 0.9 * target - kcal);
    s -= 0.004 * Math.max(0, kcal - 1.45 * target);
    const pTarget = target * 0.15 / 4;
    s -= 0.06 * Math.max(0, 0.7 * pTarget - p);
    if (meal === 'lunch' || meal === 'dinner') {
      s += 0.008 * Math.min(veg, 300);
      if (meal === 'dinner' && ds[d].veg < 120) s += 0.005 * Math.min(veg, 250);
    } else {
      s += 0.005 * Math.min(veg + fruit, 200);
    }
    // клетчатка: на приём пищи и на день (к последнему приёму пищи день должен набрать ориентир)
    s += 0.25 * Math.min(fib, 10);
    if (meal === lastMeal) s -= 0.35 * Math.max(0, 24 - (ds[d].fib + fib));
    // жиры: ориентир — до 35 % энергии; заметно жирные приёмы пищи и дни штрафуются сильнее
    const fatShare = kcal > 0 ? f * 9 / kcal : 0;
    s -= 14 * Math.max(0, fatShare - 0.33) + 20 * Math.max(0, fatShare - 0.45);
    if (meal !== firstMeal) {
      const dk = ds[d].kcal + kcal;
      const dayShare = dk > 0 ? (ds[d].f + f) * 9 / dk : 0;
      s -= 16 * Math.max(0, dayShare - 0.35);
    }
    return s * M.nutrition;
  };

  const recency = (r, d) => {
    const lu = lastUsed.get(r.id);
    let s = 0;
    if (lu !== undefined) {
      const gap = d - lu;
      if (gap < 2) s -= 10; else if (gap < 4) s -= 6.5; else if (gap < 6) s -= 2.5; else if (gap < 9) s -= 1;
    }
    if ((uses.get(r.id) || 0) >= maxUses) s -= 6;
    return s;
  };

  const itemScore = (r, d, portions, k) => {
    let s = prefScore(r, ctx.prefs) + recency(r, d);
    const dc = ctx.cost.delta(needs, r, portions * k);
    s -= costWeight * dc.cost / (portions * k);
    // Продукт без цены не должен выглядеть «бесплатным»: штраф за каждый такой продукт (фрукты — мягче).
    const unk = ctx.unknownIngs(r), fr = ctx.unknownFruit(r), mn = ctx.unknownMinor(r);
    s -= M.unknown * (unk - fr - mn) + M.fruitUnknown * fr + 0.6 * mn + 2 * Math.max(0, dc.unknown);
    return s;
  };

  const place = (d, meal, r, role, portions, k, groupId) => {
    for (let i = 0; i < k; i++) {
      if (!grid[d + i][meal]) grid[d + i][meal] = [];
      grid[d + i][meal].push({
        uid: `e${++uid}`, recipeId: r.id, role, cook: i === 0, portions: i === 0 ? portions * k : 0,
        servings: portions, groupId, batchDays: k, batchIndex: i,
      });
      const st = ds[d + i];
      bump(st.protein, r.proteinCls);
      bump(st.base, r.baseCls);
      (r.mainIngs || []).forEach((g) => st.ings.add(g));
      st.cats.add(r.category);
      if (r.processed) { st.processed++; }
      if (FISHY.has(r.proteinCls)) st.fish++;
      st.kcal += kcalOf(r); st.veg += r.vegG || 0; st.fruit += r.fruitG || 0; st.p += r.nutrition.p; st.f += r.nutrition.f; st.fib += r.nutrition.fib || 0;
      if (role !== 'side' && role !== 'extra') catByMealDay[d + i][meal] = r.category;
    }
    if (r.processed) processedUsed += k; // лимит — в днях: заготовка на 2 дня = 2 дня с полуфабрикатом
    if (role !== 'extra') {
      if (!daysUsed.has(r.id)) daysUsed.set(r.id, new Set());
      for (let i = 0; i < k; i++) daysUsed.get(r.id).add(d + i);
      if (role !== 'side' && limitedProtein(r.proteinCls)) {
        if (!protDays.has(r.proteinCls)) protDays.set(r.proteinCls, new Set());
        for (let i = 0; i < k; i++) protDays.get(r.proteinCls).add(d + i);
      }
    }
    addRecipe(needs, r, portions * k);
    lastUsed.set(r.id, d + k - 1);
    uses.set(r.id, (uses.get(r.id) || 0) + 1);
  };

  /** Превышает ли набор блюд лимит повторов (блюдо или основной белок слишком много дней). */
  const tooRepeated = (items, d, k) => items.some((r, i) => {
    const isSide = items.length > 1 && i === 1;
    const used = daysUsed.get(r.id);
    let n = used ? used.size : 0;
    for (let j = 0; j < k; j++) if (!used?.has(d + j)) n++;
    if (n > (isSide || r.role === 'side' ? RL.side : RL.recipe)) return true;
    if (!isSide && limitedProtein(r.proteinCls)) {
      const pd = protDays.get(r.proteinCls);
      let m = pd ? pd.size : 0;
      for (let j = 0; j < k; j++) if (!pd?.has(d + j)) m++;
      if (m > RL.protein(r.proteinCls)) return true;
    }
    return false;
  });

  // Закреплённые блюда из прошлого меню остаются на своих местах (тот же день периода и приём пищи).
  for (const pg of input.pinned || []) {
    const r = ctx.byId.get(pg.recipeId);
    if (!r || !meals.includes(pg.meal) || pg.day >= days) continue;
    const k = Math.max(1, Math.min(pg.days || 1, days - pg.day));
    if (grid[pg.day][pg.meal]?.some((e) => e.recipeId === r.id)) continue;
    const portions = portionsFor(settings, pg.meal);
    if (portions <= 0) continue;
    place(pg.day, pg.meal, r, pg.role, portions, k, `p${uid + 1}`);
    for (let i = 0; i < k; i++) grid[pg.day + i][pg.meal].at(-1).pinned = true;
  }

  const problems = [];
  for (let d = 0; d < days; d++) {
    for (const meal of meals) {
      // Приём пищи уже заполнен (в том числе закреплённым блюдом) — не трогаем; если закреплено только дополнение, подбираем основное.
      const pinnedExtra = grid[d][meal]?.length && grid[d][meal].every((e) => e.role === 'extra');
      if (grid[d][meal] && !pinnedExtra) continue;
      const portions = portionsFor(settings, meal);
      if (portions <= 0) continue;
      const c = candidatesFor(meal, ctx);
      let best = null, bestOver = null;
      const consider = (items, k) => {
        const s = items.reduce((a, r, i) => a + itemScore(r, d, portions, k) * (i ? 0.6 : 1), 0)
          + varietyScore(items, d, meal, k) + nutritionScore(items, d, meal)
          + (k > 1 ? 0.6 * (k - 1) : 0) - (items.length > 1 ? 0.5 : 0) + rnd() * 1.2;
        // Лимит полуфабрикатов режима — жёсткий: сверх него блюдо берём, только если других вариантов нет.
        const over = (items.some((r) => r.processed) && (processedUsed + k > processedLimit || ds[d].processed > 0))
          || tooRepeated(items, d, k);
        if (over) { if (!bestOver || s > bestOver.s) bestOver = { s, items, k }; return; }
        if (!best || s > best.s) best = { s, items, k };
      };
      for (const r of c.complete) consider([r], batchSpan(r, d, meal, grid, ctx));
      if (c.mains.length && c.sides.length) {
        // Гарниры оцениваем один раз, затем для каждого основного пробуем лучшие несколько.
        const sideRank = c.sides.map((sd) => ({ sd, s: itemScore(sd, d, portions, 1) + rnd() * 0.5 }))
          .sort((a, b) => b.s - a.s).slice(0, 10);
        for (const m of c.mains) {
          const km = batchSpan(m, d, meal, grid, ctx);
          for (const { sd } of sideRank) {
            const k = sd.batch?.ok ? Math.min(km, sd.batch.maxDays) : 1;
            consider([m, sd], k);
          }
        }
      }
      if (!best) best = bestOver;
      if (!best) {
        problems.push({ day: d, meal, reason: 'Нет подходящих блюд при текущих ограничениях' });
        continue;
      }
      const gid = `g${uid + 1}`;
      const [main, side] = best.items;
      place(d, meal, main, side ? 'main' : main.role, portions, best.k, gid);
      if (side) place(d, meal, side, 'side', portions, best.k, gid + 's');

      // Дополнение: если приём пищи получается лёгким или в дне мало овощей — салат, овощи или фрукт.
      const target = mealTarget(meal, meals);
      const kcal = best.items.reduce((a, r) => a + kcalOf(r), 0);
      const veg = best.items.reduce((a, r) => a + (r.vegG || 0) + (r.fruitG || 0), 0);
      const lowEnergy = kcal < 0.82 * target;
      const lowVeg = M.extras === 'full' && (meal === 'lunch' || meal === 'dinner') && veg < 60 && ds[d].veg < (meal === 'dinner' ? 220 : 120);
      const fibNow = ds[d].fib; // уже с выбранными блюдами этого приёма пищи
      const lowFib = M.extras !== 'energy' && meal === lastMeal && fibNow < 20;
      if ((lowEnergy || lowVeg || lowFib) && c.extras.length && !pinnedExtra) {
        let ex = null;
        for (const r of c.extras) {
          if (best.items.includes(r)) continue;
          if (r.processed && (processedUsed >= processedLimit || ds[d].processed > 0)) continue;
          const fs = kcalOf(r) > 0 ? r.nutrition.f * 9 / kcalOf(r) : 0;
          const s = itemScore(r, d, portions, 1) + varietyScore([r], d, meal, 1) * 0.5
            + 0.01 * Math.min((r.vegG || 0) + (r.fruitG || 0), 250) + (lowEnergy ? 0.004 * Math.min(kcalOf(r), target - kcal) : 0)
            + 0.3 * Math.min(r.nutrition.fib || 0, 6) - 6 * Math.max(0, fs - 0.4) + rnd() * 0.8;
          if (!ex || s > ex.s) ex = { s, r };
        }
        if (ex) place(d, meal, ex.r, 'extra', portions, 1, gid + 'x');
      }
    }
  }

  const plan = {
    id: `plan-${Date.now().toString(36)}`, seed, createdAt: new Date().toISOString(),
    startDate: settings.startDate || input.today, daysCount: days, meals, mode: ctx.planMode,
    days: grid.map((g, i) => ({ date: addDays(settings.startDate || input.today, i), meals: g })),
  };
  fitEnergy(plan, ctx);
  const optimized = settings.budget > 0 ? optimizeBudget(plan, ctx) : { plan, steps: 0 };
  return { plan: optimized.plan, report: planReport(optimized.plan, ctx, problems, optimized.steps) };
}

/** Стоимость рациона (по тем же правилам, что и список покупок). */
export function planCost(plan, ctx) {
  const needs = new Map();
  for (const day of plan.days) for (const es of Object.values(day.meals)) for (const e of es) {
    if (e.cook) { const r = ctx.byId.get(e.recipeId); if (r) addRecipe(needs, r, e.portions); }
  }
  return { needs, ...ctx.cost.total(needs) };
}

function groupsOf(plan) {
  const groups = new Map();
  plan.days.forEach((day, d) => {
    for (const [meal, es] of Object.entries(day.meals)) for (const e of es) {
      if (!groups.has(e.groupId)) groups.set(e.groupId, { groupId: e.groupId, meal, role: e.role, recipeId: e.recipeId, startDay: d, entries: [] });
      groups.get(e.groupId).entries.push({ d, e });
    }
  });
  return [...groups.values()];
}

/** Подходящие замены для группы блюд (с учётом роли, приёма пищи и фильтров). */
export function replacementCandidates(group, ctx) {
  const roles = rolesFor(group.meal);
  return ctx.allowed.filter((r) => {
    if (r.id === group.recipeId) return false;
    if (group.role === 'extra') return isExtraFor(r, group.meal);
    if (!r.mealTypes.includes(group.meal)) return false;
    if (group.role === 'side') return r.role === 'side';
    if (group.role === 'main') return r.role === 'main';
    return roles.complete.includes(r.role);
  });
}

/** Замена блюда: вся группа (если блюдо готовится на несколько дней) получает новое блюдо. */
export function applyReplacement(plan, groupId, newRecipeId, ctx) {
  const copy = JSON.parse(JSON.stringify(plan));
  const r = ctx.byId.get(newRecipeId);
  const group = groupsOf(copy).find((g) => g.groupId === groupId);
  if (!group || !r) return copy;
  const k = group.entries.length;
  const canBatch = r.batch?.ok && r.batch.maxDays >= k && ctx.settings.batch?.on;
  group.entries.forEach(({ e }, i) => {
    e.recipeId = newRecipeId;
    if (canBatch || k === 1) {
      e.cook = i === 0;
      e.portions = i === 0 ? e.servings * k : 0;
      e.batchDays = k; e.batchIndex = i;
    } else {
      e.cook = true; e.portions = e.servings; e.batchDays = 1; e.batchIndex = 0;
      e.groupId = `${groupId}-${i}`;
    }
  });
  copy.updatedAt = new Date().toISOString();
  fitEnergy(copy, ctx);
  return copy;
}

/** Закреплённые группы блюд текущего меню — чтобы сохранить их при повторной генерации. */
export function pinnedGroups(plan) {
  if (!plan) return [];
  return groupsOf(plan).filter((g) => g.entries.some(({ e }) => e.pinned))
    .map((g) => ({ day: g.startDay, meal: g.meal, recipeId: g.recipeId, role: g.role, days: g.entries.length }));
}

/** Закрепить или открепить блюдо (всю группу, если оно готовится на несколько дней). */
export function setPinned(plan, groupId, on) {
  const copy = JSON.parse(JSON.stringify(plan));
  for (const day of copy.days) for (const es of Object.values(day.meals)) for (const e of es) {
    if (e.groupId === groupId || e.groupId.startsWith(groupId + '-')) { if (on) e.pinned = true; else delete e.pinned; }
  }
  return copy;
}

/** Убрать блюдо из меню (все дни заготовки). Порции оставшихся блюд пересчитываются. */
export function removeGroup(plan, groupId, ctx) {
  const copy = JSON.parse(JSON.stringify(plan));
  for (const day of copy.days) for (const [m, es] of Object.entries(day.meals)) {
    day.meals[m] = es.filter((e) => e.groupId !== groupId && !e.groupId.startsWith(groupId + '-'));
  }
  copy.updatedAt = new Date().toISOString();
  fitEnergy(copy, ctx);
  return copy;
}

/**
 * Добавить блюдо в приём пищи вручную. Если в приёме уже есть блюда, новое становится дополнением
 * (гарнир — гарниром); порции считаются по тем же правилам, что и при составлении меню.
 */
export function addDish(plan, dayIndex, meal, recipeId, ctx) {
  const copy = JSON.parse(JSON.stringify(plan));
  const r = ctx.byId.get(recipeId);
  const day = copy.days[dayIndex];
  if (!r || !day) return copy;
  const es = day.meals[meal] || (day.meals[meal] = []);
  const portions = portionsFor(ctx.settings, meal);
  const role = r.role === 'side' ? 'side' : es.length ? 'extra' : r.role === 'main' ? 'main' : r.role;
  const id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  es.push({ uid: id, recipeId, role, cook: true, portions, servings: portions, base: portions, scale: 1, groupId: id, batchDays: 1, batchIndex: 0, manual: true });
  copy.updatedAt = new Date().toISOString();
  fitEnergy(copy, ctx);
  return copy;
}

/** Проблемы приёма пищи после ручных изменений: блюдо нарушает ограничения, приём пищи пуст. */
export function mealIssues(es, ctx) {
  const out = [];
  if (!es?.length) { out.push('нет блюда'); return out; }
  for (const e of es) {
    const r = ctx.byId.get(e.recipeId);
    if (!r) continue;
    const chk = checkRecipe(r, ctx.settings, ctx.prefs);
    if (!chk.ok) out.push(`«${r.name}»: ${chk.reasons[0].toLowerCase()}`);
  }
  return out;
}

/**
 * Подгонка размера порций под энергию приёма пищи.
 * Порция рецепта — «стандартная» (≈ взрослый 2000 ккал). Если выбранные блюда дают заметно меньше
 * ориентира приёма пищи, порции основных блюд увеличиваются (до ×1,6), если заметно больше — немного
 * уменьшаются (не меньше ×0,85). Так экономия и лёгкие блюда не превращаются в недоедание, а стоимость
 * честно растёт вместе с порцией. Дополнения (фрукты, салаты) не масштабируются.
 */
export function fitEnergy(plan, ctx) {
  const meals = plan.meals || activeMeals(ctx.settings);
  for (const day of plan.days) {
    for (const [meal, es] of Object.entries(day.meals)) {
      const T = mealTarget(meal, meals);
      let kMain = 0, kExtra = 0;
      for (const e of es) {
        if (e.base === undefined) e.base = e.servings / (e.scale || 1);
        const kc = kcalOf(ctx.byId.get(e.recipeId));
        if (e.role === 'extra') kExtra += kc; else kMain += kc;
      }
      const K = kMain + kExtra;
      let f = 1;
      if (kMain > 0 && (K < 0.92 * T || K > 1.3 * T)) {
        f = Math.min(1.6, Math.max(0.85, (T - kExtra) / kMain));
        f = Math.round(f * 20) / 20;
      }
      for (const e of es) {
        const s = e.role === 'extra' ? 1 : f;
        e.scale = s;
        e.servings = Math.round(e.base * s * 100) / 100;
      }
    }
  }
  // Готовим на все дни группы столько, сколько в них съедят.
  for (const g of groupsOf(plan)) {
    const total = g.entries.reduce((a, x) => a + x.e.servings, 0);
    for (const { e } of g.entries) e.portions = e.cook ? (g.entries.length > 1 && e.batchDays > 1 ? Math.round(total * 100) / 100 : e.servings) : 0;
  }
  return plan;
}

/** Что ещё стоит в этот день (без указанной группы) — для проверки разнообразия при заменах. */
function dayInfo(plan, d, exceptGroup, byId) {
  const info = { protein: new Set(), base: new Set(), processed: 0, recipes: new Set() };
  for (const es of Object.values(plan.days[d].meals)) for (const e of es) {
    if (e.groupId === exceptGroup || e.groupId.startsWith(exceptGroup + '-')) continue;
    const r = byId.get(e.recipeId);
    if (!r) continue;
    info.recipes.add(r.id);
    if (r.proteinCls && MEATY.has(r.proteinCls)) info.protein.add(r.proteinCls);
    if (r.baseCls && !SOFT_BASE.has(r.baseCls)) info.base.add(r.baseCls);
    if (r.processed) info.processed++;
  }
  return info;
}

/** Нарушает ли блюдо r разнообразие дней группы (тот же белок, гарнир, второе колбасное за день). */
function breaksVariety(plan, g, r, ctx) {
  return g.entries.some(({ d }) => {
    const info = dayInfo(plan, d, g.groupId, ctx.byId);
    if (info.recipes.has(r.id)) return true;
    if (r.processed && info.processed > 0) return true;
    if (ctx.planMode === 'economy') return false;
    return (r.proteinCls && info.protein.has(r.proteinCls)) || (r.baseCls && info.base.has(r.baseCls));
  });
}

/** Варианты замены с изменением стоимости всего рациона. */
export function replacementOptions(plan, groupId, ctx) {
  const group = groupsOf(plan).find((g) => g.groupId === groupId);
  if (!group) return [];
  const base = planCost(plan, ctx);
  return replacementCandidates(group, ctx).map((r) => {
    const p2 = applyReplacement(plan, groupId, r.id, ctx);
    const c2 = planCost(p2, ctx);
    return { recipe: r, deltaCost: Math.round(c2.cost - base.cost), deltaUnknown: c2.unknown - base.unknown,
      fav: prefScore(r, ctx.prefs), repeats: breaksVariety(plan, group, r, ctx) };
  }).sort((a, b) => (b.fav - a.fav) || (a.repeats - b.repeats) || (a.deltaUnknown - b.deltaUnknown) || (a.deltaCost - b.deltaCost));
}

/** Локальная оптимизация: пока стоимость выше бюджета — заменяем блюдо, дающее наибольшую экономию. */
export function optimizeBudget(plan, ctx, maxSteps = 80) {
  let cur = plan;
  let curCost = planCost(cur, ctx);
  let steps = 0;
  const budget = ctx.settings.budget;
  const M = ctx.modeCfg || PLAN_MODES.balanced;
  const days = plan.days.length;
  const processedLimit = Math.max(1, Math.round(M.processedPerWeek * Math.max(1, days / 7)));
  const maxUses = Math.max(1, Math.round(M.maxUsesPerWeek * Math.max(1, days / 7))) + 1;
  while (curCost.cost > budget && steps < maxSteps) {
    let best = null;
    const groups = groupsOf(cur);
    const uses = new Map();
    let processed = 0;
    const dUsed = new Map(), pDays = new Map();
    for (const g of groups) {
      uses.set(g.recipeId, (uses.get(g.recipeId) || 0) + 1);
      if (ctx.byId.get(g.recipeId)?.processed) processed += g.entries.length; // в днях
      if (g.role === 'extra') continue;
      if (!dUsed.has(g.recipeId)) dUsed.set(g.recipeId, new Set());
      g.entries.forEach(({ d }) => dUsed.get(g.recipeId).add(d));
      const cls = ctx.byId.get(g.recipeId)?.proteinCls;
      if (g.role !== 'side' && limitedProtein(cls)) {
        if (!pDays.has(cls)) pDays.set(cls, new Set());
        g.entries.forEach(({ d }) => pDays.get(cls).add(d));
      }
    }
    const RL = repeatLimits(M, days);
    const overRepeat = (g, r) => {
      if (g.role === 'extra') return false;
      const gd = g.entries.map((x) => x.d);
      const u = new Set(dUsed.get(r.id) || []); gd.forEach((d) => u.add(d));
      if (u.size > (g.role === 'side' ? RL.side : RL.recipe)) return true;
      if (g.role !== 'side' && limitedProtein(r.proteinCls) && r.proteinCls !== ctx.byId.get(g.recipeId)?.proteinCls) {
        const pd = new Set(pDays.get(r.proteinCls) || []); gd.forEach((d) => pd.add(d));
        if (pd.size > RL.protein(r.proteinCls)) return true;
      }
      return false;
    };
    for (const g of groups) {
      const oldR = ctx.byId.get(g.recipeId);
      if (!oldR) continue;
      if (g.entries.some(({ e }) => e.pinned)) continue; // закреплённое блюдо не меняем ради экономии
      const P = g.entries.reduce((s, x) => s + (x.e.servings || 0), 0);
      const tmp = new Map(curCost.needs);
      addRecipe(tmp, oldR, P, -1);
      const without = ctx.cost.total(tmp);
      for (const r of replacementCandidates(g, ctx)) {
        if ((uses.get(r.id) || 0) >= Math.max(3, maxUses)) continue; // не ставим одно блюдо слишком часто
        if (overRepeat(g, r)) continue; // и не едим одно и то же (или один белок) слишком много дней
        if (breaksVariety(cur, g, r, ctx)) continue; // и не ломаем разнообразие дня
        if (r.processed && !oldR.processed && processed + g.entries.length > processedLimit) continue;
        // экономия за счёт продуктов без цены — мнимая, такие замены не берём
        if (ctx.unknownIngs(r) > ctx.unknownIngs(oldR)) continue;
        // экономия не за счёт сытности: не меняем на заметно менее калорийное блюдо
        if (kcalOf(r) < 0.8 * kcalOf(oldR) && kcalOf(r) < 0.8 * (MEAL_KCAL[g.meal] || 500)) continue;
        // в сбалансированных режимах не теряем овощи и белок ради экономии
        if (ctx.planMode !== 'economy') {
          if ((oldR.vegG || 0) >= 100 && (r.vegG || 0) < 0.5 * oldR.vegG) continue;
          if (r.nutrition.p < 0.6 * oldR.nutrition.p && oldR.nutrition.p >= 15) continue;
        }
        const d = ctx.cost.delta(tmp, r, P);
        const newCost = without.cost + d.cost;
        const newUnknown = without.unknown + d.unknown;
        if (newUnknown > curCost.unknown) continue; // не увеличиваем число продуктов без цены
        const saving = curCost.cost - newCost - 0.5 * (prefScore(oldR, ctx.prefs) - prefScore(r, ctx.prefs));
        if (saving > 1 && (!best || saving > best.saving)) best = { saving, groupId: g.groupId, recipeId: r.id };
      }
    }
    if (!best) break;
    cur = applyReplacement(cur, best.groupId, best.recipeId, ctx);
    curCost = planCost(cur, ctx);
    steps++;
  }
  return { plan: cur, steps };
}

export function planReport(plan, ctx, problems = [], optimizeSteps = 0) {
  const c = planCost(plan, ctx);
  const budget = ctx.settings.budget || 0;
  let status;
  if (c.cost > budget && budget > 0) status = 'over';
  else if (c.unknown > 0) status = 'undetermined';
  else status = 'ok';
  const nutrition = planNutrition(plan, ctx.byId, plan.meals || activeMeals(ctx.settings));
  return { knownCost: c.cost, unknownCount: c.unknown, budget, status, problems, optimizeSteps, nutrition, mode: ctx.planMode };
}

export function planGroups(plan) { return groupsOf(plan); }

/** Ккал за день на стандартную порцию (взрослый ≈ 2000 ккал/день). */
export function dayKcal(day, byId) {
  return Math.round(dayNutrition(day, byId).kcal);
}

export function avgDayKcal(plan, byId) {
  if (!plan?.days?.length) return 0;
  return Math.round(plan.days.reduce((s, d) => s + dayKcal(d, byId), 0) / plan.days.length);
}

export { REF_KCAL };
