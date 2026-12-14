// Главный экран: бюджет, статус меню, меню на сегодня, подсказки при нехватке бюджета.
import { MEALS, CATEGORIES } from '../core/constants.js';
import { optimizeBudget, planCost, planGroups, PLAN_MODES } from '../core/planner.js';
import { budgetCard, costDetails, priceStatus, storeBadge, priceUpdateNotes, dishIcon, mealIcon } from './components.js';
import { esc, icon, money, weekday, dayMonth, plural } from './util.js';

export function render(app) {
  const st = app.state;
  const plan = st.plan;
  const list = plan ? app.shoppingList() : null;
  const over = plan && st.settings.budget && list.knownTotal > st.settings.budget;
  const problems = st.planMeta?.problems || [];
  return `<div class="page home">
    <header class="page-head"><div><div class="kicker">${weekday(app.today, true)}, ${dayMonth(app.today)}</div>
      <h1>Что едим${plan ? ' сегодня' : ''}?</h1></div>
      <a class="icon-btn" href="#/settings" aria-label="Настройки">${icon('settings')}</a></header>
    ${app.planOutdated() ? `<div class="note info row-between">${icon('refresh')}<span>Настройки изменились после составления меню.</span>
      <button class="btn small primary" data-action="generate">Обновить меню</button></div>` : ''}
    ${priceUpdateNotes(app)}
    <div class="home-grid">
      <div>${budgetCard(app)}
        ${over ? overBudget(app, list) : ''}
        ${problems.length ? `<div class="note warn">${icon('warn')}<div>Для ${problems.length} ${plural(problems.length, 'приёма', 'приёмов', 'приёмов')} пищи нет подходящих блюд. Ослабьте ограничения в <a href="#/settings">настройках</a>.</div></div>` : ''}
        ${plan ? '' : intro(app)}
        ${infoStrip(app)}
      </div>
      <div>${plan ? todayMenu(app) : ''}
        ${plan ? nutritionNotes(app) : ''}
        ${costDetails(app)}
        ${priceStatus(app)}
      </div>
    </div>
    <div class="quick">
      <a class="quick-item card" href="#/shopping">${icon('cart', 'accent')}<span>Покупки</span>${list ? `<small>${list.buy.length + list.unknown.length} поз.</small>` : ''}</a>
      <a class="quick-item card" href="#/plan">${icon('calendar', 'accent')}<span>Меню</span></a>
      <a class="quick-item card" href="#/taste">${icon('taste', 'accent')}<span>Мои вкусы</span></a>
      <a class="quick-item card" href="#/compare">${icon('scale', 'accent')}<span>Где дешевле</span></a>
    </div>
    ${plan ? `<div class="row gap center mt"><button class="btn ghost" data-action="regenerate">${icon('refresh')} Другой вариант меню</button></div>` : ''}
  </div>`;
}

function intro(app) {
  return `<div class="card intro">
    <p>Меню составляется на устройстве по вашим настройкам и вкусам. Стоимость — по реальным ценам магазинов, целыми упаковками.</p>
    <p class="muted small">Подходит блюд: ${app.ctx().allowed.length} из ${app.data.recipes.length}.</p></div>`;
}

/** Компактный блок: кто ест, магазины, период. */
function infoStrip(app) {
  const s = app.state.settings;
  const people = `${s.adults} ${plural(s.adults, 'взрослый', 'взрослых', 'взрослых')}${s.children ? ` + ${s.children} ${plural(s.children, 'ребёнок', 'ребёнка', 'детей')}` : ''}`;
  const plan = app.state.plan;
  const period = plan ? `${dayMonth(plan.days[0].date)} — ${dayMonth(plan.days[plan.days.length - 1].date)}` : `${s.period.days} ${plural(s.period.days, 'день', 'дня', 'дней')}`;
  return `<a class="card info-strip" href="#/settings" aria-label="Настройки: семья, магазины, период">
    <span class="is-i">${icon('users', 'accent')}<b>${people}</b></span>
    <span class="is-i stores">${s.chains.length ? s.chains.slice(0, 4).map((c) => storeBadge(app, c, 'xs')).join('') + (s.chains.length > 4 ? `<small>+${s.chains.length - 4}</small>` : '') : '<small>магазины не выбраны</small>'}</span>
    <span class="is-i">${icon('calendar', 'accent')}<b>${period}</b></span>
  </a>`;
}

