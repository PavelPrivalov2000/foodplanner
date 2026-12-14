// Главный экран: бюджет, статус меню, меню на сегодня, подсказки при нехватке бюджета.
import { MEALS } from '../core/constants.js';
import { optimizeBudget, planCost, planGroups, PLAN_MODES } from '../core/planner.js';
import { budgetCard, priceInfo, photo, storeBadge, priceUpdateNotes } from './components.js';
import { personKcal } from '../core/nutrition.js';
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
    ${app.planOutdated() ? `<div class="note info row-between">${icon('refresh')}<span>Настройки или вкусы изменились после составления меню.</span>
      <button class="btn small primary" data-action="generate">Пересоздать</button></div>` : ''}
    ${priceUpdateNotes(app)}
    ${summaryStrip(app)}
    <div class="home-grid">
      <div>${budgetCard(app)}
        ${over ? overBudget(app, list) : ''}
        ${problems.length ? `<div class="note warn">${icon('warn')}<div>Не удалось подобрать блюда для ${problems.length} ${plural(problems.length, 'приёма', 'приёмов', 'приёмов')} пищи — слишком строгие ограничения. Ослабьте фильтры в <a href="#/settings">настройках</a>.</div></div>` : ''}
        ${plan ? nutritionNotes(app) : ''}
        ${priceInfo(app, { compact: true })}
      </div>
      <div>${plan ? todayMenu(app) : intro(app)}</div>
    </div>
    <div class="quick">
      <a class="quick-item card" href="#/shopping">${icon('cart', 'accent')}<span>Список покупок</span>${list ? `<small>${list.buy.length + list.unknown.length} поз.</small>` : ''}</a>
      <a class="quick-item card" href="#/plan">${icon('calendar', 'accent')}<span>Меню на период</span></a>
      <a class="quick-item card" href="#/taste">${icon('taste', 'accent')}<span>Мои вкусы</span></a>
      <a class="quick-item card" href="#/compare">${icon('scale', 'accent')}<span>Где дешевле</span></a>
    </div>
    ${plan ? `<div class="row gap center mt"><button class="btn ghost" data-action="regenerate">${icon('refresh')} Другой вариант меню</button></div>` : ''}
  </div>`;
}

function intro(app) {
  return `<div class="card intro">
    <h3>Как это работает</h3>
    <ol class="steps-list">
      <li>Меню составляется на устройстве — без ИИ и подписок — по вашим настройкам, вкусам и бюджету.</li>
      <li>Стоимость считается по реальным ценам магазинов, с округлением до целых упаковок.</li>
      <li>Продукты без подтверждённой цены не получают выдуманную стоимость — они показываются отдельно.</li>
    </ol>
    <p class="muted small">Подходит блюд под ваши настройки: ${app.ctx().allowed.length} из ${app.data.recipes.length}.</p></div>`;
}

function summaryStrip(app) {
  const s = app.state.settings;
  const pk = personKcal(s);
  const people = `${s.adults} ${plural(s.adults, 'взрослый', 'взрослых', 'взрослых')}${s.children ? ` + ${s.children} ${plural(s.children, 'ребёнок', 'ребёнка', 'детей')}` : ''}`;
  const kcal = [...pk.adults, ...pk.children].reduce((a, b) => a + b, 0);
  const plan = app.state.plan;
  const period = plan ? `${dayMonth(plan.days[0].date)} — ${dayMonth(plan.days[plan.days.length - 1].date)}` : `${s.period.days} ${plural(s.period.days, 'день', 'дня', 'дней')}`;
  return `<div class="summary-strip">
    <a class="sum-item card" href="#/settings" data-keep="family">${icon('users', 'accent')}<span><b>${people}</b><small>≈ ${kcal.toLocaleString('ru-RU')} ккал в день на всех</small></span></a>
    <a class="sum-item card" href="#/settings">${icon('store', 'accent')}<span><b class="store-row">${s.chains.slice(0, 4).map((c) => storeBadge(app, c, 'xs')).join('')}${s.chains.length > 4 ? `<small>+${s.chains.length - 4}</small>` : ''}</b><small>${s.chains.length ? esc(s.chains.join(', ')) : 'магазины не выбраны'}</small></span></a>
    <a class="sum-item card" href="#/plan">${icon('calendar', 'accent')}<span><b>${period}</b><small>${esc(PLAN_MODES[s.planMode]?.short || 'Баланс')} · ${s.budget ? `бюджет ${money(s.budget)}` : 'без бюджета'}</small></span></a>
  </div>`;
}

function nutritionNotes(app) {
  const rep = app.report();
  const w = rep?.nutrition?.warnings || [];
  if (!w.length) return '';
  return `<div class="note warn">${icon('warn')}<div><b>Рацион можно сделать полноценнее</b><ul class="plain">${w.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>
    <span class="tiny muted">Ориентиры на взрослого с потребностью ≈ 2000 ккал. Попробуйте режим «Сбалансированное питание», другой вариант меню или ослабьте ограничения.</span></div></div>`;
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

function todayMenu(app) {
  const plan = app.state.plan;
  let i = plan.days.findIndex((d) => d.date === app.today);
  const isToday = i >= 0;
  if (i < 0) i = app.today < plan.days[0].date ? 0 : plan.days.length - 1;
  const day = plan.days[i];
  const cards = plan.meals.filter((m) => day.meals[m]?.length).map((m) => {
    const es = day.meals[m];
    const main = app.data.byId.get(es[0].recipeId);
    const cooked = es.filter((e) => e.cook);
    const active = cooked.reduce((a, e) => a + (app.data.byId.get(e.recipeId)?.time.active || 0), 0);
    const total = Math.max(0, ...cooked.map((e) => app.data.byId.get(e.recipeId)?.time.total || 0));
    const cost = mealCost(app, es);
    const timeText = cooked.length ? `${active} мин у плиты${total > active ? ` · готово через ${total}` : ''}` : 'из заготовки — только разогреть';
    return `<article class="meal-card card">
      <a class="meal-ph" href="#/recipe/${main.id}">${photo(main, 'md')}<span class="meal-tag">${MEALS[m].name}</span></a>
      <div class="meal-b">
        ${es.map((e) => { const r = app.data.byId.get(e.recipeId); return `<a class="meal-name ${e.role === 'extra' || e.role === 'side' ? 'sub' : ''}" href="#/recipe/${r.id}">${e.role === 'side' ? '+ ' : e.role === 'extra' ? '+ ' : ''}${esc(r.name)}</a>`; }).join('')}
        <div class="meal-meta"><span>${icon('clock')}${timeText}</span>
          <span class="${cost.complete ? '' : 'muted'}">${cost.complete ? `≈ ${money(cost.sum)}` : 'цена неполная'}</span></div>
        <div class="row gap mt-s">${es.map((e) => `<button class="btn small ghost" data-action="replaceOpen" data-group="${e.groupId}">${icon('swap')} ${es.length > 1 ? `Заменить ${e.role === 'side' ? 'гарнир' : e.role === 'extra' ? 'дополнение' : 'блюдо'}` : 'Заменить'}</button>`).join('')}</div>
      </div></article>`;
  }).join('');
  return `<div class="today">
    <div class="row-between"><h3>${isToday ? 'Сегодня' : `${weekday(day.date, true)}, ${dayMonth(day.date)}`}</h3>
      <a class="link" href="#/day/${i}">Весь день →</a></div>
    <div class="meal-cards">${cards || '<p class="muted">На этот день блюд нет.</p>'}</div>
    <p class="tiny muted">Стоимость приёма пищи — доля продуктов, которые уйдут в блюда, на всех едоков.</p></div>`;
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
  return `<div class="card over-card"><b>Как уложиться, не урезая порции</b>
    <p class="muted small">Порции и приёмы пищи не сокращаются. Можно поменять блюда, магазины или бюджет.</p>
    <div class="tips">${tips.join('')}</div></div>`;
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
  tipMix(app) { app.commit((s) => { s.shopping.mode = 'cheapest'; }); app.toast('Режим: выгодный микс магазинов'); },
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
