// Календарь рациона, меню на день, замена блюд с пересчётом покупок.
import { MEALS, CATEGORIES } from '../core/constants.js';
import { applyReplacement, replacementOptions, planGroups, dayKcal as dayKcalCore, pinnedGroups, setPinned, removeGroup, addDish, mealIssues } from '../core/planner.js';
import { dayNutrition, dayTarget } from '../core/nutrition.js';
import { checkRecipe } from '../core/filters.js';
import { photo, empty, backHeader, mealIcon, dishIcon } from './components.js';
import { mealTime, mealCostText } from './home.js';
import { esc, icon, money, weekday, dayMonth, dayNum, plural } from './util.js';

function portionsText(n) {
  const v = Math.round(n * 10) / 10;
  return `${v.toLocaleString('ru-RU')} ${Number.isInteger(v) ? plural(v, 'порция', 'порции', 'порций') : 'порции'}`;
}

function dayKcal(app, day) { return dayKcalCore(day, app.data.byId); }

export function renderCalendar(app) {
  const plan = app.state.plan;
  if (!plan) return `<div class="page"><header class="page-head"><h1>Меню</h1></header>
    ${empty('Меню ещё не составлено', 'Нажмите кнопку — приложение подберёт блюда под ваши настройки и бюджет.', '<button class="btn primary" data-action="generate">Составить меню</button>')}</div>`;
  const first = plan.days[0].date, last = plan.days.at(-1).date;
  const pinnedN = pinnedGroups(plan).length;
  return `<div class="page">
    <header class="page-head"><div><div class="kicker">${dayMonth(first)} — ${dayMonth(last)}</div><h1>Меню на ${plan.daysCount} ${plural(plan.daysCount, 'день', 'дня', 'дней')}</h1></div>
      <button class="icon-btn" data-action="regenerate" aria-label="Другой вариант меню" title="Другой вариант меню">${icon('refresh')}</button></header>
    ${app.planOutdated() ? `<div class="note info row-between">${icon('refresh')}<span>Настройки изменились после составления меню.</span><button class="btn small primary" data-action="generate">Обновить меню</button></div>` : ''}
    <p class="hint cal-hint">Ккал — на одного взрослого с ориентиром 2000 ккал.${pinnedN ? ` Закреплено блюд: ${pinnedN} — останутся при новом варианте меню.` : ''}</p>
    <div class="cal-grid">${plan.days.map((d, i) => {
      const today = d.date === app.today;
      return `<a class="cal-day card ${today ? 'today' : ''}" href="#/day/${i}">
        <div class="cal-head"><span class="cal-num">${dayNum(d.date)}</span><span class="cal-wd">${weekday(d.date)}${today ? ' · сегодня' : ''}</span><span class="cal-kcal">${dayKcal(app, d)} ккал</span></div>
        ${plan.meals.map((m) => {
          const es = d.meals[m];
          if (!es?.length) return `<div class="cal-meal empty-m">${mealIcon(m)}<span class="muted">нет блюда</span></div>`;
          const cost = mealCostText(app, es);
          return `<div class="cal-meal">${mealIcon(m)}<span class="cm-n">${es.map((e) => `${e.pinned ? icon('tack', 'pin-ic') : ''}${esc(app.data.byId.get(e.recipeId)?.name)}`).join(' + ')}${es[0].cook ? '' : ' <i class="muted" title="из заготовки">↺</i>'}
            <small class="cm-meta">${mealTime(app, es)}${cost ? ` · ${cost}` : ''}</small></span></div>`;
        }).join('')}
      </a>`;
    }).join('')}</div>
    <p class="muted small">↺ — из заготовки прошлого дня.</p>
  </div>`;
}

