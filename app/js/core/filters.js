// Фильтрация рецептов по настройкам: сложность, техника, способы, ограничения, предпочтения.
import { COMPLEXITY_LEVELS, RESTRICTIONS } from './constants.js';

export function complexityFromLevel(level) {
  const p = COMPLEXITY_LEVELS[level] || COMPLEXITY_LEVELS[2];
  const { name, hint, ...rest } = p;
  return { level: Number(level), ...rest };
}

/** Совпадает ли набор параметров с пресетом уровня (иначе уровень «свой»). */
export function matchesPreset(cx) {
  const p = complexityFromLevel(cx.level);
  return Object.keys(p).every((k) => p[k] === cx[k]);
}

/**
 * Проверка рецепта. Возвращает {ok, reasons}. reasons — по-русски, чтобы показывать пользователю,
 * почему блюдо не попадает в рацион.
 */
export function checkRecipe(r, settings, prefs = {}) {
  const reasons = [];
  const cx = settings.complexity;
  const rating = prefs.ratings?.[r.id];
  if (rating === 'dislike') reasons.push('Вы отметили «Не нравится»');
  if (rating === 'hard') reasons.push('Вы отметили «Слишком сложно»');

  const disliked = new Set(settings.dislikedIngredients || []);
  const badIng = r.ingredients.filter((x) => disliked.has(x.id)).map((x) => x.id);
  if (badIng.length) reasons.push('Есть исключённые продукты');

  for (const key of settings.restrictions || []) {
    const rule = RESTRICTIONS[key];
    if (rule && rule.excludeTags.some((t) => r.ingredientTags.includes(t))) reasons.push(`Ограничение: ${rule.name}`);
  }

  const eq = new Set(settings.equipment || []);
  const missingEq = r.equipment.filter((e) => !eq.has(e));
  if (missingEq.length) reasons.push('Нет нужной техники');

  const methods = new Set(settings.methods || []);
  const badMethods = r.methods.filter((m) => !methods.has(m));
  if (badMethods.length) reasons.push('Исключённый способ приготовления');

  if (cx) {
    if (r.time.active > cx.maxActive) reasons.push(`Активная готовка ${r.time.active} мин > ${cx.maxActive}`);
    if (r.time.total > cx.maxTotal) reasons.push(`Общее время ${r.time.total} мин > ${cx.maxTotal}`);
    if (r.ingredientCount > cx.maxIngredients) reasons.push(`Ингредиентов ${r.ingredientCount} > ${cx.maxIngredients}`);
    if (r.dishes > cx.maxDishes) reasons.push(`Посуды ${r.dishes} > ${cx.maxDishes}`);
    if (r.difficulty > cx.maxDifficulty) reasons.push('Сложнее выбранного уровня');
    if (r.flags.oven && !cx.allowOven) reasons.push('Нужна духовка');
    if (r.flags.baking && !cx.allowBaking) reasons.push('Выпечка');
    if (r.flags.dough && !cx.allowDough) reasons.push('Замешивание теста');
    if (r.flags.complexSauce && !cx.allowComplexSauce) reasons.push('Сложный соус');
    if (r.hasRare && !cx.allowRare) reasons.push('Редкие ингредиенты');
    if (r.flags.longPrep && !cx.allowLongPrep) reasons.push('Нужна длительная подготовка');
  }
  return { ok: reasons.length === 0, reasons };
}

export function allowedRecipes(recipes, settings, prefs) {
  return recipes.filter((r) => checkRecipe(r, settings, prefs).ok);
}
