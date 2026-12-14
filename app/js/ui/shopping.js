// Список покупок (упаковки, остатки, магазины, отметки), сравнение корзины по магазинам, ручные цены.
import { CHAINS } from '../core/constants.js';
import { compareStores } from '../core/shopping.js';
import { quoteOffer } from '../core/pricing.js';
import { priceInfo, empty, backHeader, priceUpdateNotes } from './components.js';
import { esc, icon, money, qty, unitName, plural, uid, fullDate } from './util.js';

function packText(l) {
  const q = l.quote;
  if (!q) return '';
  if (q.offer.isWeighted) return `${qty(q.buyAmount, 'g')} × ${money(q.packPrice, true)}/кг`;
  return `${q.packs} ${plural(q.packs, 'упаковка', 'упаковки', 'упаковок')} × ${qty(q.offer.packValue, q.offer.packUnit)} по ${money(q.packPrice, true)}`;
}

function leftoverText(l) {
  const q = l.quote;
  if (!q || l.leftover <= 0.5) return '';
  return `останется ${qty(l.leftover, q.offer.packUnit)}`;
}

function lineRow(app, l) {
  const checked = !!app.state.shopping.checked[l.ingId];
  const q = l.quote;
  const stale = l.freshness && l.freshness.level !== 'fresh';
  return `<div class="sl-row ${checked ? 'done' : ''}">
    <button class="check ${checked ? 'on' : ''}" data-action="toggleCheck" data-id="${l.ingId}" aria-pressed="${checked}" aria-label="Куплено: ${esc(l.name)}">${icon('check')}</button>
    <div class="sl-main">
      <div class="sl-top"><span class="sl-name">${esc(l.name)}</span><b class="sl-cost">${money(l.cost, true)}</b></div>
      <div class="sl-pack">${packText(l)}</div>
      <div class="sl-meta">
        <span>нужно ${qty(l.need, l.unit)}</span>
        ${l.fromPantry > 0 ? `<span>дома ${qty(l.fromPantry, l.unit)}</span>` : ''}
        ${leftoverText(l) ? `<span>${leftoverText(l)}</span>` : ''}
        <span class="badge chain">${esc(l.chain)}</span>
        ${q.offer.source === 'manual' ? '<span class="badge soft">ваша цена</span>' : ''}
        ${stale ? `<span class="badge warnb">${icon('warn')}${esc(l.freshness.label)}</span>` : ''}
      </div>
      <div class="sl-prod tiny muted">${esc(q.offer.name)}${q.offer.url ? ` · <a href="${esc(q.offer.url)}" target="_blank" rel="noopener">источник ${icon('link')}</a>` : ''}</div>
    </div></div>`;
}

