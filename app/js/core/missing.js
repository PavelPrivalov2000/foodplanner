// Недостающие цены: какие продукты рецептов не имеют подтверждённой цены в выбранных магазинах.
// Отсутствующая цена никогда не считается нулевой — позиция просто попадает в этот список.

/**
 * @param {object} p
 * @param {Map} p.ingMap, p.byId
 * @param {Array} p.recipes
 * @param {object} p.index — индекс цен (buildPriceIndex)
 * @param {string[]} p.chains — магазины, в которых нужна цена
 * @param {object|null} p.plan — текущее меню (продукты из него поднимаются наверх)
 * @param {Array} p.manualPrices
 */
export function missingPrices({ ingMap, recipes, byId, index, chains, plan = null, manualPrices = [] }) {
  const usedBy = new Map();
  for (const r of recipes) for (const x of r.ingredients) {
    if (!usedBy.has(x.id)) usedBy.set(x.id, new Set());
    usedBy.get(x.id).add(r.id);
  }
  const inPlan = new Set();
  for (const day of plan?.days || []) for (const es of Object.values(day.meals)) for (const e of es) {
    const r = byId?.get(e.recipeId);
    if (r) for (const x of r.ingredients) inPlan.add(x.id);
  }
  const rows = [];
  for (const [id, uses] of usedBy) {
    const ing = ingMap.get(id);
    if (!ing || ing.notCounted) continue;
    const priced = chains.filter((c) => index.offersFor(id, c).length > 0);
    const lacks = chains.filter((c) => !priced.includes(c));
    if (!lacks.length) continue;
    rows.push({
      id, name: ing.name, unit: ing.unit, group: ing.group || '', staple: !!ing.staple,
      recipes: uses.size, inPlan: inPlan.has(id),
      none: priced.length === 0, priced, lacks,
      manual: manualPrices.filter((m) => m.ingId === id),
    });
  }
  // Сначала то, что мешает посчитать текущее меню, потом нет цены нигде, потом по числу рецептов.
  rows.sort((a, b) => (b.inPlan && b.none) - (a.inPlan && a.none) || (b.none - a.none) || (a.staple - b.staple) || (b.recipes - a.recipes) || a.name.localeCompare(b.name, 'ru'));
  return {
    rows,
    none: rows.filter((r) => r.none && !r.staple),
    partial: rows.filter((r) => !r.none && !r.staple),
    staples: rows.filter((r) => r.staple),
    blockingPlan: rows.filter((r) => r.none && r.inPlan && !r.staple).length,
  };
}

/** Сравнение ручной цены с подтверждённой ценой магазина, если такая появилась в базе. */
export function manualVsStore(m, index) {
  const base = index.baseOffersFor(m.ingId, m.chain);
  if (!base.length) return null;
  const latest = base.reduce((a, o) => (!a || String(o.date || '') > String(a.date || '') ? o : a), null);
  return { offers: base.length, example: latest, date: latest?.date || null };
}

/**
 * Разбор строки быстрого ввода: цена и упаковка. Возвращает ручную цену или текст ошибки.
 * Цена в рублях (запятая или точка), упаковка — число и единица (г, мл, шт) или «за кг».
 */
export function parseQuickPrice({ ingId, chain, price, packValue, packUnit, isWeighted, today, id }) {
  const p = parseFloat(String(price ?? '').replace(',', '.').replace(/\s/g, ''));
  if (!(p > 0)) return { error: 'Укажите цену больше нуля' };
  if (p > 100000) return { error: 'Слишком большая цена — проверьте число' };
  const w = !!isWeighted;
  const v = w ? 1000 : parseFloat(String(packValue ?? '').replace(',', '.'));
  if (!(v > 0)) return { error: 'Укажите размер упаковки' };
  if (!w && !['g', 'ml', 'pcs'].includes(packUnit)) return { error: 'Неизвестная единица упаковки' };
  return { value: { id, ingId, chain, name: null, price: Math.round(p * 100) / 100, isWeighted: w, packValue: v, packUnit: w ? 'g' : packUnit, date: today, use: 'manual' } };
}