const NUT_SHORT = { kcal: 'мало энергии', protein: 'мало белка', fiber: 'мало клетчатки', veg: 'мало овощей и фруктов', fat: 'много жиров', processed: 'часто колбасные изделия' };

/** Недостатки рациона: коротко видны сразу, подробности — по нажатию. */
export function nutritionNotes(app) {
  const rep = app.report();
  const w = rep?.nutrition?.warnings || [];
  if (!w.length) return '';
  const head = w.map((x) => NUT_SHORT[x.key] || x.key).join(', ');
  return `<details class="note warn nut-note" data-keep="nut-note" ${app.ui.open?.has('nut-note') ? 'open' : ''}>
    <summary>${icon('warn')}<span><b>Рацион:</b> ${esc(head)}</span>${icon('chevron', 'chev')}</summary>
    <ul class="plain">${w.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>
    <p class="tiny muted">В среднем на взрослого с ориентиром 2000 ккал. Попробуйте другой вариант меню или замените блюда. Это ориентир, а не медицинская рекомендация.</p></details>`;
}

/** Стоимость приёма пищи на нужное число порций: доля продуктов, которые уйдут в блюда. */
function mealCost(app, es) {
  let sum = 0, complete = true;
  for (const e of es) {
    const r = app.data.byId.get(e.recipeId);
    if (!r) continue;
    const c = app.recipeCost(r, e.servings);
    sum += c.consumed;
    if (!c.complete) complete = false;
  }
  return { sum, complete };
}

export function mealTime(app, es) {
  const cooked = es.filter((e) => e.cook);
  if (!cooked.length) return 'разогреть';
  const active = cooked.reduce((a, e) => a + (app.data.byId.get(e.recipeId)?.time.active || 0), 0);
  const total = Math.max(0, ...cooked.map((e) => app.data.byId.get(e.recipeId)?.time.total || 0));
  return `${active} мин${total > active + 5 ? ` · всего ${total}` : ''}`;
}

export function mealCostText(app, es) {
  if (!app.prices()) return '';
  const c = mealCost(app, es);
  return c.complete ? `≈ ${money(c.sum)}` : `от ${money(c.sum)}`;
}

function todayMenu(app) {
  const plan = app.state.plan;
  let i = plan.days.findIndex((d) => d.date === app.today);
  const isToday = i >= 0;
  if (i < 0) i = app.today < plan.days[0].date ? 0 : plan.days.length - 1;
  const day = plan.days[i];
  const rows = plan.meals.filter((m) => day.meals[m]?.length).map((m) => {
    const es = day.meals[m];
    return `<div class="tm-meal">
      <div class="tm-head">${mealIcon(m)}<b>${MEALS[m].name}</b><span class="tm-meta">${icon('clock')}${mealTime(app, es)}${mealCostText(app, es) ? ` · ${mealCostText(app, es)}` : ''}</span></div>
      ${es.map((e) => { const r = app.data.byId.get(e.recipeId); return r ? `<div class="tm-dish ${e.role === 'side' || e.role === 'extra' ? 'sub' : ''}">
        <a href="#/recipe/${r.id}/${e.cook ? e.portions : e.servings}/${e.scale || 1}"><span class="dish-mini" style="--h:${(CATEGORIES[r.category] || { hue: 30 }).hue}">${dishIcon(r)}</span><span>${esc(r.name)}</span></a>
        <button class="icon-btn sm" data-action="replaceOpen" data-group="${e.groupId}" aria-label="Заменить: ${esc(r.name)}">${icon('swap')}</button></div>` : ''; }).join('')}
    </div>`;
  }).join('');
  return `<section class="card today-card">
    <div class="row-between"><h3>${isToday ? 'Сегодня' : `${weekday(day.date, true)}, ${dayMonth(day.date)}`}</h3>
      <a class="link" href="#/day/${i}">Весь день →</a></div>
    ${rows || '<p class="muted">На этот день блюд нет.</p>'}
  </section>`;
}

