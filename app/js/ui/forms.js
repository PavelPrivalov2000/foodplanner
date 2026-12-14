// Блоки настроек. Одни и те же блоки используются в мастере первого запуска и в «Настройках»,
// поэтому всё, что задаётся в мастере, можно поменять позже без повторного прохождения.
import { COMPLEXITY_LEVELS, EQUIPMENT, METHODS, MEALS, MEAL_ORDER, RESTRICTIONS, CITIES, CATEGORIES } from '../core/constants.js';
import { complexityFromLevel, matchesPreset } from '../core/filters.js';
import { portionsFor, activeMeals, PLAN_MODES } from '../core/planner.js';
import { ADULT_PRESETS, childKcalByAge, syncPeople, personKcal } from '../core/nutrition.js';
import { storeBadge, mealIcon, dishIcon } from './components.js';
import { esc, icon, money, plural } from './util.js';

export function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj); }
export function setPath(obj, path, val) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]] ??= {};
  o[ks.at(-1)] = val;
}

function parseVal(el) {
  const t = el.dataset.type || 'str';
  if (t === 'bool') return el.checked;
  const v = el.value.trim();
  if (t === 'int') return Math.max(Number(el.min || -1e9), Math.min(Number(el.max || 1e9), parseInt(v || '0', 10) || 0));
  if (t === 'float') return parseFloat(v.replace(',', '.')) || 0;
  if (t === 'intOrNull') return v === '' ? null : Math.max(0, parseInt(v, 10) || 0);
  if (t === 'dateOrNull') return v || null;
  return v;
}

export function onChange(app, e) {
  const el = e.target;
  if (el.dataset.bind) {
    const path = el.dataset.bind;
    const textual = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio'].includes(el.type));
    app.commit((s) => { setPath(s, path, parseVal(el)); }, { render: !textual });
    // Поле теряет фокус в момент нажатия на кнопку: перерисовка откладывается до конца касания,
    // чтобы нажатие не потерялось.
    if (textual) app.requestRender();
  } else if (el.dataset.toggleList) {
    const path = el.dataset.toggleList;
    app.commit((s) => {
      const arr = new Set(getPath(s, path) || []);
      if (el.checked) arr.add(el.value); else arr.delete(el.value);
      setPath(s, path, [...arr]);
    });
  } else if (el.dataset.change && ACTIONS_CHANGE[el.dataset.change]) {
    ACTIONS_CHANGE[el.dataset.change](app, el);
  }
}

export function onInput(app, e) {
  const el = e.target;
  if (el.dataset.input && INPUT_HANDLERS[el.dataset.input]) INPUT_HANDLERS[el.dataset.input](app, el);
}

export const INPUT_HANDLERS = {
  favSearch(app, el) { app.ui.favQuery = el.value; filterFavRows(app); },
};
export const ACTIONS_CHANGE = {
  periodKind(app, el) {
    const map = { day: 1, week: 7, two_weeks: 14, month: 30 };
    app.commit((s) => { s.settings.period.kind = el.value; if (map[el.value]) s.settings.period.days = map[el.value]; });
  },
  addDisliked(app, el) {
    if (!el.value) return;
    app.commit((s) => { if (!s.settings.dislikedIngredients.includes(el.value)) s.settings.dislikedIngredients.push(el.value); });
  },
};

