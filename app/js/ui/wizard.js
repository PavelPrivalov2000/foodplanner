// Мастер первого запуска: шаги с прогрессом и кнопкой «Назад». Все шаги — те же блоки, что в настройках.
import { SECTIONS } from './forms.js';
import { activeMeals } from '../core/planner.js';
import { icon } from './util.js';

export const STEPS = ['place', 'family', 'period', 'budget', 'meals', 'restrictions', 'complexity', 'equipment', 'favorites', 'batch'];

function stepError(app, key) {
  const s = app.state.settings;
  if (key === 'family' && s.adults + s.children === 0) return 'Укажите хотя бы одного человека';
  if (key === 'meals' && !activeMeals(s).length) return 'Включите хотя бы один приём пищи';
  if (key === 'period' && !(s.period.days >= 1)) return 'Укажите количество дней';
  return null;
}

export function render(app) {
  const i = Math.min(app.state.wizardStep || 0, STEPS.length - 1);
  const key = STEPS[i];
  const sec = SECTIONS[key];
  const pct = Math.round((i + 1) / STEPS.length * 100);
  const err = stepError(app, key);
  const last = i === STEPS.length - 1;
  return `<div class="page wizard">
    <div class="wiz-top">
      ${i > 0 ? `<button class="icon-btn" data-action="wizBack" aria-label="Назад">${icon('back')}</button>` : '<span class="icon-btn ghost-sp"></span>'}
      <div class="progress" role="progressbar" aria-valuenow="${i + 1}" aria-valuemin="1" aria-valuemax="${STEPS.length}"><span style="width:${pct}%"></span></div>
      <span class="wiz-count">${i + 1}/${STEPS.length}</span>
    </div>
    ${i === 0 && !app.state.onboarded ? `<div class="wiz-hello"><h2>Давайте настроим меню</h2><p class="muted">Пара минут — и приложение составит рацион и список покупок под ваш бюджет. Всё можно поменять позже в настройках.</p>
      <div class="wiz-import card"><div>${icon('upload')}</div><div><b>Уже пользуетесь приложением на другом устройстве?</b>
        <p class="small muted">Импортируйте файл экспорта: настройки, вкусы, меню, запасы, свои цены и база цен перенесутся сразу.</p>
        <label class="btn light small file-btn">Импортировать из файла<input type="file" accept=".json,application/json" data-change="importData" hidden></label></div></div></div>` : ''}
    <div class="wiz-card card">
      <div class="wiz-ic">${icon(sec.icon)}</div>
      <h2>${sec.title}</h2>
      <p class="muted">${sec.lead}</p>
      <div class="wiz-body">${sec.render(app)}</div>
    </div>
    <div class="wiz-actions">
      ${app.state.onboarded ? '<a class="btn ghost" href="#/settings">Отмена</a>' : (i > 0 ? '<button class="btn ghost" data-action="wizBack">Назад</button>' : '<span></span>')}
      <button class="btn primary big" data-action="${last ? 'wizFinish' : 'wizNext'}" ${err ? 'disabled' : ''}>${last ? 'Составить меню' : 'Далее'}</button>
      ${err ? `<p class="wiz-err" role="alert"><span>${err}</span></p>` : ''}
    </div>
  </div>`;
}

export const actions = {
  wizNext(app) { app.commit((s) => { s.wizardStep = Math.min(STEPS.length - 1, (s.wizardStep || 0) + 1); }); window.scrollTo(0, 0); },
  wizBack(app) { app.commit((s) => { s.wizardStep = Math.max(0, (s.wizardStep || 0) - 1); }); window.scrollTo(0, 0); },
  wizFinish(app) {
    app.commit((s) => { s.onboarded = true; s.wizardStep = 0; }, { render: false });
    const r = app.generate();
    app.go('#/home');
    app.toast(r.problems.length ? 'Меню составлено, но не для всех приёмов пищи' : 'Меню готово!');
  },
  startWizard(app) { app.commit((s) => { s.wizardStep = 0; }, { render: false }); app.go('#/setup'); },
};
