// Каталог рецептов с поиском и фильтрами; карточка рецепта.
import { CATEGORIES, EQUIPMENT, METHODS, RATING } from '../core/constants.js';
import { personKcal, REF_KCAL } from '../core/nutrition.js';
import { checkRecipe } from '../core/filters.js';
import { INPUT_HANDLERS } from './forms.js';
import { recipeTile, backHeader, empty, difficultyBadge, dishIcon } from './components.js';
import { esc, icon, qty, plural, money } from './util.js';

function filtered(app) {
  const { q, cat, onlyAllowed } = app.ui.catalog;
  const ql = q.trim().toLowerCase();
  const out = [];
  for (const r of app.data.recipes) {
    if (cat !== 'all' && r.category !== cat) continue;
    if (ql && !r.name.toLowerCase().includes(ql) && !r.ingredients.some((x) => app.data.ingMap.get(x.id)?.name.toLowerCase().includes(ql))) continue;
    const chk = checkRecipe(r, app.state.settings, app.state.prefs);
    if (onlyAllowed && !chk.ok) continue;
    out.push({ r, chk });
  }
  out.sort((a, b) => (b.chk.ok - a.chk.ok) || a.r.name.localeCompare(b.r.name, 'ru'));
  return out;
}

function listHtml(app) {
  const items = filtered(app);
  if (!items.length) return empty('Ничего не найдено', app.ui.catalog.onlyAllowed ? 'Попробуйте показать все блюда, включая неподходящие под настройки.' : 'Измените запрос.');
  return `<p class="muted small">${items.length} ${plural(items.length, 'блюдо', 'блюда', 'блюд')}</p>
    <div class="tiles">${items.map(({ r, chk }) => recipeTile(app, r, { reasons: chk.ok ? null : chk.reasons })).join('')}</div>`;
}

INPUT_HANDLERS.catalogSearch = (app, el) => {
  app.ui.catalog.q = el.value;
  const box = document.getElementById('catalog-list');
  if (box) box.innerHTML = listHtml(app);
};

export function renderCatalog(app) {
  const c = app.ui.catalog;
  return `<div class="page">
    <header class="page-head"><h1>Рецепты</h1><span class="muted">${app.data.recipes.length} в базе</span></header>
    <label class="search">${icon('search')}<input type="search" placeholder="Блюдо или продукт" value="${esc(c.q)}" data-input="catalogSearch"></label>
    <div class="chips scroll-x">
      <button class="chip ${c.cat === 'all' ? 'on' : ''}" data-action="catFilter" data-cat="all">Все</button>
      ${Object.entries(CATEGORIES).map(([k, v]) => `<button class="chip ${c.cat === k ? 'on' : ''}" data-action="catFilter" data-cat="${k}">${v.name}</button>`).join('')}
    </div>
    <label class="switch-row compact"><span class="lbl">Только подходящие под мои настройки</span>
      <input type="checkbox" class="switch" data-action="toggleAllowed" ${c.onlyAllowed ? 'checked' : ''}></label>
    <div id="catalog-list">${listHtml(app)}</div>
  </div>`;
}

/** Порций по умолчанию — на всю семью: сумма потребностей / 2000 ккал (стандартная порция). */
function defaultPortions(app, r) {
  const pk = personKcal(app.state.settings);
  const sum = [...pk.adults, ...pk.children].reduce((a, b) => a + b, 0);
  const p = Math.round(sum / REF_KCAL);
  return p > 0 ? p : r.servings;
}

const FRACT = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
/** Количество для штучных продуктов: «2½ шт». */
function pcsText(q) {
  const whole = Math.floor(q + 1e-9), fr = Math.round((q - whole) * 4) / 4;
  if (fr === 0 || fr === 1) return `${Math.round(q)} шт`;
  return `${whole || ''}${FRACT[fr] || ''} шт`;
}

/**
 * Практичное округление штучного продукта (7,5 яйца → 8). Не округляем, если это заметно меняет рецепт:
 * меньше одной штуки (половина лимона) или изменение больше 15 %.
 */
