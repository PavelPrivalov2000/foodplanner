// Энергия и баланс рациона. Не медицинские рекомендации — ориентиры для подбора блюд.
//
// «Стандартная порция» рецепта рассчитана на взрослого с потребностью около 2000 ккал в день.
// Каждый человек получает свою долю: 2400 ккал → 1,2 порции, ребёнок 7 лет (≈1800 ккал) → 0,9.
// Детская потребность определяется по возрасту (средние значения для мальчиков и девочек по
// МР 2.3.1.0253-21 «Нормы физиологических потребностей…»), а не фиксированным процентом.

export const REF_KCAL = 2000;

export const ADULT_PRESETS = [
  { kcal: 1800, name: 'Около 1800 ккал', hint: 'невысокая активность, чаще женщины' },
  { kcal: 2000, name: 'Около 2000 ккал', hint: 'средний ориентир, стандартная порция рецептов' },
  { kcal: 2200, name: 'Около 2200 ккал', hint: 'умеренная активность' },
  { kcal: 2600, name: 'Около 2600 ккал', hint: 'высокая активность, физический труд, чаще мужчины' },
];

/** Ориентир энергии для ребёнка по возрасту, ккал/день. */
export function childKcalByAge(age) {
  const a = Number(age);
  if (!(a >= 0)) return 1600;
  if (a < 1) return 800;
  if (a < 3) return 1200;
  if (a < 7) return 1400;
  if (a < 11) return 1800;
  if (a < 14) return 2400;
  return 2700;
}

/** Приводит списки людей к числу взрослых и детей (без потери уже введённых значений). */
export function syncPeople(s) {
  const adults = Math.max(0, s.adults | 0), children = Math.max(0, s.children | 0);
  const ak = Array.isArray(s.adultKcal) ? s.adultKcal.slice(0, adults) : [];
  while (ak.length < adults) ak.push(ak.length ? ak[ak.length - 1] : 2000);
  const ages = Array.isArray(s.childAges) ? s.childAges.slice(0, children) : [];
  while (ages.length < children) ages.push(7);
  const ck = Array.isArray(s.childKcal) ? s.childKcal.slice(0, children) : [];
  while (ck.length < children) ck.push(null);
  s.adultKcal = ak.map((v) => clampKcal(v, 1200, 4500));
  s.childAges = ages.map((v) => Math.min(17, Math.max(1, Math.round(Number(v) || 7))));
  s.childKcal = ck.map((v) => (v === null || v === '' || v === undefined ? null : clampKcal(v, 700, 4000)));
  return s;
}

function clampKcal(v, lo, hi) {
  const n = Math.round(Number(v) || 2000);
  return Math.min(hi, Math.max(lo, n));
}

export function personKcal(s) {
  // «Одинаково для всех взрослых»: общий ориентир применяется ко всем, индивидуальные значения сохраняются.
  const same = s.adultSame > 0 ? clampKcal(s.adultSame, 1200, 4500) : null;
  const adults = same ? Array(Math.max(0, s.adults | 0)).fill(same) : (s.adultKcal || []).slice(0, s.adults);
  const children = (s.childAges || []).slice(0, s.children).map((age, i) => s.childKcal?.[i] || childKcalByAge(age));
  while (adults.length < s.adults) adults.push(2000);
  while (children.length < s.children) children.push(1600);
  return { adults, children };
}

/** Сколько стандартных порций нужно на приём пищи (с учётом, кто ест этот приём дома). */
export function portionsFor(s, meal) {
  const m = s.meals[meal];
  const { adults, children } = personKcal(s);
  const na = Math.min(adults.length, m.adults ?? s.adults);
  const nc = Math.min(children.length, m.children ?? s.children);
  const sum = adults.slice(0, na).reduce((a, k) => a + k, 0) + children.slice(0, nc).reduce((a, k) => a + k, 0);
  return Math.round(sum / REF_KCAL * 100) / 100;
}

