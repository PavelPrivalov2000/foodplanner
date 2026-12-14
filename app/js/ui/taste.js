// «Мои вкусы»: карточки блюд с оценками (Нравится / Не нравится / Слишком сложно / Пропустить / В избранное),
// свайп и отмена любого действия. «Избранное».
import { CATEGORIES, RATING } from '../core/constants.js';
import { checkRecipe } from '../core/filters.js';
import { photo, metaChips, recipeTile, empty } from './components.js';
import { actions as recipeActions } from './recipes.js';
import { esc, icon, plural } from './util.js';

function queue(app) {
  const { ratings, favorites } = app.state.prefs;
  const fav = new Set(favorites);
  const left = app.data.recipes.filter((r) => !ratings[r.id] && !fav.has(r.id));
  // сначала подходящие под настройки, категории — вперемешку для разнообразия
  const ok = (r) => checkRecipe(r, { ...app.state.settings }, {}).ok;
  const byCat = new Map();
  for (const r of left.sort((a, b) => ok(b) - ok(a))) {
    if (!byCat.has(r.category)) byCat.set(r.category, []);
    byCat.get(r.category).push(r);
  }
  const out = [];
  const lists = [...byCat.values()];
  for (let i = 0; out.length < left.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

export function renderTaste(app) {
  const q = queue(app);
  const total = app.data.recipes.length;
  const done = total - q.length;
  const r = q[0];
  const hist = app.state.prefs.history || [];
  const card = r ? `<div class="swipe-wrap">
      ${q[1] ? `<div class="swipe-card next card">${photo(q[1], 'lg')}</div>` : ''}
      <div class="swipe-card card" id="swipeCard" data-id="${r.id}">
        ${photo(r, 'lg')}
        <div class="swipe-stamp like">Нравится</div><div class="swipe-stamp nope">Не нравится</div>
        <div class="swipe-body">
          <div class="kicker">${CATEGORIES[r.category].name}</div>
          <h2>${esc(r.name)}</h2>
          <div class="tile-meta">${metaChips(r)}</div>
          <p class="muted small">${r.ingredients.map((x) => app.data.ingMap.get(x.id)).filter((i) => i && !i.staple && !i.notCounted).map((i) => esc(i.name)).join(', ')}</p>
          <a class="link small" href="#/recipe/${r.id}">Открыть рецепт →</a>
        </div>
      </div></div>
    <div class="taste-btns">
      <button class="tb nope" data-action="tasteRate" data-id="${r.id}" data-r="dislike" aria-label="Не нравится">${icon('thumbdown')}<small>Не нравится</small></button>
      <button class="tb hard" data-action="tasteRate" data-id="${r.id}" data-r="hard" aria-label="Слишком сложно">${icon('gauge')}<small>Сложно</small></button>
      <button class="tb skip" data-action="tasteRate" data-id="${r.id}" data-r="skip" aria-label="Пропустить">${icon('skip')}<small>Пропустить</small></button>
      <button class="tb fav" data-action="tasteFav" data-id="${r.id}" aria-label="В избранное">${icon('star')}<small>Избранное</small></button>
      <button class="tb like" data-action="tasteRate" data-id="${r.id}" data-r="like" aria-label="Нравится">${icon('heart')}<small>Нравится</small></button>
    </div>` : empty('Все блюда оценены', 'Оценки можно поменять в списке ниже или в карточке рецепта.');
  return `<div class="page taste">
    <header class="page-head"><div><div class="kicker">Оценено ${done} из ${total}</div><h1>Мои вкусы</h1></div>
      <button class="icon-btn" data-action="undoRate" ${hist.length ? '' : 'disabled'} aria-label="Отменить последнее действие" title="Отменить">${icon('undo')}</button></header>
    <div class="bar thin"><span style="width:${Math.round(done / total * 100)}%"></span></div>
    <p class="muted small">Свайп вправо — нравится, влево — не нравится. Оценки влияют на подбор меню: «не нравится» и «слишком сложно» исключают блюдо, «нравится» и «избранное» — чаще ставят его в меню.</p>
    ${card}
    ${ratedList(app)}
  </div>`;
}

function ratedList(app) {
  const { ratings, favorites } = app.state.prefs;
  const groups = [['favorite', `${icon('star', 's')} Избранное`, favorites], ...Object.entries(RATING).map(([k, v]) => [k, `${icon(v.ic, 's')} ${v.name}`, Object.keys(ratings).filter((id) => ratings[id] === k)])];
  const blocks = groups.filter(([, , ids]) => ids.length).map(([k, title, ids]) => `
    <details class="card rated" data-keep="rated-${k}" ${app.ui.open?.has('rated-' + k) ? 'open' : ''}><summary>${title} <span class="muted">${ids.length}</span>${icon('chevron', 'chev')}</summary>
      <div class="rated-list">${ids.map((id) => app.data.byId.get(id)).filter(Boolean).map((r) => `
        <div class="rated-row"><a href="#/recipe/${r.id}">${esc(r.name)}</a>
          <button class="icon-btn sm" data-action="${k === 'favorite' ? 'favToggle' : 'clearRating'}" data-id="${r.id}" aria-label="Убрать оценку" title="Убрать">${icon('close')}</button></div>`).join('')}</div></details>`);
  return blocks.length ? `<h3 class="mt">Мои оценки</h3>${blocks.join('')}` : '';
}

export function renderFavorites(app) {
  const fav = app.state.prefs.favorites.map((id) => app.data.byId.get(id)).filter(Boolean);
  const liked = Object.entries(app.state.prefs.ratings).filter(([, v]) => v === 'like').map(([id]) => app.data.byId.get(id)).filter((r) => r && !app.state.prefs.favorites.includes(r.id));
  return `<div class="page">
    <header class="page-head"><h1>Избранное</h1><span class="muted">${fav.length}</span></header>
    ${fav.length ? `<div class="tiles">${fav.map((r) => recipeTile(app, r)).join('')}</div>` : empty('Пока пусто', 'Добавляйте блюда звёздочкой в карточке рецепта или в разделе «Мои вкусы».', '<a class="btn primary" href="#/taste">Оценить блюда</a>')}
    ${liked.length ? `<h3 class="mt">Нравятся (${liked.length})</h3><div class="tiles">${liked.map((r) => recipeTile(app, r)).join('')}</div>` : ''}
  </div>`;
}

function rateAndNext(app, id, r) {
  app.commit((s) => {
    s.prefs.history = [...(s.prefs.history || []).slice(-49), { id, prevRating: s.prefs.ratings[id] ?? null, prevFav: s.prefs.favorites.includes(id) }];
    s.prefs.ratings[id] = r;
  });
}

export const actions = {
  tasteRate(app, ds) { animateOut(ds.r === 'like' ? 1 : ds.r === 'dislike' ? -1 : 0, () => rateAndNext(app, ds.id, ds.r)); },
  tasteFav(app, ds) {
    animateOut(1, () => app.commit((s) => {
      s.prefs.history = [...(s.prefs.history || []).slice(-49), { id: ds.id, prevRating: s.prefs.ratings[ds.id] ?? null, prevFav: s.prefs.favorites.includes(ds.id) }];
      if (!s.prefs.favorites.includes(ds.id)) s.prefs.favorites.push(ds.id);
    }));
  },
  clearRating(app, ds) {
    app.commit((s) => {
      s.prefs.history = [...(s.prefs.history || []).slice(-49), { id: ds.id, prevRating: s.prefs.ratings[ds.id] ?? null, prevFav: s.prefs.favorites.includes(ds.id) }];
      delete s.prefs.ratings[ds.id];
    });
    app.toast('Оценка снята', { label: 'Отменить', run: () => recipeActions.undoRate(app) });
  },
};

function animateOut(dir, done) {
  const card = document.getElementById('swipeCard');
  if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
  card.style.transition = 'transform .28s ease, opacity .28s ease';
  card.style.transform = dir ? `translateX(${dir * 120}%) rotate(${dir * 18}deg)` : 'translateY(-30px) scale(.94)';
  card.style.opacity = '0';
  setTimeout(done, 240);
}

/** Свайп карточки пальцем или мышью. */
const mounted = new WeakSet(); // экран обновляется точечно — обработчики вешаются на карточку один раз
export function mount(app, view) {
  const card = view.querySelector('#swipeCard');
  if (!card || mounted.has(card)) return;
  mounted.add(card);
  let x0 = null, dx = 0;
  const like = () => card.querySelector('.swipe-stamp.like'), nope = () => card.querySelector('.swipe-stamp.nope');
  card.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a,button')) return;
    x0 = e.clientX; dx = 0; card.setPointerCapture(e.pointerId); card.style.transition = 'none';
  });
  card.addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    like().style.opacity = Math.max(0, Math.min(1, dx / 90));
    nope().style.opacity = Math.max(0, Math.min(1, -dx / 90));
  });
  const end = () => {
    if (x0 === null) return;
    x0 = null;
    if (Math.abs(dx) > 100) {
      const r = dx > 0 ? 'like' : 'dislike';
      animateOut(dx > 0 ? 1 : -1, () => rateAndNext(app, card.dataset.id, r));
    } else {
      card.style.transition = 'transform .25s ease';
      card.style.transform = '';
      like().style.opacity = 0; nope().style.opacity = 0;
    }
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}