export function practicalPcs(q) {
  if (q < 1 || Math.abs(q - Math.round(q)) < 0.05) return null;
  const r = Math.round(q + 1e-9);
  return Math.abs(r - q) / q <= 0.15 ? r : null;
}

const DRY = new Set(['Крупы и макароны']);
const RAW = new Set(['Мясо и птица', 'Рыба']);

/** Ингредиенты рецепта на нужное число порций, с округлением штучных, если оно включено. */
function scaledIngredients(app, r, k, round) {
  return r.ingredients.map((x) => {
    const ing = app.data.ingMap.get(x.id);
    const q = x.qty * k;
    const rq = ing?.unit === 'pcs' ? practicalPcs(q) : null;
    return { x, ing, q, rq, use: round && rq !== null ? rq : q };
  });
}

function ingRow(app, it, done, rid, i) {
  const { ing, q, rq, use } = it;
  let amount = ing?.unit === 'pcs' ? pcsText(use) : qty(use, ing?.unit);
  const notes = [];
  if (DRY.has(ing?.group) && ing?.unit === 'g') notes.push('сухой вес');
  else if (RAW.has(ing?.group) && ing?.unit === 'g') notes.push('сырой вес');
  if (ing?.staple) notes.push('из запасов');
  let hint = '';
  if (ing?.unit === 'pcs' && Math.abs(use - Math.round(use)) > 0.05) {
    hint = `<div class="ing-hint">Купить: ${Math.ceil(use - 0.05)} шт. ${esc(ing.fractionHint || 'Остаток пригодится в другом блюде.')}</div>`;
  } else if (rq !== null && use !== q) notes.push(`по рецепту ${pcsText(q)}`);
  return `<li class="${done ? 'done' : ''}"><button class="ing-check" data-action="prepToggle" data-id="${rid}" data-i="${i}" aria-pressed="${done}" aria-label="Подготовлено: ${esc(ing?.name || '')}">${icon('check')}</button>
    <div class="ing-b"><div class="ing-line"><span>${esc(ing?.name || it.x.id)}${notes.length ? ` <i class="muted tiny">${notes.join(', ')}</i>` : ''}</span><b>${amount}</b></div>${hint}</div></li>`;
}

function costBlock(app, r, portions, items) {
  if (!app.prices()) return '<p class="hint">Цены не загружены — стоимость не рассчитана.</p>';
  const rounded = items.some((it) => it.use !== it.q);
  const r2 = rounded ? { ...r, _v: ':round', ingredients: items.map((it) => ({ id: it.x.id, qty: it.use / (portions / r.servings) })) } : r;
  const c = app.recipeCost(r2, portions);
  const unknownIds = items.filter((it) => c.unknown.includes(it.ing?.name)).map((it) => it.x.id);
  return `<div class="cost-box ${c.complete ? '' : 'none'}">
    <div><b>${c.complete ? '' : 'от '}${money(c.perPortion)}</b><span>за порцию</span></div>
    <div><b>${c.complete ? '' : 'от '}${money(c.consumed)}</b><span>за ${fmtPortions(portions)}</span></div>
    <div><b>${c.complete ? '' : 'от '}${money(c.purchase)}</b><span>целыми упаковками</span></div></div>
    ${c.complete ? '' : `<p class="small">Нет цены: ${esc(c.unknown.join(', '))} — сумма неполная.</p>
      <div class="row gap wrap">${unknownIds.map((id) => `<button class="btn small light" data-action="manualPriceOpen" data-ing="${id}">${icon('edit')} Цена: ${esc(app.data.ingMap.get(id)?.name || '')}</button>`).join('')}</div>`}
    <p class="hint">«За порцию» — доля упаковок, которая уйдёт в блюдо; остаток пойдёт в другие блюда меню.</p>`;
}

function portionsNom(p) {
  const v = Math.round(p * 10) / 10;
  return `${v.toLocaleString('ru-RU')} ${Number.isInteger(v) ? plural(v, 'порция', 'порции', 'порций') : 'порции'}`;
}

