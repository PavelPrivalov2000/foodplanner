// Загрузка данных приложения. readJson(path) — fetch в браузере или fs в Node (тесты).
import { indexIngredients, loadRecipes } from './recipes.js';
import { normalizePriceDb } from './pricing.js';

export async function loadData(readJson) {
  const ingDb = await readJson('data/ingredients.json');
  const ingMap = indexIngredients(ingDb);
  const idx = await readJson('data/recipes/index.json');
  const arrays = await Promise.all(idx.files.map((f) => readJson('data/recipes/' + f)));
  // Фото блюд и справочник магазинов — необязательные файлы: без них приложение работает с заглушками.
  let photos = {}, stores = [];
  try { photos = (await readJson('data/photos/manifest.json')).photos || {}; } catch { photos = {}; }
  try { stores = (await readJson('data/stores.json')).stores || []; } catch { stores = []; }
  for (const arr of arrays) for (const r of arr) if (photos[r.id]) r.photo = { ...photos[r.id] };
  const recipes = loadRecipes(arrays, ingMap);
  let basePrices = null, priceError = null;
  try { basePrices = normalizePriceDb(await readJson('data/prices.json')); } catch (e) { priceError = String(e.message || e); }
  return { ingDb, ingMap, recipes, byId: new Map(recipes.map((r) => [r.id, r])), basePrices, priceError, recipeFiles: idx.files, photos, stores };
}
