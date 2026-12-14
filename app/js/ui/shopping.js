// Список покупок (упаковки, остатки, магазины, отметки), сравнение корзины по магазинам, ручные цены.
import { CHAINS } from '../core/constants.js';
import { compareStores } from '../core/shopping.js';
import { quoteOffer } from '../core/pricing.js';
import { empty, backHeader, priceUpdateNotes, priceStatus, costText, refineLink, storeBadge } from './components.js';
import { esc, icon, money, qty, unitName, plural, uid, fullDate } from './util.js';

/** Что взять с полки: «2 × 900 г», «900 г + 450 г», «1,2 кг». */
export function buyText(l) {
  const q = l.quote;
  if (!q) return '';
  if (q.offer.isWeighted) return qty(q.buyAmount, 'g');
  const parts = q.parts || [{ offer: q.offer, packs: q.packs }];
  return parts.map((x) => `${x.packs > 1 ? `${x.packs} × ` : ''}${qty(x.offer.packValue, x.offer.packUnit)}`).join(' + ');
}

function packText(l) {
  const q = l.quote;
  if (!q) return '';
  if (q.offer.isWeighted) return `${qty(q.buyAmount, 'g')} × ${money(q.packPrice, true)}/кг`;
  const parts = q.parts || [{ offer: q.offer, packs: q.packs }];
  return parts.map((x) => `${x.packs} ${plural(x.packs, 'упаковка', 'упаковки', 'упаковок')} × ${qty(x.offer.packValue, x.offer.packUnit)} по ${money(x.offer.price, true)}`).join(' + ');
}

function unitPrice(o) {
  if (o.isWeighted) return `${money(o.ppu ?? o.price, true)}/кг`;
  if (o.packUnit === 'pcs') return `${money(o.price / o.packValue, true)}/шт`;
  return `${money(o.price / o.packValue * 1000, true)}/${o.packUnit === 'ml' ? 'л' : 'кг'}`;
}

function lineRow(app, l) {
  const checked = !!app.state.shopping.checked[l.ingId];
  const open = app.ui.slOpen?.has(l.ingId);
  const q = l.quote;
  const offers = q.parts ? q.parts.map((x) => x.offer) : [q.offer];
  return `<div class="sl-item ${checked ? 'done' : ''}" data-k="sl-${l.ingId}">
    <div class="sl-row">
      <button class="check ${checked ? 'on' : ''}" data-action="toggleCheck" data-id="${l.ingId}" aria-pressed="${checked}" aria-label="Куплено: ${esc(l.name)}">${icon('check')}</button>
      <button class="sl-main" data-action="slExpand" data-id="${l.ingId}" aria-expanded="${!!open}">
        <span class="sl-name">${esc(l.name)}</span>
        <span class="sl-sub">${buyText(l)}${q.parts ? ' <span class="badge soft">2 фасовки</span>' : ''} · ${storeBadge(app, l.chain, 'xs')}<span class="sl-chain">${esc(l.chain)}</span>${q.offer.source === 'manual' ? ' · ваша цена' : ''}</span>
      </button>
      <b class="sl-cost">${money(l.cost)}</b>
    </div>
    ${open ? `<div class="sl-more">
      ${offers.map((o) => `<div><b>${esc(o.name)}</b></div>`).join('')}
      <div class="kv"><span>Покупка</span><b>${packText(l)}</b></div>
      ${q.parts ? '<p class="tiny muted">Две разные фасовки вместе дешевле, чем несколько одинаковых.</p>' : ''}
      <div class="kv"><span>Цена за единицу</span><b>${offers.map(unitPrice).join(' и ')}</b></div>
      <div class="kv"><span>Нужно по рецептам</span><b>${qty(l.exactNeed ?? l.need, l.unit)}${l.exactNeed ? ` → ${qty(l.need, l.unit)}` : ''}</b></div>
      ${l.fromPantry > 0 ? `<div class="kv"><span>Есть дома</span><b>${qty(l.fromPantry, l.unit)}</b></div>` : ''}
      ${l.leftover > 0.5 ? `<div class="kv"><span>Останется</span><b>${qty(l.leftover, q.offer.packUnit)}</b></div>` : ''}
      <div class="kv"><span>Цена от</span><b>${q.offer.date ? fullDate(q.offer.date) : 'дата неизвестна'}${l.freshness && l.freshness.level !== 'fresh' ? ` (${esc(l.freshness.label)})` : ''}</b></div>
      <div class="row gap wrap mt-s">${q.offer.url ? `<a class="btn small ghost" href="${esc(q.offer.url)}" target="_blank" rel="noopener">${icon('link')} Источник</a>` : ''}
        <button class="btn small ghost" data-action="manualPriceOpen" data-ing="${l.ingId}">${icon('edit')} Своя цена</button></div>
    </div>` : ''}
  </div>`;
}