function fmtPortions(p) {
  const v = Math.round(p * 10) / 10;
  return `${v.toLocaleString('ru-RU')} ${Number.isInteger(v) ? plural(v, 'порцию', 'порции', 'порций') : 'порции'}`;
}

/** Пищевая ценность порции с учётом округления штучных продуктов. */
function nutritionFor(r, items, portions) {
  const n = { ...r.nutrition };
  for (const it of items) {
    if (it.use === it.q || !it.ing) continue;
    const grams = (it.use - it.q) * (it.ing.gramsPerUnit || 0);
    for (const k of ['kcal', 'p', 'f', 'c', 'fib']) if (typeof it.ing[k] === 'number') n[k] = Math.round(((n[k] || 0) * portions + grams * it.ing[k] / 100) / portions * 10) / 10;
  }
  n.kcal = Math.round(n.kcal);
  return n;
}

export function renderRecipe(app, params) {
  const r = app.data.byId.get(params[0]);
  if (!r) return `<div class="page">${backHeader('Рецепт', '#/recipes')}${empty('Рецепт не найден', 'Возможно, он был удалён из базы.')}</div>`;
  app.ui.portions ||= {};
  // Открыт из меню — то же число порций, что в меню и в списке покупок.
  const fromMenu = Number(params[1]) > 0 ? Math.round(Number(params[1]) * 100) / 100 : null;
  const scaleFromMenu = Number(params[2]) || 1;
  const portions = app.ui.portions[r.id] || fromMenu || defaultPortions(app, r);
  const k = portions / r.servings;
  const round = !!app.ui.roundPcs;
  const items = scaledIngredients(app, r, k, round);
  const canRound = items.some((it) => it.rq !== null);
  const prep = app.ui.prep?.[r.id] || new Set();
  const stepsDone = app.ui.steps?.[r.id] || new Set();
  const chk = checkRecipe(r, app.state.settings, app.state.prefs);
  const fav = app.state.prefs.favorites.includes(r.id);
  const rating = app.state.prefs.ratings[r.id];
  const flags = [r.flags.oven && 'духовка', r.flags.baking && 'выпечка', r.flags.dough && 'тесто', r.flags.complexSauce && 'сложный соус', r.flags.longPrep && 'долгая подготовка', r.hasRare && 'редкие ингредиенты'].filter(Boolean);
  const n = nutritionFor(r, items, portions);
  const st = r.storage;
  return `<div class="page recipe">
    <header class="page-head with-back"><a class="icon-btn" href="#/recipes" data-action="goBack" aria-label="Назад">${icon('back')}</a><span></span><button class="icon-btn ${fav ? 'fav-on' : ''}" data-action="favToggle" data-id="${r.id}" aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}" aria-pressed="${fav}">${icon('star')}</button></header>
    <div class="recipe-hd">
      <span class="dish-mini lg" style="--h:${(CATEGORIES[r.category] || { hue: 30 }).hue}">${dishIcon(r)}</span>
      <div><div class="kicker">${CATEGORIES[r.category].name}</div><h1>${esc(r.name)}</h1></div>
    </div>
    <div class="recipe-facts">
      <span>${icon('clock')}<b>${r.time.active} мин</b> у плиты${r.time.total > r.time.active ? ` · всего ${r.time.total}` : ''}</span>
      <span>${icon('users')}<b>${portionsNom(portions)}</b></span>
      ${difficultyBadge(r)}
    </div>
    ${fromMenu && !app.ui.portions[r.id] ? `<p class="hint">Как в меню: ${fmtPortions(fromMenu)} на всех едоков${Math.abs(scaleFromMenu - 1) >= 0.05 ? ` — порция ×${scaleFromMenu.toLocaleString('ru-RU')} ${scaleFromMenu > 1 ? 'для сытности (блюдо лёгкое)' : '(блюдо сытное)'}` : ''}.</p>` : ''}
    ${chk.ok ? '' : `<div class="note warn small">${icon('warn')}<div><b>Не подходит под ваши настройки:</b> ${esc(chk.reasons.join('; ').toLowerCase())}</div></div>`}
    <div class="recipe-cols">
      <section class="card">
        <div class="row-between"><h3>Ингредиенты</h3>
          <div class="stepper sm"><button class="step-btn" data-action="portions" data-id="${r.id}" data-base="${portions}" data-d="-1" ${portions <= 1 ? 'disabled' : ''} aria-label="Меньше порций">−</button>
          <span class="step-val">${(Math.round(portions * 10) / 10).toLocaleString("ru-RU")}</span>
          <button class="step-btn" data-action="portions" data-id="${r.id}" data-base="${portions}" data-d="1" ${portions >= 30 ? 'disabled' : ''} aria-label="Больше порций">+</button></div></div>
        <ul class="ing-list checkable">${items.map((it, i) => ingRow(app, it, prep.has(i), r.id, i)).join('')}</ul>
        ${canRound ? `<label class="switch-row small"><span class="lbl">Округлить штучные продукты (например, 7½ → 8 яиц)</span><input type="checkbox" class="switch" data-action="roundPcs" ${round ? 'checked' : ''}></label>` : ''}
        <p class="hint">Отметьте, что уже подготовлено. Рецепт рассчитан на ${r.servings} ${plural(r.servings, 'порцию', 'порции', 'порций')}, количества пересчитаны.</p>
      </section>
      <section class="card">
        <h3>Приготовление</h3>
        <ol class="steps checkable">${r.steps.map((x, i) => `<li class="${stepsDone.has(i) ? 'done' : ''}"><button class="step-check" data-action="stepToggle" data-id="${r.id}" data-i="${i}" aria-pressed="${stepsDone.has(i)}" aria-label="Шаг ${i + 1} выполнен">${stepsDone.has(i) ? icon('check') : i + 1}</button><span>${esc(x)}</span></li>`).join('')}</ol>
        <p class="store-line">${icon('jar')} <span><b>Хранение:</b> ${st.fridgeDays ? `в холодильнике до ${st.fridgeDays} ${plural(st.fridgeDays, 'дня', 'дней', 'дней')}` : 'лучше есть сразу'}${st.freezer ? ', можно заморозить' : ''}.${st.note ? ` ${esc(st.note)}.` : ''}</span></p>
      </section>
      <section class="card">
        <h3>Стоимость</h3>
        ${costBlock(app, r, portions, items)}
      </section>
      <details class="card more-card" data-keep="rc-nut" ${app.ui.open?.has('rc-nut') ? 'open' : ''}><summary>Пищевая ценность порции: ${n.kcal} ккал ${icon('chevron', 'chev')}</summary>
        <div class="facts nutri mt-s"><div><b>${n.kcal}</b><span>ккал</span></div><div><b>${n.p}</b><span>белки, г</span></div><div><b>${n.f}</b><span>жиры, г</span></div><div><b>${n.c}</b><span>углеводы, г</span></div><div><b>${n.fib ?? '—'}</b><span>клетчатка, г</span></div></div>
        <p class="hint">На стандартную порцию — взрослого с ориентиром 2000 ккал. ${esc(n.basis || '')}${n.complete === false ? '; данных не хватает' : ''}.</p></details>
      <details class="card more-card" data-keep="rc-more" ${app.ui.open?.has('rc-more') ? 'open' : ''}><summary>Характеристики и оценка ${icon('chevron', 'chev')}</summary>
        <p class="small">${r.ingredientCount} ${plural(r.ingredientCount, 'ингредиент', 'ингредиента', 'ингредиентов')} · ${r.dishes} ${plural(r.dishes, 'предмет', 'предмета', 'предметов')} посуды${r.batch.ok ? ` · можно впрок до ${r.batch.maxDays} ${plural(r.batch.maxDays, 'дня', 'дней', 'дней')}` : ''}</p>
        <div class="chips small">${r.methods.map((m) => `<span class="chip static">${METHODS[m]}</span>`).join('')}${r.equipment.map((e) => `<span class="chip static">${EQUIPMENT[e]}</span>`).join('')}${flags.map((f) => `<span class="chip static warnc">${f}</span>`).join('')}</div>
        <div class="rate-row">${['like', 'dislike', 'hard'].map((key) => `<button class="rate ${rating === key ? 'on' : ''}" data-action="rate" data-id="${r.id}" data-r="${key}" aria-pressed="${rating === key}">${icon(RATING[key].ic, 's')} ${RATING[key].name}</button>`).join('')}</div>
      </details>
    </div>
  </div>`;
}

