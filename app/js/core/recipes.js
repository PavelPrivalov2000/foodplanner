// Загрузка и обогащение рецептов: вычисляемые поля для фильтров и карточек.

export function indexIngredients(ingredientsDb) {
  const map = new Map();
  for (const ing of ingredientsDb.ingredients) map.set(ing.id, ing);
  return map;
}

export function gramsOf(ing, qty) {
  if (!ing) return 0;
  if (ing.unit === 'pcs') return qty * (ing.gramsPerUnit || 0);
  if (ing.unit === 'ml') return qty * (ing.density || 1);
  return qty;
}

// Классы продуктов (поле cls в справочнике): источники белка и основы блюда.
export const PROTEIN_CLS = ['chicken', 'turkey', 'pork', 'beef', 'offal', 'processed', 'canned_meat', 'semi',
  'fish', 'canned_fish', 'seafood', 'surimi', 'egg', 'cottage', 'cheese', 'dairy', 'legume'];
export const BASE_CLS = ['potato', 'rice', 'buckwheat', 'pasta', 'bread', 'oats', 'millet', 'semolina', 'barley',
  'corn', 'bulgur', 'flour', 'semi'];
const PROTEIN_SET = new Set(PROTEIN_CLS);
const BASE_SET = new Set(BASE_CLS);

/** Дополняет рецепт вычисляемыми полями (не меняя исходные данные). */
export function enrichRecipe(r, ingMap) {
  const counted = r.ingredients.filter((x) => {
    const ing = ingMap.get(x.id);
    return ing && !ing.staple && !ing.notCounted;
  });
  const tags = new Set();
  let rare = false;
  let kcal = 0, p = 0, f = 0, c = 0, fib = 0, unknownNutrition = 0;
  let vegG = 0, fruitG = 0, processedG = 0;
  const protein = new Map(), base = new Map();
  const s = r.servings || 1;
  const main = [];
  for (const x of r.ingredients) {
    const ing = ingMap.get(x.id);
    if (!ing) { unknownNutrition++; continue; }
    (ing.tags || []).forEach((t) => tags.add(t));
    if (ing.rare) rare = true;
    const g = gramsOf(ing, x.qty);
    kcal += (ing.kcal || 0) * g / 100;
    p += (ing.p || 0) * g / 100;
    f += (ing.f || 0) * g / 100;
    c += (ing.c || 0) * g / 100;
    fib += (ing.fib || 0) * g / 100;
    const cls = ing.cls;
    if (cls === 'veg') vegG += g;
    if (cls === 'fruit') fruitG += g;
    if (cls === 'processed') processedG += g;
    if (PROTEIN_SET.has(cls)) protein.set(cls, (protein.get(cls) || 0) + (ing.p || 0) * g / 100);
    if (BASE_SET.has(cls)) base.set(cls, (base.get(cls) || 0) + g);
    if (!ing.common && !ing.staple && !ing.notCounted && g / s >= 35) main.push(x.id);
  }
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  let proteinCls = top(protein);
  // Молоко в каше или 10 г сыра в салате — не «источник белка» блюда.
  if (proteinCls && protein.get(proteinCls) / s < 6) proteinCls = null;
  return {
    ...r,
    ingredientCount: counted.length,
    hasRare: rare,
    ingredientTags: [...tags],
    proteinCls,
    baseCls: top(base),
    vegG: Math.round(vegG / s),
    fruitG: Math.round(fruitG / s),
    processed: processedG / s >= 15,
    mainIngs: main,
    nutrition: {
      kcal: Math.round(kcal / s), p: Math.round(p / s), f: Math.round(f / s), c: Math.round(c / s),
      fib: Math.round(fib / s * 10) / 10,
      basis: 'на порцию, расчёт по справочнику ингредиентов (ориентировочно)',
      complete: unknownNutrition === 0,
    },
  };
}

export function loadRecipes(arrays, ingMap) {
  const all = [];
  const seen = new Set();
  for (const arr of arrays) {
    for (const r of arr) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      all.push(enrichRecipe(r, ingMap));
    }
  }
  return all;
}

/** Проверка одного рецепта. Возвращает список ошибок (пустой — всё хорошо). */
export function validateRecipe(r, ingMap, known) {
  const errs = [];
  const need = ['id', 'name', 'category', 'mealTypes', 'role', 'servings', 'ingredients', 'steps', 'time',
    'difficulty', 'equipment', 'methods', 'flags', 'dishes', 'storage', 'batch', 'photo'];
  for (const k of need) if (r[k] === undefined) errs.push(`нет поля ${k}`);
  if (errs.length) return errs;
  if (!known.categories[r.category]) errs.push(`неизвестная категория ${r.category}`);
  for (const m of r.mealTypes) if (!known.meals[m]) errs.push(`неизвестный приём пищи ${m}`);
  if (!['complete', 'main', 'side', 'soup'].includes(r.role)) errs.push(`неизвестная роль ${r.role}`);
  if (!(r.servings > 0)) errs.push('servings должно быть > 0');
  if (!r.ingredients.length) errs.push('нет ингредиентов');
  for (const x of r.ingredients) {
    if (!ingMap.has(x.id)) errs.push(`неизвестный ингредиент ${x.id}`);
    if (!(x.qty > 0)) errs.push(`неверное количество у ${x.id}`);
  }
  if (!r.steps.length) errs.push('нет шагов');
  if (!(r.time.active > 0) || !(r.time.total >= r.time.active)) errs.push('время: active > 0 и total >= active');
  if (![1, 2, 3, 4].includes(r.difficulty)) errs.push('difficulty 1–4');
  for (const e of r.equipment) if (!known.equipment[e]) errs.push(`неизвестная техника ${e}`);
  for (const m of r.methods) if (!known.methods[m]) errs.push(`неизвестный способ ${m}`);
  for (const k of ['oven', 'baking', 'dough', 'complexSauce', 'longPrep']) {
    if (typeof r.flags[k] !== 'boolean') errs.push(`flags.${k} должен быть true/false`);
  }
  if (r.flags.oven && !r.equipment.includes('oven')) errs.push('flags.oven=true, но духовки нет в equipment');
  if (r.methods.includes('bake') && !r.flags.oven) errs.push('способ bake без flags.oven');
  if (typeof r.storage.fridgeDays !== 'number') errs.push('storage.fridgeDays');
  if (typeof r.batch.ok !== 'boolean' || !(r.batch.maxDays >= 1)) errs.push('batch.ok / batch.maxDays');
  if (r.batch.ok && r.batch.maxDays > Math.max(1, r.storage.fridgeDays)) errs.push('batch.maxDays больше срока хранения');
  if (!r.photo.placeholder && !(r.photo.src && r.photo.license && (r.photo.sourceUrl || r.photo.kind === 'generated'))) {
    errs.push('фото: нужна заглушка или src + license + sourceUrl (для сгенерированных — kind: generated)');
  }
  return errs;
}