export function renderDay(app, params) {
  const plan = app.state.plan;
  const i = Number(params[0]) || 0;
  if (!plan || !plan.days[i]) return `<div class="page">${backHeader('День', '#/plan')}${empty('Нет такого дня', 'Составьте меню заново.')}</div>`;
  const day = plan.days[i];
  const groups = planGroups(plan);
  const ctx = app.ctx();
  const nav = `<div class="day-nav">
    ${i > 0 ? `<a class="icon-btn" href="#/day/${i - 1}" aria-label="Предыдущий день">${icon('back')}</a>` : '<span class="icon-btn ghost-sp"></span>'}
    <div class="day-strip">${plan.days.map((d, j) => `<a href="#/day/${j}" class="ds ${j === i ? 'on' : ''} ${d.date === app.today ? 'today' : ''}"><small>${weekday(d.date)}</small><b>${dayNum(d.date)}</b></a>`).join('')}</div>
    ${i < plan.days.length - 1 ? `<a class="icon-btn" href="#/day/${i + 1}" aria-label="Следующий день">${icon('chevron')}</a>` : '<span class="icon-btn ghost-sp"></span>'}</div>`;
  const meals = plan.meals.map((m) => mealBox(app, day.meals[m] || [], m, i, groups, ctx)).join('');
  return `<div class="page">
    ${backHeader(`${weekday(day.date, true)}, ${dayMonth(day.date)}`, '#/plan')}
    ${nav}
    ${meals}
    ${daySummary(app, day)}
  </div>`;
}