/** Раздел «Нет цены»: свёрнут в одну строку, внутри — список и переход к быстрому вводу. */
function unknownSection(app, list) {
  if (!list.unknown.length) return '';
  const n = list.unknown.length;
  return `<details class="card unknown-card" data-keep="sl-unknown" ${app.ui.open?.has('sl-unknown') ? 'open' : ''}>
    <summary><span>${icon('tag')} Без цены: ${n} ${plural(n, 'продукт', 'продукта', 'продуктов')}</span>${icon('chevron', 'chev')}</summary>
    <p class="hint">Их стоимость не входит в сумму — итог будет больше.</p>
    ${list.unknown.map((l) => `<div class="unk-row"><div><b>${esc(l.name)}</b><div class="tiny muted">нужно ${qty(l.toBuy, l.unit)}</div></div>
      <div class="row gap"><button class="btn small light" data-action="manualPriceOpen" data-ing="${l.ingId}">Цена</button>
      <button class="btn small ghost" data-action="markHome" data-ing="${l.ingId}">Есть дома</button></div></div>`).join('')}
    <a class="btn light mt-s" href="#/missing">Заполнить все цены</a>
  </details>`;
}

export function renderList(app) {
  const st = app.state;
  if (!st.plan) return `<div class="page"><header class="page-head"><h1>Покупки</h1></header>${empty('Список пуст', 'Сначала составьте меню — список покупок посчитается автоматически.', '<button class="btn primary" data-action="generate">Составить меню</button>')}</div>`;
  const ctx = app.ctx();
  const list = app.shoppingList();
  const chains = ctx.costCtx.chains;
  const mode = st.shopping.mode;
  const checkedN = list.buy.filter((l) => st.shopping.checked[l.ingId]).length;
  const byStore = app.ui.shoppingGroup !== 'group';
  const groups = new Map();
  for (const l of list.buy) {
    const k = byStore ? l.chain : (l.group || 'Прочее');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(l);
  }
  const sortedGroups = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ru'));
  const budget = st.settings.budget;
  return `<div class="page shopping">
    <header class="page-head"><div><div class="kicker">${st.plan.daysCount} ${plural(st.plan.daysCount, 'день', 'дня', 'дней')} · куплено ${checkedN} из ${list.buy.length}</div><h1>Покупки</h1></div>
      <button class="icon-btn" data-action="copyList" aria-label="Скопировать список" title="Скопировать список">${icon('copy')}</button></header>
    ${priceStatus(app)}
    ${priceUpdateNotes(app)}

    <div class="card total-card">
      <div class="row-between"><span>Итого</span><b class="total">${costText(list.knownTotal, list.unknown.length)}</b></div>
      ${list.unknown.length || budget ? `<div class="row-between small">${budget ? `<span class="${list.knownTotal > budget ? 'warn-text' : 'muted'}">Бюджет ${money(budget)}${list.knownTotal > budget ? ` · дороже на ${money(list.knownTotal - budget)}` : ''}</span>` : '<span></span>'}${refineLink(list.unknown.length)}</div>` : ''}
      <div class="seg mode-seg mt-s">
        <label class="seg-item"><input type="radio" name="mode" ${mode === 'cheapest' ? 'checked' : ''} data-action="setShopMode" data-mode="cheapest"><span>Где дешевле</span></label>
        <label class="seg-item"><input type="radio" name="mode" ${mode === 'single' ? 'checked' : ''} data-action="setShopMode" data-mode="single"><span>Один магазин</span></label>
      </div>
      ${mode === 'single' ? `<select data-change="shopChain" class="mt-s" aria-label="Магазин">${chains.map((c) => `<option ${c === ctx.costCtx.chain ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : `<p class="hint">Каждый продукт — там, где дешевле: ${chains.map(esc).join(', ')}.</p>`}
    </div>

    ${unknownSection(app, list)}

    <div class="row-between mt"><h3>К покупке</h3>
      <div class="seg tiny-seg">
        <label class="seg-item"><input type="radio" name="grp" ${byStore ? 'checked' : ''} data-action="shopGroup" data-g="store"><span>По магазинам</span></label>
        <label class="seg-item"><input type="radio" name="grp" ${!byStore ? 'checked' : ''} data-action="shopGroup" data-g="group"><span>По отделам</span></label></div></div>
    ${sortedGroups.map(([g, ls]) => `<section class="sl-group" data-k="slg-${esc(g)}"><div class="sl-gh">${byStore ? storeBadge(app, g, 'xs') : ''}<span>${esc(g)}</span><span class="sl-gsum">${money(ls.reduce((s, l) => s + l.cost, 0))}</span></div>
      <div class="card sl-card">${ls.map((l) => lineRow(app, l)).join('')}</div></section>`).join('')}

    ${list.home.length ? `<details class="sl-group home-group" data-keep="sl-home" ${app.ui.open?.has('sl-home') ? 'open' : ''}><summary class="sl-gh">Есть дома: ${list.home.length} ${icon('chevron', 'chev')}</summary><div class="card sl-card">
      ${list.home.map((l) => `<div class="sl-row home"><span class="check on static">${icon('check')}</span><span class="sl-name">${esc(l.name)}</span><span class="muted small">${l.staple ? 'по вкусу' : qty(l.need, l.unit)}</span></div>`).join('')}</div></details>` : ''}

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
    ${priceStatus(app)}
    <p class="muted small">Вся корзина текущего меню в каждом магазине.</p>
    <div class="cmp-list">
      ${cmp.rows.sort((a, b) => a.total - b.total).map((r) => `
        <div class="card cmp ${best && r.chain === best.chain ? 'best' : ''} ${mode === 'single' && ctx.costCtx.chain === r.chain ? 'current' : ''}">
          <div class="row-between"><b class="cmp-name">${storeBadge(app, r.chain, 'xs')} ${esc(r.chain)}</b><b class="cmp-sum">${costText(r.total, r.unknown)}</b></div>
          <div class="small ${r.complete ? 'ok-text' : 'muted'}">${r.complete ? '✓ Есть цены на всё' : `Нет цен на ${r.unknown} ${plural(r.unknown, 'позицию', 'позиции', 'позиций')}`}</div>
          ${best && r.chain === best.chain ? '<span class="badge">дешевле всех среди полных корзин</span>' : ''}
          <button class="btn small ${mode === 'single' && ctx.costCtx.chain === r.chain ? 'primary' : 'light'} mt-s" data-action="buyAt" data-chain="${esc(r.chain)}">${mode === 'single' && ctx.costCtx.chain === r.chain ? 'Выбрано' : 'Покупать здесь'}</button>
        </div>`).join('')}
      <div class="card cmp mix ${mode === 'cheapest' ? 'current' : ''}">
        <div class="row-between"><b class="cmp-name">Где дешевле (несколько магазинов)</b><b class="cmp-sum">${costText(cmp.mix.total, cmp.mix.unknown)}</b></div>
        <div class="small muted">${Object.entries(cmp.mix.byChain).map(([c, v]) => `${esc(c)}: ${money(v)}`).join(' · ')}</div>
        ${cmp.mix.complete ? '' : `<div class="small warn-text">Без цены: ${cmp.mix.unknown}</div>`}
        <button class="btn small ${mode === 'cheapest' ? 'primary' : 'light'} mt-s" data-action="setShopMode" data-mode="cheapest">${mode === 'cheapest' ? 'Выбрано' : 'Покупать так'}</button>
      </div>
    </div>
    ${complete.length < cmp.rows.length ? '<p class="hint">Где не хватает цен, сумма неполная («от …») — сравнивайте её осторожно.</p>' : ''}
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

// ── Сведения о ценах и о продуктах без цены ───────────────────────────────
export function openPriceInfo(app) {
  const db = app.prices();
  const meta = db ? app.index().meta : null;
  const imp = app.state.priceUpdate?.importedAt;
  app.openSheet(`<h3 class="sheet-title">Цены</h3>
    ${db ? `<div class="price-status">
      <div class="ps-row"><span>Источник</span><b><a href="${esc(db.sourceUrl || 'https://shopoclick.ru')}" target="_blank" rel="noopener">${esc(db.attribution || 'Шопоклик')}</a></b></div>
      <div class="ps-row"><span>Цены на дату</span><b>${meta.latestDate ? fullDate(meta.latestDate) : 'неизвестно'}</b></div>
      ${imp ? `<div class="ps-row"><span>Загружено на устройство</span><b>${new Date(imp).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</b></div>` : ''}
      <div class="ps-row"><span>Обновление</span><b>${app.autoPrices() ? 'автоматическое' : 'ручное (импорт файла)'}</b></div>
      <div class="ps-row"><span>Цен в базе</span><b>${db.offers.length}, сетей: ${app.index().chains().length}</b></div></div>
      <p class="hint">Цены — по данным источника на дату выгрузки и могут отличаться от цен в магазине. Дата каждой цены — в списке покупок при нажатии на товар.</p>`
    : '<p>База цен не загружена, поэтому стоимость не считается. Загрузите файл базы или введите цены вручную.</p>'}
    <div class="row gap wrap mt">
      <label class="btn primary file-btn">${icon('upload')} Импорт базы цен<input type="file" accept=".json,application/json" data-change="importPrices" hidden></label>
      <a class="btn light" href="#/missing">Недостающие цены</a>
    </div>`);
}

export function openUnknown(app) {
  const list = app.shoppingList();
  const n = list.unknown.length;
  app.openSheet(`<h3 class="sheet-title">Сумма неполная</h3>
    <p>У ${n} ${plural(n, 'продукта', 'продуктов', 'продуктов')} нет цены в выбранных магазинах, поэтому показана сумма «от» — реальная будет больше. Укажите цены или отметьте, что продукт есть дома.</p>
    ${list.unknown.map((l) => `<div class="unk-row"><div><b>${esc(l.name)}</b><div class="tiny muted">нужно ${qty(l.toBuy, l.unit)}</div></div>
      <button class="btn small ghost" data-action="markHome" data-ing="${l.ingId}">Есть дома</button></div>`).join('')}
    <div class="row gap end mt"><a class="btn primary" href="#/missing">Указать цены</a></div>`);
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
  slExpand(app, ds) {
    app.ui.slOpen ||= new Set();
    if (app.ui.slOpen.has(ds.id)) app.ui.slOpen.delete(ds.id); else app.ui.slOpen.add(ds.id);
    app.render();
  },
  priceInfoOpen(app) { openPriceInfo(app); },
  unknownOpen(app) { openUnknown(app); },
  buyAt(app, ds) { app.commit((s) => { s.shopping.mode = 'single'; s.shopping.chain = ds.chain; }); app.toast(`Покупки: только «${ds.chain}»`); },
  manualPriceOpen(app, ds) { openManualPrice(app, { ingId: ds.ing, editId: ds.edit || null }); },
  markHome(app, ds) {
    app.commit((s) => {
      const p = s.pantry.find((x) => x.ingId === ds.ing);
      if (p) p.unlimited = true; else s.pantry.push({ ingId: ds.ing, qty: 0, unlimited: true });
    });
    app.closeSheet();
    app.toast('Отмечено: есть дома. Изменить — в разделе «Запасы»');
  },
  async copyList(app) {
    const list = app.shoppingList();
    const lines = list.buy.map((l) => `${app.state.shopping.checked[l.ingId] ? '☑' : '☐'} ${l.name} — ${buyText(l)} — ${l.chain} — ${money(l.cost, true)}`);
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
