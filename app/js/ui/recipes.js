// Каталог рецептов с поиском и фильтрами; карточка рецепта.
import { CATEGORIES, EQUIPMENT, METHODS, RATING } from '../core/constants.js';
import { personKcal, REF_KCAL } from '../core/nutrition.js';
import { checkRecipe } from '../core/filters.js';
import { INPUT_HANDLERS } from './forms.js';
import { photo, recipeTile, backHeader, empty, difficultyBadge } from './components.js';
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
/** Количество для штучных продуктов: «2½ шт» и подсказка, сколько купить. */
function pcsText(q) {
  const whole = Math.floor(q + 1e-9), fr = Math.round((q - whole) * 4) / 4;
  if (fr === 0 || fr === 1) return `${Math.round(q)} шт`;
  return `${whole || ''}${FRACT[fr] || ''} шт`;
}

function ingRow(app, x, k) {
  const ing = app.data.ingMap.get(x.id);
  const q = x.qty * k;
  let amount = qty(q, ing?.unit), hint = '';
  if (ing?.unit === 'pcs') {
    const frac = Math.abs(q - Math.round(q)) > 0.05;
    amount = pcsText(q);
    if (frac) hint = `<div class="ing-hint">Купить: ${Math.ceil(q - 0.05)} шт. ${esc(ing.fractionHint || 'Остаток пригодится в другом блюде.')}</div>`;
  }
  return `<li><div class="ing-line"><span>${esc(ing?.name || x.id)}${ing?.staple ? ' <i class="muted tiny">из запасов</i>' : ''}</span><b>${amount}</b></div>${hint}</li>`;
}

function costBlock(app, r, portions) {
  if (!app.prices()) return '<p class="hint">Цены не загружены — стоимость не рассчитана.</p>';
  const c = app.recipeCost(r, portions);
  if (!c.complete) {
    return `<div class="cost-box none"><b>Стоимость не определена полностью</b>
      <p class="small">Нет подтверждённой цены: ${esc(c.unknown.join(', '))}. Без этих продуктов ≈ ${money(c.consumed)} — это не полная стоимость.</p></div>`;
  }
  return `<div class="cost-box">
    <div><b>${money(c.perPortion)}</b><span>за порцию</span></div>
    <div><b>${money(c.consumed)}</b><span>за ${portions} ${plural(portions, 'порцию', 'порции', 'порций')}</span></div>
    <div><b>${money(c.purchase)}</b><span>если покупать целыми упаковками</span></div></div>
    <p class="hint">По самым низким найденным ценам в выбранных магазинах. «За порцию» — доля упаковок, которая уйдёт в блюдо; остаток упаковок пойдёт в другие блюда меню.</p>`;
}