export const actions = {
  step(app, ds) {
    app.commit((s) => {
      const cur = Number(getPath(s, ds.path)) || 0;
      const v = Math.max(Number(ds.min ?? 0), Math.min(Number(ds.max ?? 99), cur + Number(ds.d)));
      setPath(s, ds.path, v);
      if (ds.path === 'settings.adults' || ds.path === 'settings.children') syncPeople(s.settings);
    });
  },
  toggleChain(app, ds) {
    if (!app.index().chains().includes(ds.chain)) { app.toast(`Для «${ds.chain}» пока нет базы цен`); return; }
    app.commit((s) => {
      const set = new Set(s.settings.chains);
      if (set.has(ds.chain)) set.delete(ds.chain); else set.add(ds.chain);
      s.settings.chains = [...set];
    });
  },
  setAdultKcal(app, ds) {
    if (ds.i === 'all') { app.commit((s) => { s.settings.adultSame = Number(ds.kcal); }); return; }
    app.commit((s) => { s.settings.adultKcal[Number(ds.i)] = Number(ds.kcal); syncPeople(s.settings); });
  },
  adultSame(app, ds, el) {
    app.commit((s) => { s.settings.adultSame = el.checked ? (s.settings.adultKcal[0] || 2000) : null; });
  },
  budgetKind(app, ds) {
    app.ui.budgetKind = ds.kind;
    if (ds.kind === 'none') app.commit((s) => { s.settings.budget = 0; });
    else app.render();
  },
  budgetEstimate(app, ds, el) {
    if (el) { el.disabled = true; el.textContent = 'Считаем…'; }
    // Даём кнопке перерисоваться, затем считаем (на телефоне это доли секунды).
    setTimeout(() => {
      try {
        const est = app.estimateBudget();
        if (est.mode !== 'economy') est.economy = app.estimateBudget('economy');
        est.key = budgetKey(app);
        app.ui.budgetEst = est;
      } catch (e) { console.error(e); app.toast('Не удалось рассчитать'); }
      app.render();
    }, 30);
  },
  budgetApply(app, ds) {
    app.ui.budgetKind = 'own';
    app.commit((s) => { s.settings.budget = Number(ds.sum) || 0; });
    app.toast(`Бюджет: ${money(Number(ds.sum))}`);
  },
  setPlanMode(app, ds) {
    if (!PLAN_MODES[ds.mode]) return;
    app.commit((s) => { s.settings.planMode = ds.mode; });
  },
  setLevel(app, ds) {
    app.commit((s) => { s.settings.complexity = complexityFromLevel(Number(ds.level)); });
  },
  removeDisliked(app, ds) {
    app.commit((s) => { s.settings.dislikedIngredients = s.settings.dislikedIngredients.filter((x) => x !== ds.id); });
  },
  toggleFav(app, ds, el) {
    let on = false;
    // Сохраняем без перерисовки и меняем только нажатую строку и счётчик: прокрутка и порядок списка не трогаются.
    app.commit((s) => {
      const f = new Set(s.prefs.favorites);
      if (f.has(ds.id)) f.delete(ds.id); else { f.add(ds.id); on = true; }
      s.prefs.favorites = [...f];
    }, { render: false });
    const rows = document.querySelectorAll(`[data-action="toggleFav"][data-id="${ds.id}"]`);
    if (!rows.length) { app.render(); return; }
    rows.forEach((b) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const n = app.ctx().allowed.filter((r) => app.state.prefs.favorites.includes(r.id)).length;
    document.querySelectorAll('.fav-count').forEach((c) => { c.textContent = n; });
  },
  favCat(app, ds) {
    app.ui.favCat = ds.cat;
    document.querySelectorAll('.fav-cats .chip').forEach((c) => c.classList.toggle('on', c.dataset.cat === ds.cat));
    filterFavRows(app);
  },
};

// ── Компоненты ─────────────────────────────────────────────────────────────
/** Ключ настроек, от которых зависит оценка бюджета: при их изменении оценку надо пересчитать. */
function budgetKey(app) {
  const s = app.state.settings;
  return JSON.stringify([s.adults, s.children, s.adultKcal, s.childAges, s.childKcal, s.period.days, s.meals, s.restrictions, s.dislikedIngredients, s.complexity, s.equipment, s.chains, s.planMode, app.state.prefs.favorites.length, app.state.manualPrices.length]);
}

function budgetEstimateCard(est) {
  const sug = Math.ceil(est.cost * 1.05 / 100) * 100;
  return `<div class="card-in est">
    <div class="row-between"><span>Покупки на ${est.days} ${plural(est.days, 'день', 'дня', 'дней')}</span><b>${est.unknown ? 'от ' : '≈ '}${money(est.cost)}</b></div>
    ${est.economy && est.economy.cost < est.cost - 50 ? `<div class="row-between small muted"><span>В режиме «Экономия»</span><span>${est.economy.unknown ? 'от ' : '≈ '}${money(est.economy.cost)}</span></div>` : ''}
    ${est.unknown ? `<p class="small warn-text">Расчёт неполный: нет цены на ${est.unknown} ${plural(est.unknown, 'продукт', 'продукта', 'продуктов')}, реальная сумма будет больше.</p>` : ''}
    <div class="row gap wrap mt-s"><button class="btn primary small" data-action="budgetApply" data-sum="${sug}">Установить ${money(sug)}</button>
      <button class="btn ghost small" data-action="budgetKind" data-kind="none">Без лимита</button></div>
    <p class="hint">Рекомендация — стоимость пробного меню с запасом 5 %, округлённая до 100 ₽.</p></div>`;
}

function favRow(r, on, hidden) {
  return `<button class="fav-row ${on ? 'on' : ''}" role="listitem" data-k="fav-${r.id}" data-action="toggleFav" data-id="${r.id}" data-name="${esc(r.name.toLowerCase())}" data-cat="${r.category}" aria-pressed="${on}" ${hidden ? 'hidden' : ''}>
    <span class="fav-ic" style="--h:${(CATEGORIES[r.category] || { hue: 30 }).hue}">${dishIcon(r)}</span><span class="n">${esc(r.name)}</span><span class="fav-mark" aria-hidden="true">${icon('check')}</span></button>`;
}

/** Показ и скрытие строк выбора любимых блюд без перерисовки экрана (поиск, категория). */
function filterFavRows(app) {
  const box = document.querySelector('.fav-list');
  if (!box) return;
  const cat = app.ui.favCat || '', q = (app.ui.favQuery || '').trim().toLowerCase();
  const fav = new Set(app.state.prefs.favorites);
  let any = false;
  for (const b of box.children) {
    const h = (cat === 'fav' ? !fav.has(b.dataset.id) : (cat && b.dataset.cat !== cat)) || (q && !b.dataset.name.includes(q));
    b.hidden = !!h; if (!h) any = true;
  }
  const e = document.querySelector('.fav-empty'); if (e) e.hidden = any;
}

export function stepper(path, value, { min = 0, max = 20, label = '' } = {}) {
  return `<div class="stepper" role="group" aria-label="${esc(label)}">
    <button class="step-btn" data-action="step" data-path="${path}" data-d="-1" data-min="${min}" data-max="${max}" aria-label="Меньше" ${value <= min ? 'disabled' : ''}>−</button>
    <span class="step-val">${value}</span>
    <button class="step-btn" data-action="step" data-path="${path}" data-d="1" data-min="${min}" data-max="${max}" aria-label="Больше" ${value >= max ? 'disabled' : ''}>+</button></div>`;
}

export function toggle(path, checked, label, hint = '') {
  return `<label class="switch-row"><span><span class="lbl">${esc(label)}</span>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</span>
    <input type="checkbox" class="switch" data-bind="${path}" data-type="bool" ${checked ? 'checked' : ''}></label>`;
}

export function chipCheck(listPath, value, checked, label) {
  return `<label class="chip-check"><input type="checkbox" data-toggle-list="${listPath}" value="${esc(value)}" ${checked ? 'checked' : ''}><span>${esc(label)}</span></label>`;
}

function portionWord(x) {
  const v = Math.round(x * 100) / 100;
  return `${v.toLocaleString('ru-RU')} ${v === 1 ? 'порция' : 'порции'}`;
}

function field(label, control, hint = '') {
  return `<label class="field"><span class="lbl">${esc(label)}</span>${control}${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
}

// ── Блоки ──────────────────────────────────────────────────────────────────
export const SECTIONS = {
  place: {
    title: 'Город и магазины', icon: 'pin',
    lead: 'Где вы покупаете продукты (Санкт-Петербург).',
    render(app) {
      const s = app.state.settings;
      const dbChains = app.index().chains();
      const known = app.data.stores.map((x) => x.name);
      const all = [...known, ...dbChains.filter((c) => !known.includes(c))];
      const cards = all.map((name) => {
        const active = dbChains.includes(name);
        const on = active && s.chains.includes(name);
        const n = active ? app.index().offerCount?.(name) : 0;
        return `<button class="store-card ${on ? 'on' : ''} ${active ? '' : 'off'}" data-action="toggleChain" data-chain="${esc(name)}" aria-pressed="${on}" ${active ? '' : 'aria-disabled="true"'}>
          ${storeBadge(app, name, 'lg')}
          <span class="sc-name">${esc(name)}</span>
          <span class="sc-sub">${active ? (n ? `цены на ${n} ${plural(n, "продукт", "продукта", "продуктов")}` : 'есть база цен') : 'нет базы цен'}</span>
          <span class="sc-check" aria-hidden="true">${on ? icon('check') : ''}</span></button>`;
      }).join('');
      return `${field('Город', `<select data-bind="settings.city">${CITIES.map((c) => `<option ${c === s.city ? 'selected' : ''}>${c}</option>`).join('')}</select>`)}
        <div class="lbl mt">Магазины</div>
        <div class="store-grid">${cards}</div>
        ${s.chains.length ? '' : '<p class="hint warn">Не выбран ни один магазин — будут учитываться все сети из базы цен.</p>'}
        <p class="hint">Цены есть для сетей: ${dbChains.map(esc).join(', ') || 'нет данных'}. Сети с пометкой «нет базы цен» станут доступны после импорта базы, где они есть. Значки — стилизованные буквы в цветах сети, не официальные логотипы.</p>`;
    },
  },
  family: {
    title: 'Семья и порции', icon: 'users',
    lead: 'Порции считаются по калорийности для каждого человека.',
    render(app) {
      const s = app.state.settings;
      const pk = personKcal(s);
      const kcalRow = (k, i, title) => {
        const preset = ADULT_PRESETS.some((p) => p.kcal === k);
        const path = i === 'all' ? 'settings.adultSame' : `settings.adultKcal.${i}`;
        return `<div class="person card-in"><div class="row-between"><b>${title}</b><span class="muted small">${k} ккал · ${portionWord(k / 2000)}</span></div>
          <div class="seg kcal-seg">${ADULT_PRESETS.map((p) => `<button class="seg-btn ${p.kcal === k ? 'on' : ''}" data-action="setAdultKcal" data-i="${i}" data-kcal="${p.kcal}" title="${esc(p.hint)}" aria-pressed="${p.kcal === k}">${p.kcal}</button>`).join('')}
            <label class="seg-btn custom ${preset ? '' : 'on'}"><input type="number" inputmode="numeric" min="1200" max="4500" step="50" data-bind="${path}" data-type="int" value="${preset ? '' : k}" placeholder="своё" aria-label="Своя норма, ккал"></label></div></div>`;
      };
      const same = s.adultSame > 0;
      const adults = s.adults > 1 ? `<label class="switch-row"><span class="lbl">Одинаково для всех взрослых</span>
          <input type="checkbox" class="switch" data-action="adultSame" ${same ? 'checked' : ''}></label>
        ${same ? kcalRow(pk.adults[0], 'all', 'Каждый взрослый') + '<p class="hint">Свои значения каждого взрослого сохранены — вернутся, если выключить.</p>'
          : s.adultKcal.slice(0, s.adults).map((k, i) => kcalRow(k, i, `Взрослый ${i + 1}`)).join('')}`
        : s.adultKcal.slice(0, s.adults).map((k, i) => kcalRow(k, i, `Взрослый ${i + 1}`)).join('');
      const kids = s.childAges.slice(0, s.children).map((age, i) => `<div class="person card-in"><div class="row-between"><b>Ребёнок ${i + 1}</b><span class="muted small">${pk.children[i]} ккал · ${portionWord(pk.children[i] / 2000)}</span></div>
          <div class="row gap wrap small"><label class="mini-field">Возраст, лет <input type="number" inputmode="numeric" min="1" max="17" data-bind="settings.childAges.${i}" data-type="int" value="${age}"></label>
          <label class="mini-field">Своя норма, ккал <input type="number" inputmode="numeric" min="700" max="4000" step="50" data-bind="settings.childKcal.${i}" data-type="intOrNull" value="${s.childKcal[i] ?? ''}" placeholder="${childKcalByAge(age)}"></label></div></div>`).join('');
      return `<div class="row-between"><span class="lbl">Взрослые</span>${stepper('settings.adults', s.adults, { min: 0, max: 12, label: 'Взрослые' })}</div>
        <div class="row-between"><span class="lbl">Дети</span>${stepper('settings.children', s.children, { min: 0, max: 12, label: 'Дети' })}</div>
        ${adults}${kids}
        <details class="more-info"><summary>Что означают цифры ${icon('chevron', 'chev')}</summary>
          <p class="hint">1800 — невысокая активность, 2000 — средний ориентир, 2200 — умеренная, 2600 — высокая или физический труд. Детская норма — по возрасту (средние значения МР 2.3.1.0253-21), её можно заменить своей. Это ориентиры для подбора порций, а не медицинская рекомендация.</p></details>
        ${s.adults + s.children === 0 ? '<p class="hint warn">Укажите хотя бы одного человека.</p>' : ''}`;
    },
  },
  period: {
    title: 'Период', icon: 'calendar',
    lead: 'На сколько дней составить меню.',
    render(app) {
      const s = app.state.settings;
      const kinds = [['day', 'День'], ['week', 'Неделя'], ['two_weeks', '2 недели'], ['month', 'Месяц'], ['custom', 'Свой']];
      return `<div class="seg">${kinds.map(([k, n]) => `<label class="seg-item"><input type="radio" name="pk" value="${k}" data-change="periodKind" ${s.period.kind === k ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
        ${s.period.kind === 'custom' ? field('Количество дней', `<input type="number" inputmode="numeric" min="1" max="62" data-bind="settings.period.days" data-type="int" value="${s.period.days}">`) : `<p class="hint">${s.period.days} ${plural(s.period.days, 'день', 'дня', 'дней')}</p>`}
        ${field('Начало', `<input type="date" data-bind="settings.startDate" data-type="dateOrNull" value="${s.startDate || ''}">`, 'Пусто — с сегодняшнего дня')}`;
    },
  },
  budget: {
    title: 'Бюджет', icon: 'wallet',
    lead: 'Сколько потратить на продукты за весь период.',
    render(app) {
      const s = app.state.settings;
      const days = s.period.days;
      const people = s.adults + s.children;
      const kind = app.ui.budgetKind || (s.budget > 0 ? 'own' : 'none');
      const est = app.ui.budgetEst;
      const estFresh = est && est.key === budgetKey(app);
      return `<div class="seg mode-seg budget-seg">
          ${[['own', 'Своя сумма'], ['none', 'Без лимита'], ['calc', 'Не знаю']].map(([k, n]) => `<button class="seg-b ${kind === k ? 'on' : ''}" data-action="budgetKind" data-kind="${k}" aria-pressed="${kind === k}">${n}</button>`).join('')}
        </div>
        ${kind === 'own' ? `${field('Бюджет на период, ₽', `<input type="number" inputmode="numeric" min="0" step="50" data-bind="settings.budget" data-type="int" value="${s.budget || ''}" placeholder="Например, 7750">`)}
          ${s.budget > 0 ? `<p class="hint">≈ ${money(s.budget / days)} в день${people ? ` · ${money(s.budget / days / people)} на человека` : ''}</p>` : ''}` : ''}
        ${kind === 'none' ? '<p class="hint">Меню без ограничения суммы — покажем полную стоимость покупок.</p>' : ''}
        ${kind === 'calc' ? `<p class="hint">Составим пробное меню по вашим настройкам и посчитаем покупки по известным ценам.</p>
          ${estFresh ? budgetEstimateCard(est) : `<button class="btn light" data-action="budgetEstimate">${icon('wallet')} Рассчитать рекомендуемый бюджет</button>`}` : ''}
        <p class="hint">Порции ради бюджета не урезаются.</p>
        <div class="lbl mt">Как подбирать меню</div>
        <div class="levels modes">${Object.entries(PLAN_MODES).map(([k, m]) => `<button class="level ${s.planMode === k ? 'active' : ''}" data-action="setPlanMode" data-mode="${k}" aria-pressed="${s.planMode === k}"><b>${m.short}</b><span>${m.hint}</span></button>`).join('')}</div>`;
    },
  },
  meals: {
    title: 'Приёмы пищи', icon: 'taste',
    lead: 'Какие приёмы пищи планировать и сколько человек на каждом.',
    render(app) {
      const s = app.state.settings;
      return MEAL_ORDER.map((m) => {
        const cfg = s.meals[m];
        return `<div class="meal-cfg ${cfg.on ? '' : 'off'}">
          <label class="switch-row"><span class="lbl">${mealIcon(m)} ${MEALS[m].name}</span>
            <input type="checkbox" class="switch" data-bind="settings.meals.${m}.on" data-type="bool" ${cfg.on ? 'checked' : ''}></label>
          ${cfg.on ? `<div class="row gap wrap small">
            <label class="mini-field">Взрослых <input type="number" inputmode="numeric" min="0" max="12" data-bind="settings.meals.${m}.adults" data-type="intOrNull" value="${cfg.adults ?? ''}" placeholder="${s.adults}"></label>
            <label class="mini-field">Детей <input type="number" inputmode="numeric" min="0" max="12" data-bind="settings.meals.${m}.children" data-type="intOrNull" value="${cfg.children ?? ''}" placeholder="${s.children}"></label>
            <span class="hint">= ${portionsFor(s, m).toLocaleString('ru-RU')} ${plural(Math.ceil(portionsFor(s, m)), 'порция', 'порции', 'порций')}</span></div>` : ''}
        </div>`;
      }).join('') + (activeMeals(s).length ? '' : '<p class="hint warn">Включите хотя бы один приём пищи.</p>');
    },
  },
  restrictions: {
    title: 'Ограничения и нелюбимые продукты', icon: 'ban',
    lead: 'Блюда с этими продуктами не попадут в меню.',
    render(app) {
      const s = app.state.settings;
      const ings = [...app.data.ingMap.values()].filter((i) => !i.notCounted && !i.staple).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      return `<div class="lbl">Ограничения и аллергии</div>
        <div class="chips">${Object.entries(RESTRICTIONS).map(([k, r]) => chipCheck('settings.restrictions', k, s.restrictions.includes(k), r.name)).join('')}</div>
        <div class="lbl mt">Не люблю / не ем</div>
        <div class="chips">${s.dislikedIngredients.map((id) => `<button class="chip removable" data-action="removeDisliked" data-id="${id}">${esc(app.data.ingMap.get(id)?.name || id)} ${icon('close')}</button>`).join('') || '<span class="hint">Пока ничего</span>'}</div>
        <select data-change="addDisliked" class="mt-s"><option value="">+ Добавить продукт…</option>${ings.filter((i) => !s.dislikedIngredients.includes(i.id)).map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select>
        ${field('Заметка об аллергиях', `<textarea rows="2" data-bind="settings.allergiesNote" placeholder="Например: аллергия на киви">${esc(s.allergiesNote)}</textarea>`, 'Заметка для себя. Учитываются только отмеченные выше ограничения и продукты.')}`;
    },
  },
  complexity: {
    title: 'Сложность готовки', icon: 'chef',
    lead: 'Фильтр работает по конкретным параметрам рецептов: время, число ингредиентов, духовка, тесто и т. д.',
    render(app) {
      const cx = app.state.settings.complexity;
      const custom = !matchesPreset(cx);
      const allowed = app.ctx().allowed.length;
      const t = (k, label) => toggle(`settings.complexity.${k}`, cx[k], label);
      const num = (k, label, max) => `<label class="mini-field">${label}<input type="number" inputmode="numeric" min="1" max="${max}" data-bind="settings.complexity.${k}" data-type="int" value="${cx[k]}"></label>`;
      return `<div class="levels">${Object.entries(COMPLEXITY_LEVELS).map(([lv, p]) => `
        <button class="level ${Number(lv) === cx.level ? 'active' : ''}" data-action="setLevel" data-level="${lv}">
          <b>${p.name}</b><span>${p.hint}</span></button>`).join('')}</div>
        ${custom ? `<p class="hint">Свои параметры на основе уровня «${COMPLEXITY_LEVELS[cx.level].name}».</p>` : ''}
        <p class="pill-info">Подходит блюд: <b>${allowed}</b> из ${app.data.recipes.length}</p>
        <details class="fine" data-keep="cx-fine" ${app.ui.open?.has('cx-fine') ? 'open' : ''}><summary>Тонкая настройка</summary>
          <div class="grid2">
            ${num('maxActive', 'Активная готовка, мин', 999)}
            ${num('maxTotal', 'Общее время, мин', 9999)}
            ${num('maxIngredients', 'Макс. ингредиентов', 99)}
            ${num('maxDishes', 'Макс. посуды', 99)}
          </div>
          <label class="field"><span class="lbl">Максимальная сложность рецепта</span>
            <select data-bind="settings.complexity.maxDifficulty" data-type="int">${[1, 2, 3, 4].map((v) => `<option value="${v}" ${cx.maxDifficulty === v ? 'selected' : ''}>${['', 'Очень просто', 'Просто', 'Средне', 'Сложно'][v]}</option>`).join('')}</select></label>
          ${t('allowOven', 'Можно с духовкой')}${t('allowBaking', 'Можно выпечку')}${t('allowDough', 'Можно замешивать тесто')}
          ${t('allowComplexSauce', 'Можно сложные соусы')}${t('allowRare', 'Можно редкие ингредиенты')}${t('allowLongPrep', 'Можно с долгой подготовкой (маринад, замачивание)')}
          <div class="lbl mt">Разрешённые способы приготовления</div>
          <div class="chips">${Object.entries(METHODS).map(([k, n]) => chipCheck('settings.methods', k, app.state.settings.methods.includes(k), n)).join('')}</div>
        </details>`;
    },
  },
  equipment: {
    title: 'Кухонная техника', icon: 'plug',
    lead: 'Блюда, для которых нужна отсутствующая техника, не попадут в меню.',
    render(app) {
      const s = app.state.settings;
      return `<div class="chips">${Object.entries(EQUIPMENT).map(([k, n]) => chipCheck('settings.equipment', k, s.equipment.includes(k), n)).join('')}</div>
        ${s.equipment.includes('stove') ? '' : '<p class="hint warn">Без плиты подойдёт очень мало блюд.</p>'}`;
    },
  },
  favorites: {
    title: 'Любимые блюда', icon: 'star',
    lead: 'Эти блюда будут в меню чаще.',
    render(app) {
      const fav = new Set(app.state.prefs.favorites);
      const all = app.ctx().allowed;
      // Порядок постоянный (категория → название) и не зависит от выбора — список не «прыгает».
      const order = Object.keys(CATEGORIES);
      const list = all.slice().sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.name.localeCompare(b.name, 'ru'));
      const cat = app.ui.favCat || '';
      const q = (app.ui.favQuery || '').trim().toLowerCase();
      const cats = order.filter((k) => list.some((r) => r.category === k));
      const nSel = all.filter((r) => fav.has(r.id)).length;
      const hidden = (r) => (cat === 'fav' ? !fav.has(r.id) : (cat && r.category !== cat)) || (q && !r.name.toLowerCase().includes(q));
      return `<div class="fav-tools">
        <div class="fav-search"><input type="search" placeholder="Найти блюдо" value="${esc(app.ui.favQuery || '')}" data-input="favSearch" aria-label="Поиск блюда" autocomplete="off"></div>
        <div class="chips scroll-x fav-cats" role="tablist">
          <button class="chip ${!cat ? 'on' : ''}" data-action="favCat" data-cat="">Все</button>
          <button class="chip ${cat === 'fav' ? 'on' : ''}" data-action="favCat" data-cat="fav">Выбранные <b class="fav-count">${nSel}</b></button>
          ${cats.map((k) => `<button class="chip ${cat === k ? 'on' : ''}" data-action="favCat" data-cat="${k}">${CATEGORIES[k].name}</button>`).join('')}
        </div></div>
      <div class="fav-list" role="list">${list.map((r) => favRow(r, fav.has(r.id), hidden(r))).join('')}</div>
      <p class="hint fav-empty" ${list.some((r) => !hidden(r)) ? 'hidden' : ''}>Ничего не найдено</p>`;
    },
  },
  batch: {
    title: 'Готовка впрок', icon: 'jar',
    lead: 'Блюда, которые хорошо хранятся, можно готовить сразу на несколько дней.',
    render(app) {
      const b = app.state.settings.batch;
      return `${toggle('settings.batch.on', b.on, 'Готовить на несколько дней', 'Учитывается срок хранения каждого блюда')}
        ${b.on ? field('Максимум дней', `<select data-bind="settings.batch.maxDays" data-type="int">${[2, 3].map((v) => `<option value="${v}" ${b.maxDays === v ? 'selected' : ''}>${v} ${plural(v, 'день', 'дня', 'дней')}</option>`).join('')}</select>`) : ''}`;
    },
  },
};