function overBudget(app, list) {
  const st = app.state;
  const s = st.settings;
  const tips = [];
  if (st.shopping.mode === 'single') tips.push(`<button class="tip" data-action="tipMix">${icon('cart')} Покупать в разных магазинах — где дешевле</button>`);
  if (!s.batch.on) tips.push(`<button class="tip" data-action="tipBatch">${icon('jar')} Включить готовку впрок</button>`);
  const dbChains = app.index().chains();
  if (s.chains.length && s.chains.length < dbChains.length) tips.push(`<a class="tip" href="#/settings">${icon('store')} Добавить магазины (${dbChains.filter((c) => !s.chains.includes(c)).join(', ')})</a>`);
  tips.push(`<button class="tip" data-action="tipCheapest">${icon('search')} Найти самый дешёвый вариант меню</button>`);
  tips.push(`<a class="tip" href="#/pantry">${icon('home')} Отметить продукты, которые уже есть дома</a>`);
  if (!list.unknown.length) {
    const need = Math.ceil(list.knownTotal / 50) * 50;
    tips.push(`<button class="tip" data-action="tipBudget" data-v="${need}">${icon('wallet')} Увеличить бюджет до ${money(need)}</button>`);
  }
  return `<details class="card over-card" data-keep="over-tips" ${app.ui.open?.has('over-tips') ? 'open' : ''}><summary><b>Как уложиться в бюджет</b>${icon('chevron', 'chev')}</summary>
    <p class="muted small">Порции и приёмы пищи не сокращаются — меняются блюда, магазины или бюджет.</p>
    <div class="tips">${tips.join('')}</div></details>`;
}

export const actions = {
  generate(app) {
    const r = app.generate();
    app.render();
    app.toast(r.problems.length ? 'Меню составлено, но не для всех приёмов пищи' : 'Меню составлено');
  },
  async regenerate(app) {
    if (!(await app.confirm('Составить другой вариант меню? Текущее меню и отметки в списке покупок будут заменены.', 'Составить'))) return;
    app.generate({ newSeed: true });
    app.render();
    app.toast('Готов новый вариант меню');
  },
  tipMix(app) { app.commit((s) => { s.shopping.mode = 'cheapest'; }); app.toast('Покупки: где дешевле'); },
  tipBatch(app) { app.commit((s) => { s.settings.batch.on = true; }); app.toast('Готовка впрок включена — пересоздайте меню'); },
  tipBudget(app, ds) { app.commit((s) => { s.settings.budget = Number(ds.v); }); app.toast('Бюджет изменён'); },
  tipCheapest(app) {
    const ctx = app.ctx();
    const before = planCost(app.state.plan, ctx);
    const res = optimizeBudget(app.state.plan, { ...ctx, settings: { ...ctx.settings, budget: 1 } }, 150);
    const after = planCost(res.plan, ctx);
    if (after.cost >= before.cost - 1) { app.toast('Более дешёвого варианта при текущих настройках не нашлось'); return; }
    app.openSheet(`<h3 class="sheet-title">Самый дешёвый найденный вариант</h3>
      <p>Известная стоимость: <b>${money(after.cost)}</b> вместо ${money(before.cost)} (заменено блюд: ${res.steps}).</p>
      ${after.unknown ? `<p class="muted">Продуктов без цены: ${after.unknown}. Полная стоимость будет известна после ввода их цен.</p>` : ''}
      ${app.state.settings.budget && after.cost > app.state.settings.budget ? `<p class="warn-text">Даже этот вариант дороже бюджета на ${money(after.cost - app.state.settings.budget)}. Честно: при текущих магазинах и ограничениях бюджета не хватает.</p>` : ''}
      <div class="row gap end mt"><button class="btn ghost" data-action="closeSheet">Оставить как есть</button>
      <button class="btn primary" id="applyCheap">Применить</button></div>`, {
      onMount: (b) => { b.querySelector('#applyCheap').onclick = () => {
        app.commit((s) => { s.plan = res.plan; s.shopping.checked = {}; }); app.closeSheet(); app.toast('Меню обновлено, список покупок пересчитан');
      }; },
    });
  },
};