export function renderRecipe(app, params) {
  const r = app.data.byId.get(params[0]);
  if (!r) return `<div class="page">${backHeader('Рецепт', '#/recipes')}${empty('Рецепт не найден', 'Возможно, он был удалён из базы.')}</div>`;
  app.ui.portions ||= {};
  const portions = app.ui.portions[r.id] || defaultPortions(app, r);
  const k = portions / r.servings;
  const chk = checkRecipe(r, app.state.settings, app.state.prefs);
  const fav = app.state.prefs.favorites.includes(r.id);
  const rating = app.state.prefs.ratings[r.id];
  const flags = [r.flags.oven && 'духовка', r.flags.baking && 'выпечка', r.flags.dough && 'тесто', r.flags.complexSauce && 'сложный соус', r.flags.longPrep && 'долгая подготовка', r.hasRare && 'редкие ингредиенты'].filter(Boolean);
  const n = r.nutrition;
  return `<div class="page recipe">
    <header class="page-head with-back"><a class="icon-btn" href="#/recipes" data-action="goBack" aria-label="Назад">${icon('back')}</a><span></span><button class="icon-btn ${fav ? 'fav-on' : ''}" data-action="favToggle" data-id="${r.id}" aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}" aria-pressed="${fav}">${icon('star')}</button></header>
    <div class="recipe-top">
      ${photo(r, 'lg')}
      <div class="recipe-head">
        <div class="kicker">${CATEGORIES[r.category].name}</div>
        <h1>${esc(r.name)}</h1>
        <div class="row gap wrap">${difficultyBadge(r)}${r.batch.ok ? '<span class="chip static">можно впрок</span>' : ''}</div>
        <div class="facts">
          <div><b>${r.time.active}</b><span>мин активно</span></div>
          <div><b>${r.time.total}</b><span>мин всего</span></div>
          <div><b>${r.ingredientCount}</b><span>ингредиентов</span></div>
          <div><b>${r.dishes}</b><span>${plural(r.dishes, 'предмет', 'предмета', 'предметов')} посуды</span></div>
        </div>
        <div class="chips small"><span class="lbl tiny muted">Способ:</span>${r.methods.map((m) => `<span class="chip static">${METHODS[m]}</span>`).join('')}${r.equipment.map((e) => `<span class="chip static">${EQUIPMENT[e]}</span>`).join('')}${flags.map((f) => `<span class="chip static warnc">${f}</span>`).join('')}</div>
        ${chk.ok ? '<div class="fit ok">✓ Подходит под ваши настройки</div>' : `<div class="fit no"><b>Не попадёт в меню:</b><ul>${chk.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`}
        <div class="rate-row">${['like', 'dislike', 'hard'].map((key) => `<button class="rate ${rating === key ? 'on' : ''}" data-action="rate" data-id="${r.id}" data-r="${key}" aria-pressed="${rating === key}">${icon(RATING[key].ic, 's')} ${RATING[key].name}</button>`).join('')}</div>
      </div>
    </div>
    <div class="recipe-cols">
      <section class="card">
        <div class="row-between"><h3>Ингредиенты</h3>
          <div class="stepper sm"><button class="step-btn" data-action="portions" data-id="${r.id}" data-d="-1" ${portions <= 1 ? 'disabled' : ''} aria-label="Меньше порций">−</button>
          <span class="step-val">${portions} ${plural(portions, 'порция', 'порции', 'порций')}</span>
          <button class="step-btn" data-action="portions" data-id="${r.id}" data-d="1" ${portions >= 30 ? 'disabled' : ''} aria-label="Больше порций">+</button></div></div>
        <ul class="ing-list">${r.ingredients.map((x) => ingRow(app, x, k)).join('')}</ul>
        <p class="hint">Базовый рецепт — на ${r.servings} ${plural(r.servings, 'порцию', 'порции', 'порций')}; веса и стоимость пересчитаны на ${portions}.</p>
        <h3 class="mt">Стоимость</h3>
        ${costBlock(app, r, portions)}
      </section>
      <section class="card">
        <h3>Приготовление</h3>
        <ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      </section>
      <section class="card">
        <h3>Пищевая ценность</h3>
        <div class="facts nutri"><div><b>${n.kcal}</b><span>ккал</span></div><div><b>${n.p}</b><span>белки, г</span></div><div><b>${n.f}</b><span>жиры, г</span></div><div><b>${n.c}</b><span>углеводы, г</span></div><div><b>${n.fib ?? '—'}</b><span>клетчатка, г</span></div></div>
        <p class="hint">${esc(n.basis)}${n.complete ? '' : '; данных не хватает'}. Стандартная порция — на взрослого с потребностью ≈ 2000 ккал в день.</p>
        <h3 class="mt">Хранение</h3>
        <p>${r.storage.fridgeDays ? `В холодильнике до ${r.storage.fridgeDays} ${plural(r.storage.fridgeDays, 'дня', 'дней', 'дней')}` : 'Лучше есть сразу'}${r.storage.freezer ? ', можно заморозить' : ''}.${r.storage.note ? ` ${esc(r.storage.note)}.` : ''}</p>
        <p>${r.batch.ok ? `Можно готовить впрок: до ${r.batch.maxDays} ${plural(r.batch.maxDays, 'дня', 'дней', 'дней')}.` : 'Не для готовки впрок.'}</p>
      </section>
    </div>
  </div>`;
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
    const r = app.data.byId.get(ds.id);
    const cur = app.ui.portions[ds.id] || defaultPortions(app, r);
    app.ui.portions[ds.id] = Math.max(1, Math.min(30, cur + Number(ds.d)));
    app.render();
  },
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