function toggleUi(app, key, id, i) {
  app.ui[key] ||= {};
  const set = app.ui[key][id] || (app.ui[key][id] = new Set());
  if (set.has(i)) set.delete(i); else set.add(i);
  app.render();
}

function pushHistory(s, id, prevRating, prevFav) {
  s.prefs.history = [...(s.prefs.history || []).slice(-49), { id, prevRating: prevRating ?? null, prevFav: !!prevFav }];
}

export const actions = {
  goBack(app) { if ((app.navCount || 0) > 0) history.back(); else app.go('#/recipes'); },
  catFilter(app, ds) { app.ui.catalog.cat = ds.cat; app.render(); },
  toggleAllowed(app, ds, el) { app.ui.catalog.onlyAllowed = el.checked; app.render(); },
  portions(app, ds) {
    app.ui.portions ||= {};
    const cur = Number(ds.base) || 1;
    // С дробного значения из меню шаг ведёт к ближайшему целому.
    const next = Number(ds.d) > 0 ? Math.floor(cur + 1e-9) + 1 : Math.ceil(cur - 1e-9) - 1;
    app.ui.portions[ds.id] = Math.max(1, Math.min(30, next));
    app.render();
  },
  roundPcs(app, ds, el) { app.ui.roundPcs = el.checked; app.render(); },
  prepToggle(app, ds) { toggleUi(app, 'prep', ds.id, Number(ds.i)); },
  stepToggle(app, ds) { toggleUi(app, 'steps', ds.id, Number(ds.i)); },
  rate(app, ds) {
    app.commit((s) => {
      const prev = s.prefs.ratings[ds.id];
      pushHistory(s, ds.id, prev, s.prefs.favorites.includes(ds.id));
      if (prev === ds.r) delete s.prefs.ratings[ds.id]; else s.prefs.ratings[ds.id] = ds.r;
    });
    const now = app.state.prefs.ratings[ds.id];
    app.toast(now ? `Отмечено: ${RATING[now].name}` : 'Оценка снята', { label: 'Отменить', run: () => actions.undoRate(app) });
  },
  favToggle(app, ds) {
    app.commit((s) => {
      const has = s.prefs.favorites.includes(ds.id);
      pushHistory(s, ds.id, s.prefs.ratings[ds.id], has);
      s.prefs.favorites = has ? s.prefs.favorites.filter((x) => x !== ds.id) : [...s.prefs.favorites, ds.id];
    });
    app.toast(app.state.prefs.favorites.includes(ds.id) ? 'Добавлено в избранное' : 'Убрано из избранного', { label: 'Отменить', run: () => actions.undoRate(app) });
  },
  undoRate(app) {
    const h = app.state.prefs.history || [];
    if (!h.length) { app.toast('Нечего отменять'); return; }
    app.commit((s) => {
      const last = s.prefs.history.pop();
      if (last.prevRating) s.prefs.ratings[last.id] = last.prevRating; else delete s.prefs.ratings[last.id];
      const has = s.prefs.favorites.includes(last.id);
      if (last.prevFav && !has) s.prefs.favorites.push(last.id);
      if (!last.prevFav && has) s.prefs.favorites = s.prefs.favorites.filter((x) => x !== last.id);
    });
    app.toast('Отменено');
  },
};
