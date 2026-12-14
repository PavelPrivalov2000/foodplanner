// Экран «Недостающие цены»: все продукты без подтверждённой цены в выбранных магазинах,
// быстрый ввод нескольких цен за раз, список своих цен с выбором «моя цена / цена магазина».
import { missingPrices, manualVsStore, parseQuickPrice } from '../core/missing.js';
import { quoteOffer, toOfferUnits } from '../core/pricing.js';
import { backHeader, priceInfo } from './components.js';
import { esc, icon, money, qty, unitName, fullDate, plural, uid } from './util.js';

function scopeChains(app) {
  const mine = app.state.settings.chains.length ? app.state.settings.chains : app.index().chains();
  if (app.ui.missingScope !== 'all') return mine;
  return [...new Set([...mine, ...app.index().chains()])];
}

function packLabel(m) {
  return m.isWeighted ? `${money(m.price, true)} за 1 кг` : `${money(m.price, true)} за ${qty(m.packValue, m.packUnit)}`;
}

function rowHtml(app, r, chains) {
  const ing = app.data.ingMap.get(r.id);
  const order = [...r.lacks, ...chains.filter((c) => !r.lacks.includes(c))];
  const defUnit = ing.unit;
  const tags = [r.inPlan ? '<span class="chip static warnc">в текущем меню</span>' : '', `<span class="tiny muted">${r.recipes} ${plural(r.recipes, 'рецепт', 'рецепта', 'рецептов')} · в рецептах: ${unitName(ing.unit)}</span>`].join(' ');
  return `<div class="mrow card" data-ing="${r.id}">
    <div class="mrow-head"><b>${esc(r.name)}</b> ${tags}</div>
    <div class="tiny muted">Нет цены: ${r.none ? 'ни в одном из выбранных магазинов' : r.lacks.map(esc).join(', ')}</div>
    ${r.manual.length ? `<div class="tiny mrow-have">${r.manual.map((m) => `Ваша цена: ${packLabel(m)} · ${esc(m.chain)} · изменено ${fullDate(m.date)}`).join('<br>')}</div>` : ''}
    <div class="mrow-in">
      <select name="chain" aria-label="Магазин">${order.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      <input name="price" type="text" inputmode="decimal" placeholder="Цена, ₽" aria-label="Цена, ₽" autocomplete="off">
      <span class="mrow-pack"><input name="pack" type="text" inputmode="decimal" placeholder="${defUnit === 'pcs' ? '1' : '1000'}" aria-label="Размер упаковки" autocomplete="off"><select name="unit" aria-label="Единица упаковки">${['g', 'ml', 'pcs'].filter((u) => toOfferUnits(ing, 1, { packUnit: u }) !== null).map((u) => `<option value="${u}" ${u === defUnit ? 'selected' : ''}>${unitName(u)}</option>`).join('')}</select></span>
      ${defUnit !== 'ml' ? '<label class="mrow-w"><input type="checkbox" name="w"> на развес, цена за 1 кг</label>' : ''}
    </div>
    <p class="mrow-err warn-text tiny" hidden></p>
  </div>`;
}

function manualList(app) {
  const mp = app.state.manualPrices;
  if (!mp.length) return '<p class="muted small">Своих цен пока нет.</p>';
  const idx = app.index();
  return mp.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map((m) => {
    const ing = app.data.ingMap.get(m.ingId);
    const st = manualVsStore(m, idx);
    const use = m.use === 'store' ? 'store' : 'manual';
    return `<div class="mp-row mp-full">
      <div class="mp-main"><b>${esc(ing?.name || m.ingId)}</b> · ${esc(m.chain)}
        <div class="tiny muted">${packLabel(m)}${m.name ? ` (${esc(m.name)})` : ''} · единица в рецептах: ${unitName(ing?.unit)} · изменено ${fullDate(m.date)} · источник: введено вручную</div>
        ${st ? `<div class="tiny">В базе магазина теперь есть цена: ${esc(st.example.name)} — ${st.example.isWeighted ? `${money(st.example.ppu || st.example.price, true)}/кг` : `${money(st.example.price, true)} за ${qty(st.example.packValue, st.example.packUnit)}`}${st.date ? `, ${fullDate(st.date)}` : ''}.</div>
          <div class="seg small-seg mt-s" role="group" aria-label="Какую цену использовать">
            <button class="seg-b ${use === 'manual' ? 'on' : ''}" data-action="mpUse" data-id="${m.id}" data-use="manual" aria-pressed="${use === 'manual'}">Моя цена</button>
            <button class="seg-b ${use === 'store' ? 'on' : ''}" data-action="mpUse" data-id="${m.id}" data-use="store" aria-pressed="${use === 'store'}">Цена магазина</button></div>` : ''}
      </div>
      <div class="row gap"><button class="icon-btn sm" data-action="manualPriceOpen" data-edit="${m.id}" aria-label="Изменить">${icon('edit')}</button>
        <button class="icon-btn sm" data-action="mpDelete" data-id="${m.id}" aria-label="Удалить">${icon('trash')}</button></div>
    </div>`;
  }).join('');
}

