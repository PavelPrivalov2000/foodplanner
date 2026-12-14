// Календарь рациона, меню на день, замена блюд с пересчётом покупок.
import { MEALS, CATEGORIES } from '../core/constants.js';
import { applyReplacement, replacementOptions, planGroups, dayKcal as dayKcalCore } from '../core/planner.js';
import { dayNutrition, dayTarget } from '../core/nutrition.js';
import { photo, metaChips, empty, backHeader, mealIcon } from './components.js';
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
  return `<div class="page">
    <header class="page-head"><div><div class="kicker">${dayMonth(first)} — ${dayMonth(last)}</div><h1>Меню на ${plan.daysCount} ${plural(plan.daysCount, 'день', 'дня', 'дней')}</h1></div>
      <button class="icon-btn" data-action="regenerate" aria-label="Другой вариант" title="Другой вариант меню">${icon('refresh')}</button></header>
    ${app.planOutdated() ? `<div class="note info row-between">${icon('refresh')}<span>Настройки изменились после составления меню.</span><button class="btn small primary" data-action="generate">Пересоздать</button></div>` : ''}
    <div class="cal-grid">${plan.days.map((d, i) => {
      const today = d.date === app.today;
      return `<a class="cal-day card ${today ? 'today' : ''}" href="#/day/${i}">
        <div class="cal-head"><span class="cal-num">${dayNum(d.date)}</span><span class="cal-wd">${weekday(d.date)}${today ? ' · сегодня' : ''}</span></div>
        ${plan.meals.map((m) => {
          const es = d.meals[m];
          if (!es?.length) return `<div class="cal-meal empty-m">${mealIcon(m)}<span class="muted">нет блюда</span></div>`;
          return `<div class="cal-meal">${mealIcon(m)}<span class="cm-n">${es.map((e) => esc(app.data.byId.get(e.recipeId)?.name)).join(' + ')}${es[0].cook ? '' : ' <i class="muted">↺</i>'}</span></div>`;
        }).join('')}
        <div class="cal-foot muted tiny">≈ ${dayKcal(app, d)} ккал</div></a>`;
    }).join('')}</div>
    <p class="muted small">↺ — блюдо из заготовки, приготовленной в один из прошлых дней.</p>
  </div>`;
}

export function renderDay(app, params) {
  const plan = app.state.plan;
  const i = Number(params[0]) || 0;
  if (!plan || !plan.days[i]) return `<div class="page">${backHeader('День', '#/plan')}${empty('Нет такого дня', 'Составьте меню заново.')}</div>`;
  const day = plan.days[i];
  const groups = planGroups(plan);
  const nav = `<div class="day-nav">
    ${i > 0 ? `<a class="icon-btn" href="#/day/${i - 1}" aria-label="Предыдущий день">${icon('back')}</a>` : '<span class="icon-btn ghost-sp"></span>'}
    <div class="day-strip">${plan.days.map((d, j) => `<a href="#/day/${j}" class="ds ${j === i ? 'on' : ''} ${d.date === app.today ? 'today' : ''}"><small>${weekday(d.date)}</small><b>${dayNum(d.date)}</b></a>`).join('')}</div>
    ${i < plan.days.length - 1 ? `<a class="icon-btn" href="#/day/${i + 1}" aria-label="Следующий день">${icon('chevron')}</a>` : '<span class="icon-btn ghost-sp"></span>'}</div>`;
  const meals = plan.meals.map((m) => {
    const es = day.meals[m] || [];
    return `<section class="meal-sec"><h3>${mealIcon(m)} ${MEALS[m].name}</h3>
      ${es.length ? es.map((e) => entryCard(app, e, i, groups)).join('') : `<div class="card muted pad">Нет подходящего блюда при текущих ограничениях.</div>`}</section>`;
  }).join('');
  return `<div class="page">
    ${backHeader(`${weekday(day.date, true)}, ${dayMonth(day.date)}`, '#/plan')}
    ${nav}
    ${daySummary(app, day)}
    ${meals}
  </div>`;
}

function daySummary(app, day) {
  const n = Object.fromEntries(Object.entries(dayNutrition(day, app.data.byId)).map(([k, v]) => [k, Math.round(v)]));
  const target = dayTarget(app.state.plan.meals);
  return `<div class="day-sum card">
    <div class="nut-row"><span><b>${n.kcal}</b> ккал</span><span><b>${n.p}</b> г белка</span><span><b>${n.f}</b> г жиров</span><span><b>${n.c}</b> г углев.</span><span><b>${Math.round(n.fib)}</b> г клетч.</span><span><b>${n.vegG + n.fruitG}</b> г овощей и фруктов</span></div>
    <div class="tiny muted">На стандартную порцию — взрослого с потребностью ≈ 2000 ккал; у каждого члена семьи порции пропорциональны его ориентиру. Ориентировочно, по справочнику.</div>
    ${n.kcal < 0.85 * target ? `<div class="note warn">${icon('warn')}<span>День легче ориентира (≈ ${target} ккал на домашние приёмы пищи). Замените лёгкое блюдо или включите перекус.</span></div>` : ''}
    ${n.processed > 1 ? `<div class="note warn">${icon('warn')}<span>Два блюда с колбасными изделиями в один день — замените одно из них.</span></div>` : ''}
  </div>`;
}

function entryCard(app, e, dayIndex, groups) {
  const r = app.data.byId.get(e.recipeId);
  if (!r) return '';
  const g = groups.find((x) => x.groupId === e.groupId);
  const cookDay = g ? app.state.plan.days[g.startDay] : null;
  const role = e.role === 'side' ? 'Гарнир' : e.role === 'main' ? 'Основное' : e.role === 'extra' ? 'Дополнение к приёму пищи' : CATEGORIES[r.category].name;
  let cookNote;
  if (e.cook && e.batchDays > 1) cookNote = `<span class="badge">готовим на ${e.batchDays} ${plural(e.batchDays, 'день', 'дня', 'дней')}: ${portionsText(e.portions)}</span>`;
  else if (e.cook) cookNote = `<span class="badge">${portionsText(e.portions)}</span>`;
  else cookNote = `<span class="badge soft">из заготовки от ${cookDay ? `${weekday(cookDay.date)}, ${dayMonth(cookDay.date)}` : 'прошлого дня'} · ${portionsText(e.servings)}</span>`;
  const sc = e.scale || 1;
  const scaleNote = sc >= 1.05 ? `<span class="badge soft" title="Блюдо лёгкое для этого приёма пищи — порция увеличена, чтобы хватило по калориям. Стоимость учтена.">порция ×${sc.toLocaleString('ru-RU')} для сытности</span>`
    : sc <= 0.95 ? `<span class="badge soft" title="Блюдо сытное — порция чуть меньше стандартной, калорий достаточно.">порция ×${sc.toLocaleString('ru-RU')}: блюдо сытное</span>` : '';
  return `<article class="entry card">
    <a href="#/recipe/${r.id}" class="entry-ph">${photo(r, 'sm')}</a>
    <div class="entry-body">
      <div class="tiny muted">${role}</div>
      <a href="#/recipe/${r.id}" class="entry-name">${esc(r.name)}</a>
      <div class="tile-meta">${metaChips(r)}</div>
      ${cookNote} ${scaleNote}
      <div class="row gap mt-s">
        <a class="btn small light" href="#/recipe/${r.id}">Рецепт</a>
        <button class="btn small ghost" data-action="replaceOpen" data-group="${e.groupId}">${icon('swap')} Заменить</button>
      </div>
    </div></article>`;
}

export const actions = {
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