export function renderList(app) {
  const st = app.state;
  if (!st.plan) return `<div class="page"><header class="page-head"><h1>Покупки</h1></header>${empty('Список пуст', 'Сначала составьте меню — список покупок посчитается автоматически.', '<button class="btn primary" data-action="generate">Составить меню</button>')}</div>`;
  const ctx = app.ctx();
  const list = app.shoppingList();
  const chains = ctx.costCtx.chains;
  const mode = st.shopping.mode;
  const checkedN = list.buy.filter((l) => st.shopping.checked[l.ingId]).length;
  const byStore = app.ui.shoppingGroup === 'store';
  const groups = new Map();
  for (const l of list.buy) {
    const k = byStore ? l.chain : (l.group || 'Прочее');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(l);
  }
  const sortedGroups = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ru'));
  return `<div class="page shopping">
    <header class="page-head"><div><div class="kicker">${st.plan.daysCount} ${plural(st.plan.daysCount, 'день', 'дня', 'дней')} · куплено ${checkedN} из ${list.buy.length}</div><h1>Покупки</h1></div>
      <button class="icon-btn" data-action="copyList" aria-label="Скопировать список" title="Скопировать список">${icon('copy')}</button></header>
    ${priceUpdateNotes(app)}

    <div class="seg mode-seg">
      <label class="seg-item"><input type="radio" name="mode" ${mode === 'cheapest' ? 'checked' : ''} data-action="setShopMode" data-mode="cheapest"><span>Выгодный микс</span></label>
      <label class="seg-item"><input type="radio" name="mode" ${mode === 'single' ? 'checked' : ''} data-action="setShopMode" data-mode="single"><span>Один магазин</span></label>
    </div>
    ${mode === 'single' ? `<select data-change="shopChain" class="mt-s">${chains.map((c) => `<option ${c === ctx.costCtx.chain ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : `<p class="hint">Каждый продукт — в магазине, где он обходится дешевле всего: ${chains.map(esc).join(', ')}.</p>`}

    <div class="card total-card">
      <div class="row-between"><span>${list.unknown.length ? 'Известная сумма' : 'Итого'}</span><b class="total">${money(list.knownTotal)}${list.unknown.length ? ' + ?' : ''}</b></div>
      ${list.unknown.length ? `<p class="warn-text small">Ещё ${list.unknown.length} ${plural(list.unknown.length, 'продукт', 'продукта', 'продуктов')} без подтверждённой цены — полная сумма неизвестна.</p>` : ''}
      ${st.settings.budget ? `<p class="small muted">Бюджет: ${money(st.settings.budget)}${!list.unknown.length ? (list.knownTotal <= st.settings.budget ? ' — укладываемся' : ` — не хватает ${money(list.knownTotal - st.settings.budget)}`) : ''}</p>` : ''}
      <p class="hint">Количество округлено до целых упаковок; развесные товары — с шагом 100 г.</p>
    </div>
    ${priceInfo(app, { compact: true })}
    ${list.stale.length ? `<div class="note warn">${icon('warn')}<span>У ${list.stale.length} ${plural(list.stale.length, 'позиции', 'позиций', 'позиций')} цена старше 7 дней — суммы могут отличаться от магазина.</span></div>` : ''}

    ${list.unknown.length ? `<section class="card unknown-card"><div class="row-between"><h3>${icon('warn')} Нет цены</h3><a class="btn small light" href="#/missing">Заполнить все</a></div>
      ${list.unknown.map((l) => `<div class="unk-row"><div><b>${esc(l.name)}</b><div class="tiny muted">нужно ${qty(l.toBuy, l.unit)} · ${esc(l.reason)}</div></div>
        <div class="row gap"><button class="btn small light" data-action="manualPriceOpen" data-ing="${l.ingId}">Указать цену</button>
        <button class="btn small ghost" data-action="markHome" data-ing="${l.ingId}">Есть дома</button></div></div>`).join('')}</section>` : ''}

    <div class="row-between mt"><h3>К покупке</h3>
      <div class="seg tiny-seg">
        <label class="seg-item"><input type="radio" name="grp" ${!byStore ? 'checked' : ''} data-action="shopGroup" data-g="group"><span>По отделам</span></label>
        <label class="seg-item"><input type="radio" name="grp" ${byStore ? 'checked' : ''} data-action="shopGroup" data-g="store"><span>По магазинам</span></label></div></div>
    ${sortedGroups.map(([g, ls]) => `<section class="sl-group"><div class="sl-gh">${esc(g)}${byStore ? ` · ${money(ls.reduce((s, l) => s + l.cost, 0))}` : ''}</div>
      <div class="card sl-card">${ls.map((l) => lineRow(app, l)).join('')}</div></section>`).join('')}

    ${list.home.length ? `<section class="sl-group"><div class="sl-gh">Есть дома — покупать не нужно</div><div class="card sl-card">
      ${list.home.map((l) => `<div class="sl-row home"><span class="check on static">${icon('check')}</span><div class="sl-main"><div class="sl-top"><span class="sl-name">${esc(l.name)}</span><span class="muted small">${l.staple ? 'по вкусу' : qty(l.need, l.unit)}</span></div></div></div>`).join('')}</div></section>` : ''}

    <div class="row gap wrap center mt">
      <a class="btn light" href="#/compare">${icon('scale')} Сравнить магазины</a>
      ${checkedN ? '<button class="btn ghost" data-action="resetChecks">Сбросить отметки</button>' : ''}
    </div>
  </div>`;
}

export function renderCompare(app) {
  const st = app.state;
  if (!st.plan) return `<div class="page">${backHeader('Сравнение магазинов', '#/shopping')}${empty('Нет меню', 'Сравнение появится после составления меню.', '<button class="btn primary" data-action="generate">Составить меню</button>')}</div>`;
  const ctx = app.ctx();
  const chains = app.state.settings.chains.length ? app.state.settings.chains : app.index().chains();
  const cmp = compareStores(app.needs(), ctx.costCtx, chains);
  const complete = cmp.rows.filter((r) => r.complete);
  const best = complete.length ? complete.reduce((a, b) => (a.total <= b.total ? a : b)) : null;
  const mode = st.shopping.mode;
  // таблица по позициям
  const ids = [...app.needs().keys()];
  const perItem = ids.map((id) => {
    const row = { id, name: app.data.ingMap.get(id)?.name };
    for (const r of cmp.rows) { const l = r.summary.lines.find((x) => x.ingId === id); row[r.chain] = l; }
    return row;
  }).filter((r) => cmp.rows.some((c) => r[c.chain] && r[c.chain].status !== 'home'));
  return `<div class="page">
    ${backHeader('Где дешевле', '#/shopping')}
    <p class="muted">Полная корзина по текущему меню в каждом магазине и в режиме «выгодный микс». Суммы — только по подтверждённым ценам.</p>
    ${priceInfo(app, { compact: true })}
    <div class="cmp-list">
      ${cmp.rows.sort((a, b) => a.total - b.total).map((r) => `
        <div class="card cmp ${best && r.chain === best.chain ? 'best' : ''} ${mode === 'single' && ctx.costCtx.chain === r.chain ? 'current' : ''}">
          <div class="row-between"><b class="cmp-name">${esc(r.chain)}</b><b class="cmp-sum">${money(r.total)}${r.complete ? '' : ' + ?'}</b></div>
          <div class="small ${r.complete ? 'ok-text' : 'warn-text'}">${r.complete ? '✓ Есть цены на всё' : `Нет цен на ${r.unknown} ${plural(r.unknown, 'позицию', 'позиции', 'позиций')} — сумма неполная`}</div>
          ${best && r.chain === best.chain ? '<span class="badge">дешевле всех среди полных корзин</span>' : ''}
          <button class="btn small ${mode === 'single' && ctx.costCtx.chain === r.chain ? 'primary' : 'light'} mt-s" data-action="buyAt" data-chain="${esc(r.chain)}">${mode === 'single' && ctx.costCtx.chain === r.chain ? 'Выбрано' : 'Покупать здесь'}</button>
        </div>`).join('')}
      <div class="card cmp mix ${mode === 'cheapest' ? 'current' : ''}">
        <div class="row-between"><b class="cmp-name">Выгодный микс</b><b class="cmp-sum">${money(cmp.mix.total)}${cmp.mix.complete ? '' : ' + ?'}</b></div>
        <div class="small muted">${Object.entries(cmp.mix.byChain).map(([c, v]) => `${esc(c)}: ${money(v)}`).join(' · ')}</div>
        ${cmp.mix.complete ? '' : `<div class="small warn-text">Без цены: ${cmp.mix.unknown}</div>`}
        <button class="btn small ${mode === 'cheapest' ? 'primary' : 'light'} mt-s" data-action="setShopMode" data-mode="cheapest">${mode === 'cheapest' ? 'Выбрано' : 'Покупать так'}</button>
      </div>
    </div>
    ${complete.length < cmp.rows.length ? '<p class="hint">Сравнивать суммы корректно только у полных корзин: где не хватает цен, итог занижен.</p>' : ''}
    <details class="card mt" data-keep="cmp-items" ${app.ui.open?.has('cmp-items') ? 'open' : ''}><summary>По позициям ${icon('chevron', 'chev')}</summary>
      <div class="table-wrap"><table class="cmp-table"><thead><tr><th>Продукт</th>${cmp.rows.map((r) => `<th>${esc(r.chain)}</th>`).join('')}</tr></thead>
      <tbody>${perItem.map((row) => {
        const vals = cmp.rows.map((c) => row[c.chain]?.status === 'ok' ? row[c.chain].cost : null).filter((v) => v !== null);
        const min = vals.length ? Math.min(...vals) : null;
        return `<tr><td>${esc(row.name)}</td>${cmp.rows.map((c) => {
          const l = row[c.chain];
          if (!l || l.status === 'home') return '<td class="muted">дома</td>';
          if (l.status === 'unknown') return '<td class="muted">нет цены</td>';
          return `<td class="${l.cost === min ? 'min' : ''}">${money(l.cost)}</td>`;
        }).join('')}</tr>`;
      }).join('')}</tbody></table></div></details>
  </div>`;
}

// ── Ручная цена ────────────────────────────────────────────────────────────
export function openManualPrice(app, { ingId = '', editId = null } = {}) {
  const ex = editId ? app.state.manualPrices.find((m) => m.id === editId) : null;
  const ing0 = app.data.ingMap.get(ex?.ingId || ingId);
  const chains = [...new Set([...app.index().chains(), ...app.state.settings.chains, ...CHAINS])];
  const ings = [...app.data.ingMap.values()].filter((i) => !i.notCounted).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const defChain = ex?.chain || (app.state.shopping.mode === 'single' ? app.ctx().costCtx.chain : app.state.settings.chains[0]) || chains[0];
  app.openSheet(`<h3 class="sheet-title">${ex ? 'Изменить цену' : 'Своя цена'}</h3>
    <p class="muted small">Цена из чека или с ценника. Используется вместо данных базы в выбранном магазине.</p>
    <form id="mpForm" class="form">
      <label class="field"><span class="lbl">Продукт</span><select name="ingId" required>${ings.map((i) => `<option value="${i.id}" ${i.id === (ex?.ingId || ingId) ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
      <label class="field"><span class="lbl">Магазин</span><select name="chain">${chains.map((c) => `<option ${c === defChain ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label class="field"><span class="lbl">Название товара (необязательно)</span><input name="name" value="${esc(ex?.name || '')}" placeholder="Например, Гречка ядрица 900 г"></label>
      <label class="switch-row"><span class="lbl">Развесной товар (цена за кг)</span><input type="checkbox" class="switch" name="isWeighted" ${ex?.isWeighted ? 'checked' : ''}></label>
      <div class="grid2">
        <label class="field"><span class="lbl" id="mpPriceLbl">Цена, ₽</span><input name="price" type="number" inputmode="decimal" step="0.01" min="0.01" required value="${ex?.price ?? ''}"></label>
        <label class="field pack-f"><span class="lbl">Размер упаковки</span><div class="row gap"><input name="packValue" type="number" inputmode="decimal" step="any" min="0.01" value="${ex?.packValue ?? ''}"><select name="packUnit">${['g', 'ml', 'pcs'].map((u) => `<option value="${u}" ${(ex?.packUnit || ing0?.unit) === u ? 'selected' : ''}>${unitName(u)}</option>`).join('')}</select></div></label>
      </div>
      <p class="hint warn" id="mpErr" hidden></p>
      <div class="row gap end mt">${ex ? '<button type="button" class="btn danger ghost" id="mpDel">Удалить</button>' : ''}<button type="button" class="btn ghost" data-action="closeSheet">Отмена</button><button class="btn primary">Сохранить</button></div>
    </form>`, {
    onMount: (body) => {
      const f = body.querySelector('#mpForm');
      const err = body.querySelector('#mpErr');
      const sync = () => {
        const w = f.isWeighted.checked;
        body.querySelector('.pack-f').hidden = w;
        body.querySelector('#mpPriceLbl').textContent = w ? 'Цена за 1 кг, ₽' : 'Цена за упаковку, ₽';
      };
      f.isWeighted.addEventListener('change', sync); sync();
      body.querySelector('#mpDel')?.addEventListener('click', () => {
        app.commit((s) => { s.manualPrices = s.manualPrices.filter((m) => m.id !== editId); });
        app.closeSheet(); app.toast('Цена удалена');
      });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const isWeighted = f.isWeighted.checked;
        const m = {
          id: ex?.id || uid('mp'), ingId: f.ingId.value, chain: f.chain.value, name: f.name.value.trim() || null,
          price: parseFloat(String(f.price.value).replace(',', '.')), isWeighted,
          packValue: isWeighted ? 1000 : parseFloat(String(f.packValue.value).replace(',', '.')),
          packUnit: isWeighted ? 'g' : f.packUnit.value, date: app.today, use: ex?.use === 'store' ? 'store' : 'manual',
        };
        const ing = app.data.ingMap.get(m.ingId);
        const probe = { packValue: m.packValue, packUnit: m.packUnit, isWeighted, price: m.price, ppu: isWeighted ? m.price : null };
        if (!(m.price > 0)) { err.hidden = false; err.textContent = 'Укажите цену больше нуля'; return; }
        if (!(m.packValue > 0)) { err.hidden = false; err.textContent = 'Укажите размер упаковки'; return; }
        if (!quoteOffer(ing, 1, probe)) { err.hidden = false; err.textContent = `Единица упаковки не подходит для «${ing.name}» (в рецептах — ${unitName(ing.unit)})`; return; }
        app.commit((s) => {
          s.manualPrices = s.manualPrices.filter((x) => x.id !== m.id && !(x.ingId === m.ingId && x.chain === m.chain));
          s.manualPrices.push(m);
        });
        app.closeSheet();
        app.toast(`Цена сохранена: ${ing.name}, ${m.chain}`);
      });
    },
  });
}

export const actions = {
  toggleCheck(app, ds) {
    app.commit((s) => { if (s.shopping.checked[ds.id]) delete s.shopping.checked[ds.id]; else s.shopping.checked[ds.id] = true; });
  },
  resetChecks(app) { app.commit((s) => { s.shopping.checked = {}; }); app.toast('Отметки сброшены'); },
  setShopMode(app, ds) { app.commit((s) => { s.shopping.mode = ds.mode; }); },
  shopGroup(app, ds) { app.ui.shoppingGroup = ds.g; app.render(); },
  buyAt(app, ds) { app.commit((s) => { s.shopping.mode = 'single'; s.shopping.chain = ds.chain; }); app.toast(`Покупки: только «${ds.chain}»`); },
  manualPriceOpen(app, ds) { openManualPrice(app, { ingId: ds.ing, editId: ds.edit || null }); },
  markHome(app, ds) {
    app.commit((s) => {
      const p = s.pantry.find((x) => x.ingId === ds.ing);
      if (p) p.unlimited = true; else s.pantry.push({ ingId: ds.ing, qty: 0, unlimited: true });
    });
    app.toast('Отмечено как «есть дома». Изменить можно в разделе «Запасы»');
  },
  async copyList(app) {
    const list = app.shoppingList();
    const lines = list.buy.map((l) => `${app.state.shopping.checked[l.ingId] ? '☑' : '☐'} ${l.name} — ${packText(l)} — ${l.chain} — ${money(l.cost, true)}`);
    if (list.unknown.length) lines.push('', 'Без цены:', ...list.unknown.map((l) => `☐ ${l.name} — ${qty(l.toBuy, l.unit)}`));
    lines.push('', `Итого известно: ${money(list.knownTotal)}${list.unknown.length ? ' + позиции без цены' : ''}`);
    const text = `Список покупок\n\n${lines.join('\n')}`;
    try { await navigator.clipboard.writeText(text); app.toast('Список скопирован'); } catch {
      app.openSheet(`<h3 class="sheet-title">Список покупок</h3><textarea class="copy-area" rows="14" readonly>${esc(text)}</textarea>`);
    }
  },
};

import { ACTIONS_CHANGE } from './forms.js';
ACTIONS_CHANGE.shopChain = (app, el) => app.commit((s) => { s.shopping.mode = 'single'; s.shopping.chain = el.value; });
export { fullDate };