/** Краткое значение раздела — видно в заголовке, не раскрывая его. */
export function sectionValue(app, key) {
  const s = app.state.settings;
  const n = (v, a, b, c) => `${v} ${plural(v, a, b, c)}`;
  switch (key) {
    case 'place': return s.chains.length ? n(s.chains.length, 'магазин', 'магазина', 'магазинов') : 'не выбраны';
    case 'family': return `${n(s.adults, 'взрослый', 'взрослых', 'взрослых')}${s.children ? ` + ${s.children} дет.` : ''}`;
    case 'period': return n(s.period.days, 'день', 'дня', 'дней');
    case 'budget': return s.budget ? money(s.budget) : 'без лимита';
    case 'meals': return activeMeals(s).map((m) => MEALS[m].short.toLowerCase()).join(', ');
    case 'restrictions': { const k = s.restrictions.length + s.dislikedIngredients.length; return k ? `${k}` : 'нет'; }
    case 'complexity': return COMPLEXITY_LEVELS[s.complexity.level]?.name || '';
    case 'equipment': return `${s.equipment.length}`;
    case 'batch': return s.batch.on ? `до ${s.batch.maxDays} дн.` : 'нет';
    default: return '';
  }
}

export function sectionCard(app, key, { open = false, asDetails = true } = {}) {
  const sec = SECTIONS[key];
  if (!asDetails) return `<div class="card section">${sec.render(app)}</div>`;
  const isOpen = app.ui.open?.has(key) ?? open;
  return `<details class="card section" ${isOpen ? 'open' : ''} data-keep="${key}">
    <summary><span class="sec-ic">${icon(sec.icon)}</span><span class="sec-t">${sec.title}</span><span class="sec-v">${esc(sectionValue(app, key))}</span>${icon('chevron', 'chev')}</summary>
    <div class="sec-body"><p class="hint">${sec.lead}</p>${sec.render(app)}</div></details>`;
}