function daySummary(app, day) {
  const n = Object.fromEntries(Object.entries(dayNutrition(day, app.data.byId)).map(([k, v]) => [k, Math.round(v)]));
  const target = dayTarget(app.state.plan.meals);
  const fatPct = n.kcal ? Math.round(n.f * 9 / n.kcal * 100) : 0;
  const warns = [];
  if (n.kcal < 0.85 * target) warns.push(`День легче ориентира (≈ ${target} ккал). Добавьте блюдо или перекус.`);
  if (n.processed > 1) warns.push('Два блюда с колбасными изделиями в один день — замените одно.');
  if (fatPct > 40) warns.push(`Много жиров: ${fatPct} % энергии (ориентир до 35 %).`);
  if (n.fib < 18) warns.push(`Мало клетчатки: ${n.fib} г (ориентир от 20–25 г). Добавьте овощи, крупы или бобовые.`);
  if (n.vegG + n.fruitG < 300) warns.push(`Мало овощей и фруктов: ${n.vegG + n.fruitG} г (ориентир около 400 г).`);
  return `<details class="card more-card day-sum" data-keep="day-nut" ${app.ui.open?.has('day-nut') ? 'open' : ''}>
    <summary><span>Пищевая ценность: <b>${n.kcal}</b> ккал${warns.length ? ` · <span class="warn-text">${warns.length} ${plural(warns.length, 'замечание', 'замечания', 'замечаний')}</span>` : ''}</span>${icon('chevron', 'chev')}</summary>
    <div class="nut-row mt-s"><span><b>${n.p}</b> г белка</span><span><b>${n.f}</b> г жиров (${fatPct} %)</span><span><b>${n.c}</b> г углев.</span><span><b>${n.fib}</b> г клетч.</span><span><b>${n.vegG + n.fruitG}</b> г овощей и фруктов</span></div>
    <p class="tiny muted">На одного взрослого с ориентиром 2000 ккал; порции остальных пропорциональны их ориентиру. Ориентировочно, по справочнику.</p>
  </details>
  ${warns.length ? `<div class="note warn small">${icon('warn')}<ul class="plain">${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}`;
}

/** Карточка приёма пищи: основное, гарнир и дополнение вместе; порции — один раз, если у всех блюд одинаковые. */
function mealBox(app, es, m, dayIndex, groups, ctx) {
  const issues = mealIssues(es, ctx);
  const portions = es.map((e) => e.servings);
  const same = es.length && portions.every((v) => Math.abs(v - portions[0]) < 0.01);
  const sc = es.find((e) => e.role !== 'extra')?.scale || 1;
  const cost = es.length ? mealCostText(app, es) : '';
  return `<section class="card meal-box" data-k="meal-${m}">
    <div class="mb-head">${mealIcon(m)}<b>${MEALS[m].name}</b>${es.length ? `<span class="tm-meta">${icon('clock')}${mealTime(app, es)}${cost ? ` · ${cost}` : ''}</span>` : ''}</div>
    ${same ? `<div class="mb-sub">На ${portionsText(portions[0])}${Math.abs(sc - 1) >= 0.05 ? ` <button class="link-btn" data-action="scaleInfo" data-sc="${sc}">порция ×${sc.toLocaleString('ru-RU')}</button>` : ''}</div>` : ''}
    ${es.map((e) => dishRow(app, e, same, groups)).join('')}
    ${issues.filter((x) => x !== 'нет блюда').map((x) => `<p class="small warn-text">${icon('warn')} ${esc(x)}</p>`).join('')}
    ${!es.length ? '<p class="small warn-text">Нет блюда на этот приём пищи.</p>' : ''}
    <button class="link-btn add-dish" data-action="addDishOpen" data-day="${dayIndex}" data-meal="${m}">${icon('plus')} Добавить блюдо</button>
  </section>`;
}

function dishRow(app, e, samePortions, groups) {
  const r = app.data.byId.get(e.recipeId);
  if (!r) return '';
  const g = groups.find((x) => x.groupId === e.groupId);
  const cookDay = g ? app.state.plan.days[g.startDay] : null;
  const role = e.role === 'side' ? 'гарнир' : e.role === 'extra' ? 'дополнение' : '';
  const notes = [];
  if (role) notes.push(role);
  if (e.cook && e.batchDays > 1) notes.push(`готовим на ${e.batchDays} ${plural(e.batchDays, 'день', 'дня', 'дней')}: ${portionsText(e.portions)}`);
  else if (!e.cook) notes.push(`из заготовки от ${cookDay ? weekday(cookDay.date) : 'прошлого дня'}`);
  if (!samePortions) notes.push(portionsText(e.servings));
  if (e.pinned) notes.push('закреплено');
  return `<div class="mb-dish ${e.role === 'side' || e.role === 'extra' ? 'sub' : ''}">
    <a href="#/recipe/${r.id}/${e.cook ? e.portions : e.servings}/${e.scale || 1}"><span class="dish-mini" style="--h:${(CATEGORIES[r.category] || { hue: 30 }).hue}">${dishIcon(r)}</span>
      <span class="mbd-t"><span class="mbd-n">${e.pinned ? icon('tack', 'pin-ic') : ''}${esc(r.name)}</span>${notes.length ? `<small>${esc(notes.join(' · '))}</small>` : ''}</span></a>
    <button class="icon-btn sm" data-action="replaceOpen" data-group="${e.groupId}" aria-label="Заменить: ${esc(r.name)}">${icon('swap')}</button>
    <button class="icon-btn sm" data-action="dishMenu" data-group="${e.groupId}" aria-label="Ещё: ${esc(r.name)}">${icon('more')}</button>
  </div>`;
}

function costToast(app, before, beforeUnknown, word) {
  const after = app.shoppingList();
  app.toast(`${word}. Покупки: ${money(before)} → ${money(after.knownTotal)}${after.unknown.length !== beforeUnknown ? `, без цены: ${after.unknown.length}` : ''}`);
}

export const actions = {
  scaleInfo(app, ds) {
    const sc = Number(ds.sc);
    app.openSheet(`<h3 class="sheet-title">Размер порции ×${sc.toLocaleString('ru-RU')}</h3>
      <p>${sc > 1 ? 'Блюда этого приёма пищи лёгкие, поэтому порция увеличена — чтобы хватило по калорийности.' : 'Блюда сытные, поэтому порция чуть меньше стандартной — калорий достаточно.'}
      Продукты и стоимость посчитаны уже с учётом этого, и рецепт открывается на то же количество порций.</p>`);
  },
  dishMenu(app, ds) {
    const plan = app.state.plan;
    const g = planGroups(plan).find((x) => x.groupId === ds.group);
    if (!g) return;
    const r = app.data.byId.get(g.recipeId);
    const pinned = g.entries.some(({ e }) => e.pinned);
    app.openSheet(`<h3 class="sheet-title">${esc(r?.name || '')}</h3>
      ${g.entries.length > 1 ? `<p class="muted small">Готовится на ${g.entries.length} ${plural(g.entries.length, 'день', 'дня', 'дней')} — действие относится ко всем этим дням.</p>` : ''}
      <div class="menu-list">
        <a class="menu-item card" href="#/recipe/${g.recipeId}">${icon('book', 'accent')}<span>Открыть рецепт</span></a>
        <button class="menu-item card" data-action="pinToggle" data-group="${g.groupId}">${icon('tack', 'accent')}<span>${pinned ? 'Открепить' : 'Закрепить — оставить при новом варианте меню'}</span></button>
        <button class="menu-item card" data-action="replaceOpen" data-group="${g.groupId}">${icon('swap', 'accent')}<span>Заменить</span></button>
        <button class="menu-item card danger" data-action="removeDish" data-group="${g.groupId}">${icon('trash')}<span>Убрать из меню</span></button>
      </div>`);
  },
  pinToggle(app, ds) {
    const g = planGroups(app.state.plan).find((x) => x.groupId === ds.group);
    if (!g) return;
    const on = !g.entries.some(({ e }) => e.pinned);
    app.commit((s) => { s.plan = setPinned(s.plan, ds.group, on); });
    app.closeSheet();
    app.toast(on ? 'Закреплено — останется при новом варианте меню' : 'Откреплено');
  },
  async removeDish(app, ds) {
    const g = planGroups(app.state.plan).find((x) => x.groupId === ds.group);
    if (!g) return;
    const r = app.data.byId.get(g.recipeId);
    app.closeSheet();
    const es = app.state.plan.days[g.startDay].meals[g.meal] || [];
    const lastMain = g.role !== 'extra' && g.role !== 'side' && !es.some((e) => e.groupId !== g.groupId && e.role !== 'extra' && e.role !== 'side');
    if (lastMain && !(await app.confirm(`Убрать «${r?.name}»? В этом приёме пищи не останется основного блюда — рацион станет менее сытным.`, 'Убрать', true))) return;
    const list = app.shoppingList();
    const before = list.knownTotal, bu = list.unknown.length;
    app.commit((s) => { s.plan = removeGroup(s.plan, ds.group, app.ctx()); });
    costToast(app, before, bu, 'Убрано');
  },
  addDishOpen(app, ds) {
    const d = Number(ds.day), meal = ds.meal;
    const ctx = app.ctx();
    const all = app.data.recipes;
    const fits = (r) => r.mealTypes.includes(meal);
    const renderList = (q, showAll) => {
      const ql = q.trim().toLowerCase();
      const list = all.filter((r) => (showAll || (fits(r) && ctx.allowed.includes(r))) && (!ql || r.name.toLowerCase().includes(ql)))
        .sort((a, b) => (fits(b) - fits(a)) || a.name.localeCompare(b.name, 'ru')).slice(0, 80);
      if (!list.length) return '<p class="muted">Ничего не найдено.</p>';
      return list.map((r) => { const chk = checkRecipe(r, ctx.settings, ctx.prefs); return `<button class="repl" data-pick="${r.id}">
        ${photo(r, 'xs')}<span class="repl-b"><b>${esc(r.name)}</b><span class="tiny muted">${r.time.active} мин · ${CATEGORIES[r.category].name}${!fits(r) ? ' · обычно не для этого приёма пищи' : ''}${!chk.ok ? ` · <span class="warn-text">${esc(chk.reasons[0])}</span>` : ''}</span></span></button>`; }).join('');
    };
    app.openSheet(`<h3 class="sheet-title">Добавить: ${MEALS[meal].name.toLowerCase()}</h3>
      <label class="search">${icon('search')}<input type="search" placeholder="Поиск блюда" id="addQ"></label>
      <label class="switch-row small"><span class="lbl">Показать все блюда, в том числе не подходящие под настройки</span><input type="checkbox" class="switch" id="addAll"></label>
      <div class="repl-list" id="addList">${renderList('', false)}</div>`, {
      onMount: (body) => {
        const listEl = body.querySelector('#addList'), q = body.querySelector('#addQ'), all2 = body.querySelector('#addAll');
        const upd = () => { listEl.innerHTML = renderList(q.value, all2.checked); };
        q.addEventListener('input', upd); all2.addEventListener('change', upd);
        listEl.addEventListener('click', async (ev) => {
          const b = ev.target.closest('[data-pick]');
          if (!b) return;
          const r = app.data.byId.get(b.dataset.pick);
          const chk = checkRecipe(r, ctx.settings, ctx.prefs);
          if (!chk.ok && !(await app.confirm(`«${r.name}» не подходит под ваши настройки: ${chk.reasons.join('; ').toLowerCase()}. Всё равно добавить?`, 'Добавить', true))) return;
          const list = app.shoppingList();
          const before = list.knownTotal, bu = list.unknown.length;
          app.commit((s) => { s.plan = addDish(s.plan, d, meal, r.id, app.ctx()); });
          app.closeSheet();
          costToast(app, before, bu, 'Добавлено');
        });
      },
    });
  },
  replaceOpen(app, ds) {
    const plan = app.state.plan;
    const ctx = app.ctx();
    const group = planGroups(plan).find((g) => g.groupId === ds.group);
    if (!group) return;
    const cur = app.data.byId.get(group.recipeId);
    const opts = replacementOptions(plan, ds.group, ctx);
    const renderList = (q) => {
      const ql = q.trim().toLowerCase();
      const list = opts.filter((o) => !ql || o.recipe.name.toLowerCase().includes(ql)).slice(0, 60);
      if (!list.length) return '<p class="muted">Нет подходящих блюд при текущих настройках.</p>';
      return list.map((o) => `<button class="repl" data-pick="${o.recipe.id}">
        ${photo(o.recipe, 'xs')}
        <span class="repl-b"><b>${esc(o.recipe.name)}</b>
          <span class="tiny muted">${o.recipe.time.active} мин · ${CATEGORIES[o.recipe.category].name}${o.fav ? ' · в избранном' : ''}${o.repeats ? ' · <span class="warn-text">повтор белка или гарнира в этот день</span>' : ''}</span></span>
        <span class="repl-d ${o.deltaCost > 0 ? 'up' : o.deltaCost < 0 ? 'down' : ''}">${o.deltaCost > 0 ? '+' : ''}${o.deltaCost ? money(o.deltaCost) : '±0 ₽'}
          ${o.deltaUnknown > 0 ? `<small class="warn-text">+${o.deltaUnknown} без цены</small>` : ''}${o.deltaUnknown < 0 ? `<small class="ok-text">${o.deltaUnknown} без цены</small>` : ''}</span>
      </button>`).join('');
    };
    app.openSheet(`<h3 class="sheet-title">Заменить «${esc(cur?.name)}»</h3>
      <p class="muted small">${MEALS[group.meal].name}${group.entries.length > 1 ? ` · замена применится ко всем ${group.entries.length} дням этой заготовки` : ''}. Справа — как изменится стоимость всего списка покупок.</p>
      <label class="search">${icon('search')}<input type="search" placeholder="Поиск блюда" id="replQ"></label>
      <div class="repl-list" id="replList">${renderList('')}</div>`, {
      onMount: (body) => {
        const listEl = body.querySelector('#replList');
        body.querySelector('#replQ').addEventListener('input', (ev) => { listEl.innerHTML = renderList(ev.target.value); });
        listEl.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-pick]');
          if (!b) return;
          const before = app.shoppingList().knownTotal;
          const beforeUnknown = app.shoppingList().unknown.length;
          const newPlan = applyReplacement(app.state.plan, ds.group, b.dataset.pick, ctx);
          app.commit((s) => { s.plan = newPlan; });
          app.closeSheet();
          const after = app.shoppingList();
          app.toast(`Заменено. Покупки: ${money(before)} → ${money(after.knownTotal)}${after.unknown.length !== beforeUnknown ? `, без цены: ${after.unknown.length}` : ''}`);
        });
      },
    });
  },
};