export function render(app) {
  const chains = scopeChains(app);
  const res = missingPrices({ ingMap: app.data.ingMap, recipes: app.data.recipes, byId: app.data.byId, index: app.index(),
    chains, plan: app.state.plan, manualPrices: app.state.manualPrices });
  const scope = app.ui.missingScope === 'all' ? 'all' : 'mine';
  const sec = (title, rows, open, key) => rows.length ? `<details class="msec" data-keep="miss-${key}" ${open || app.ui.open?.has('miss-' + key) ? 'open' : ''}>
      <summary><h3>${title} <span class="muted">${rows.length}</span></h3>${icon('chevron', 'chev')}</summary>
      ${rows.map((r) => rowHtml(app, r, chains)).join('')}</details>` : '';
  return `<div class="page missing">
    ${backHeader('Недостающие цены', '#/more')}
    <p class="muted">Продукты из рецептов, для которых нет подтверждённой цены в магазинах. Пустая цена не считается нулевой:
      пока её нет, полная стоимость меню остаётся неизвестной. Заполните сразу несколько строк и нажмите «Сохранить».</p>
    ${priceInfo(app, { compact: true })}
    <div class="chips mt-s" role="group" aria-label="Магазины">
      <button class="chip ${scope === 'mine' ? 'on' : ''}" data-action="missingScope" data-s="mine">Мои магазины (${app.state.settings.chains.length})</button>
      <button class="chip ${scope === 'all' ? 'on' : ''}" data-action="missingScope" data-s="all">Все сети</button>
    </div>
    <div class="stat-row">
      <div class="card stat"><b>${res.none.length}</b><span>нет цены нигде</span></div>
      <div class="card stat"><b>${res.partial.length}</b><span>нет в части магазинов</span></div>
      <div class="card stat ${res.blockingPlan ? 'warn' : ''}"><b>${res.blockingPlan}</b><span>мешают посчитать меню</span></div>
    </div>
    <form id="missingForm" autocomplete="off" onsubmit="return false">
      ${sec('Нет цены ни в одном магазине', res.none, true, 'none')}
      ${sec('Нет цены в части магазинов', res.partial, false, 'partial')}
      ${sec('Базовые запасы (обычно есть дома)', res.staples, false, 'staples')}
      ${res.rows.length ? '' : '<div class="note ok">Цены есть на все продукты в выбранных магазинах.</div>'}
    </form>
    ${res.rows.length ? `<div class="bulk-bar"><span class="tiny warn-text" id="bulkMsg" aria-live="polite"></span>
      <button class="btn primary" data-action="saveMissing">${icon('check')} Сохранить заполненные</button></div>` : ''}
    <section class="card section mt"><div class="sec-body">
      <h3>Мои цены <span class="muted">${app.state.manualPrices.length}</span></h3>
      <p class="hint">Ручные цены хранятся на этом устройстве и не пропадают при обновлении базы цен. Если в базе появилась
        подтверждённая цена того же магазина, можно выбрать, какую использовать.</p>
      ${manualList(app)}
      <button class="btn light mt-s" data-action="manualPriceOpen">${icon('plus')} Добавить цену</button>
    </div></section>
  </div>`;
}

export const actions = {
  missingScope(app, ds) { app.ui.missingScope = ds.s; app.render(); },
  saveMissing(app) {
    const rows = [...document.querySelectorAll('#missingForm .mrow')];
    const ok = [], bad = [];
    for (const row of rows) {
      const price = row.querySelector('[name=price]').value.trim();
      const err = row.querySelector('.mrow-err');
      err.hidden = true;
      if (!price) continue;
      const ingId = row.dataset.ing;
      const ing = app.data.ingMap.get(ingId);
      const w = !!row.querySelector('[name=w]')?.checked;
      const unit = row.querySelector('[name=unit]').value;
      const packRaw = row.querySelector('[name=pack]').value.trim() || (w ? '1000' : row.querySelector('[name=pack]').placeholder);
      const r = parseQuickPrice({ ingId, chain: row.querySelector('[name=chain]').value, price, packValue: packRaw, packUnit: unit, isWeighted: w, today: app.today, id: uid('mp') });
      let msg = r.error;
      if (!msg) {
        const m = r.value;
        const probe = { packValue: m.packValue, packUnit: m.packUnit, isWeighted: m.isWeighted, price: m.price, ppu: m.isWeighted ? m.price : null };
        if (!quoteOffer(ing, 1, probe)) msg = `Единица упаковки не подходит для «${ing.name}» (в рецептах — ${unitName(ing.unit)})`;
      }
      if (msg) { err.textContent = msg; err.hidden = false; bad.push(row); } else ok.push(r.value);
    }
    const info = document.getElementById('bulkMsg');
    if (bad.length) {
      if (info) info.textContent = `Исправьте ${bad.length} ${plural(bad.length, 'строку', 'строки', 'строк')} — ничего не сохранено`;
      bad[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (!ok.length) { app.toast('Заполните цену хотя бы в одной строке'); return; }
    app.commit((s) => {
      for (const m of ok) {
        s.manualPrices = s.manualPrices.filter((x) => !(x.ingId === m.ingId && x.chain === m.chain));
        s.manualPrices.push(m);
      }
    });
    app.toast(`Сохранено ${ok.length} ${plural(ok.length, 'цена', 'цены', 'цен')}`);
  },
  mpUse(app, ds) {
    app.commit((s) => { const m = s.manualPrices.find((x) => x.id === ds.id); if (m) m.use = ds.use === 'store' ? 'store' : 'manual'; });
    app.toast(ds.use === 'store' ? 'Используется цена магазина из базы' : 'Используется ваша цена');
  },
  async mpDelete(app, ds) {
    const m = app.state.manualPrices.find((x) => x.id === ds.id);
    if (!m) return;
    const name = app.data.ingMap.get(m.ingId)?.name || m.ingId;
    if (!(await app.confirm(`Удалить свою цену «${name}» (${m.chain})?`, 'Удалить', true))) return;
    app.commit((s) => { s.manualPrices = s.manualPrices.filter((x) => x.id !== ds.id); });
    app.toast('Цена удалена');
  },
};