/** Доля дневной энергии приёма пищи (если перекуса нет — его доля распределяется по основным). */
export function mealShares(meals) {
  const base = { breakfast: 0.25, lunch: 0.35, dinner: 0.28, snack: 0.12 };
  const on = new Set(meals);
  if (!on.has('snack')) { base.breakfast += 0.03; base.lunch += 0.05; base.dinner += 0.04; }
  const out = {};
  for (const m of meals) out[m] = base[m];
  return out;
}

/** Целевая калорийность приёма пищи на одну стандартную порцию. */
export function mealTarget(meal, meals) {
  return Math.round(REF_KCAL * (mealShares(meals)[meal] || 0.25));
}

/** Сколько энергии дня должны закрывать домашние приёмы пищи (на стандартную порцию). */
export function dayTarget(meals) {
  return Math.round(REF_KCAL * Object.values(mealShares(meals)).reduce((a, b) => a + b, 0));
}

/** Пищевая ценность дня на одну стандартную порцию (= взрослый с потребностью 2000 ккал). */
export function dayNutrition(day, byId) {
  const n = { kcal: 0, p: 0, f: 0, c: 0, fib: 0, vegG: 0, fruitG: 0, processed: 0 };
  for (const es of Object.values(day.meals)) for (const e of es) {
    const r = byId.get(e.recipeId);
    if (!r) continue;
    const k = e.scale || 1; // размер порции относительно стандартной (см. fitEnergy)
    n.kcal += r.nutrition.kcal * k; n.p += r.nutrition.p * k; n.f += r.nutrition.f * k; n.c += r.nutrition.c * k;
    n.fib += (r.nutrition.fib || 0) * k; n.vegG += (r.vegG || 0) * k; n.fruitG += (r.fruitG || 0) * k;
    if (r.processed) n.processed++;
  }
  return n;
}

/** Итог рациона: средние значения и честные предупреждения о том, чего не хватает. */
export function planNutrition(plan, byId, meals) {
  if (!plan?.days?.length) return null;
  const days = plan.days.map((d) => dayNutrition(d, byId));
  const avg = {};
  for (const k of ['kcal', 'p', 'f', 'c', 'fib', 'vegG', 'fruitG']) avg[k] = Math.round(days.reduce((s, d) => s + d[k], 0) / days.length);
  for (const d of days) for (const k of Object.keys(d)) d[k] = Math.round(d[k]);
  const processedDays = days.filter((d) => d.processed > 0).length;
  const target = dayTarget(meals);
  const share = target / REF_KCAL;
  const warnings = [];
  if (avg.kcal < 0.85 * target) warnings.push({ key: 'kcal', text: `Энергии меньше ориентира: в среднем ≈ ${avg.kcal} ккал на стандартную порцию при ориентире ≈ ${target}. Порции не урезаны — так получается по выбранным блюдам.` });
  if (avg.p < 70 * share) warnings.push({ key: 'protein', text: `Мало белка: ≈ ${avg.p} г в день при ориентире от ${Math.round(70 * share)} г.` });
  if (avg.fib < 22 * share) warnings.push({ key: 'fiber', text: `Мало клетчатки: ≈ ${avg.fib} г в день при ориентире от ${Math.round(25 * share)} г. Больше овощей, круп и бобовых.` });
  if (avg.vegG + avg.fruitG < 330 * share) warnings.push({ key: 'veg', text: `Мало овощей и фруктов: ≈ ${avg.vegG + avg.fruitG} г в день при ориентире около ${Math.round(400 * share)} г.` });
  const fatShare = avg.kcal ? avg.f * 9 / avg.kcal : 0;
  if (fatShare > 0.37) warnings.push({ key: 'fat', text: `Много жиров: ≈ ${Math.round(fatShare * 100)} % энергии (ориентир — до 35 %).` });
  const perWeek = processedDays / days.length * 7;
  if (perWeek > 2.5) warnings.push({ key: 'processed', text: `Колбасные изделия и сосиски встречаются часто: в ${processedDays} из ${days.length} дн.` });
  return { avg, target, processedDays, warnings, fatShare };
}
