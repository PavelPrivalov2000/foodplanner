// Запасы дома: что уже есть — вычитается из списка покупок.
import { esc, icon, qty, unitName } from './util.js';
import { ACTIONS_CHANGE } from './forms.js';

export function render(app) {
  const pantry = app.state.pantry;
  const needs = app.state.plan ? app.needs() : new Map();
  const ings = [...app.data.ingMap.values()].filter((i) => !i.notCounted && !pantry.some((p) => p.ingId === i.id)).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const rows = pantry.map((p, i) => ({ p, i, ing: app.data.ingMap.get(p.ingId) })).filter((x) => x.ing)
    .sort((a, b) => a.ing.name.localeCompare(b.ing.name, 'ru'));
  return `<div class="page">
    <header class="page-head"><h1>Запасы дома</h1><span class="muted">${rows.length}</span></header>
    <p class="muted">То, что уже есть дома, вычитается из списка покупок. «Всегда есть» — для соли, специй и т. п.</p>
    <div class="card add-row">
      <select id="pAdd"><option value="">+ Добавить продукт…</option>${ings.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select>
      <button class="btn primary" data-action="pantryAdd">${icon('plus')} Добавить</button>
    </div>
    <div class="card pantry-list">
      ${rows.length ? rows.map(({ p, i, ing }) => `
        <div class="p-row">
          <div class="p-name"><b>${esc(ing.name)}</b>${needs.get(p.ingId) ? `<span class="tiny muted">для меню нужно ${qty(needs.get(p.ingId), ing.unit)}</span>` : ''}</div>
          <label class="p-unl"><input type="checkbox" data-bind="pantry.${i}.unlimited" data-type="bool" ${p.unlimited ? 'checked' : ''}> всегда есть</label>
          ${p.unlimited ? '' : `<label class="mini-field p-qty"><input type="number" inputmode="decimal" min="0" step="any" data-bind="pantry.${i}.qty" data-type="float" value="${p.qty || ''}" placeholder="0"> ${unitName(ing.unit)}</label>`}
          <button class="icon-btn sm" data-action="pantryDel" data-id="${p.ingId}" aria-label="Удалить ${esc(ing.name)}">${icon('trash')}</button>
        </div>`).join('') : '<p class="muted pad">Пока пусто.</p>'}
    </div>
  </div>`;
}

export const actions = {
  pantryAdd(app) {
    const sel = document.getElementById('pAdd');
    if (!sel?.value) { app.toast('Выберите продукт'); return; }
    const id = sel.value;
    const ing = app.data.ingMap.get(id);
    app.commit((s) => { s.pantry.push({ ingId: id, qty: 0, unlimited: !!ing.staple }); });
    app.toast(`Добавлено: ${ing.name}. Укажите количество`);
  },
  pantryDel(app, ds) {
    const ing = app.data.ingMap.get(ds.id);
    const prev = app.state.pantry.find((p) => p.ingId === ds.id);
    app.commit((s) => { s.pantry = s.pantry.filter((p) => p.ingId !== ds.id); });
    app.toast(`Удалено: ${ing?.name}`, { label: 'Вернуть', run: () => app.commit((s) => { s.pantry.push(prev); }) });
  },
};
void ACTIONS_CHANGE;
