// Настройки: все параметры мастера, цены (источник, импорт, ручные цены), данные (экспорт/импорт/сброс).
import { sectionCard } from './forms.js';
import { priceInfo } from './components.js';
import { openManualPrice } from './shopping.js';
import { normalizePriceDb } from '../core/pricing.js';
import { checkBase, requiredProductKeys, newerBase } from '../core/priceupdate.js';
import { exportJson, parseImport, PRICES_PREV_KEY } from '../core/store.js';
import { esc, icon, money, qty, fullDate, plural } from './util.js';

const KEYS = ['place', 'family', 'period', 'budget', 'meals', 'restrictions', 'complexity', 'equipment', 'batch'];

export function render(app) {
  const db = app.prices();
  const mp = app.state.manualPrices;
  const coverage = db ? coverageInfo(app) : null;
  return `<div class="page settings">
    <header class="page-head"><h1>Настройки</h1></header>
    ${!app.state.onboarded ? '<div class="note info">Мастер первого запуска ещё не пройден. <a href="#/setup">Продолжить</a></div>' : ''}
    ${app.planOutdated() ? `<div class="note info row-between">${icon('refresh')}<span>Параметры изменились. Пересоздайте меню, чтобы учесть их.</span><button class="btn small primary" data-action="generate">Пересоздать</button></div>` : ''}
    <div class="settings-grid">
      <div>
        <h2 class="sec-h">Меню и семья</h2>
        ${KEYS.map((k) => sectionCard(app, k)).join('')}
        <button class="btn ghost mt-s" data-action="startWizard">Пройти мастер настройки заново</button>
      </div>
      <div>
        <h2 class="sec-h">Цены</h2>
        <details class="card section" data-keep="prices" ${app.ui.open?.has('prices') ? 'open' : ''}>
          <summary><span class="sec-ic">${icon('tag')}</span><span class="sec-t">База цен</span>${icon('chevron', 'chev')}</summary>
          <div class="sec-body">
            ${priceInfo(app)}
            ${priceStatus(app)}
            ${db ? `<p class="small">Предложений: ${db.offers.length}. Сети: ${app.index().chains().map(esc).join(', ')}.</p>
              <p class="small">Продуктов из справочника с ценами: ${coverage.withPrice} из ${coverage.total}. <a href="#/missing">Недостающие цены</a></p>` : ''}
            <div class="row gap wrap">
              <button class="btn light" data-action="checkPrices">${icon('refresh')} Проверить обновления</button>
              ${app.priceUpdateAvailable ? `<button class="btn primary" data-action="applyPriceUpdate">${icon('download')} Загрузить базу от ${fullDate(app.priceUpdateAvailable.generatedAt)}</button>` : ''}
              ${app.hasPrevPrices() ? '<button class="btn ghost" data-action="revertPrevPrices">Вернуть предыдущую базу</button>' : ''}
            </div>
            ${channelForm(app)}
            <p class="hint mt-s">Можно также загрузить файл базы вручную (prices.json из модуля сбора или из закрытого репозитория).</p>
            <div class="row gap wrap">
              <label class="btn light file-btn">${icon('upload')} Импорт базы цен<input type="file" accept=".json,application/json" data-change="importPrices" hidden></label>
              ${app.activeIsImported() && app.data.basePrices ? '<button class="btn ghost" data-action="revertPrices">Вернуть встроенную базу</button>' : ''}
            </div>
          </div>
        </details>
        <details class="card section" data-keep="manual" ${app.ui.open?.has('manual') ? 'open' : ''}>
          <summary><span class="sec-ic">${icon('edit')}</span><span class="sec-t">Мои цены</span><span class="muted">${mp.length}</span>${icon('chevron', 'chev')}</summary>
          <div class="sec-body">
            <p class="hint">Свои цены (из чека или с ценника) заменяют данные базы в указанном магазине и сохраняются при обновлении базы.
              Быстрый ввод сразу нескольких цен и выбор «моя цена / цена магазина» — на экране <a href="#/missing">«Недостающие цены»</a>.</p>
            ${mp.map((m) => { const ing = app.data.ingMap.get(m.ingId); return `<div class="mp-row">
              <div><b>${esc(ing?.name || m.ingId)}</b> · ${esc(m.chain)}<div class="tiny muted">${m.isWeighted ? `${money(m.price, true)}/кг` : `${money(m.price, true)} за ${qty(m.packValue, m.packUnit)}`} · ${fullDate(m.date)}</div></div>
              <button class="icon-btn sm" data-action="manualPriceOpen" data-edit="${m.id}" aria-label="Изменить">${icon('edit')}</button></div>`; }).join('') || '<p class="muted small">Пока нет.</p>'}
            <button class="btn light mt-s" data-action="manualPriceOpen">${icon('plus')} Добавить цену</button>
          </div>
        </details>

        <h2 class="sec-h">Данные</h2>
        <div class="card section"><div class="sec-body">
          <p class="hint">Всё хранится только на этом устройстве, в браузере, и привязано к адресу <b>${esc(location.origin)}</b>. Другой адрес (например, 127.0.0.1 вместо localhost) или другой браузер — это отдельное хранилище: перенесите данные экспортом и импортом.</p>
          ${hasPreImport() ? `<div class="note info">${icon('undo')}<span>Сохранены данные, которые были до последнего импорта (${esc(preImportDate())}). <button class="link-btn" data-action="restorePreImport">Вернуть их</button></span></div>` : ''}
          <p class="hint">Перенос на другое устройство (например, с Mac на iPhone): «Экспорт в файл» здесь → отправьте файл на телефон (AirDrop, почта) →
            в приложении на телефоне «Импорт из файла». В файл входят настройки, вкусы, меню, запасы, свои цены и рабочая база цен.
            На iPhone импортируйте в приложении, открытом с главного экрана: у него своё хранилище, отдельное от Safari.</p>
          <label class="switch-row small"><span class="lbl">Включить в файл базу цен (≈ ${db ? Math.round(JSON.stringify(db).length / 1024) : 0} КБ)</span><input type="checkbox" class="switch" id="expPrices" ${db ? 'checked' : 'disabled'}></label>
          <div class="row gap wrap">
            <button class="btn light" data-action="exportData">${icon('download')} Экспорт в файл</button>
            <label class="btn light file-btn">${icon('upload')} Импорт из файла<input type="file" accept=".json,application/json" data-change="importData" hidden></label>
            <button class="btn danger ghost" data-action="resetData">${icon('trash')} Сбросить всё</button>
          </div>
        </div></div>

        <h2 class="sec-h">О приложении</h2>
        <div class="card section"><div class="sec-body small">
          <p>Версия ${app.version}. Рецептов: ${app.data.recipes.length} (${app.data.recipeFiles.length} ${plural(app.data.recipeFiles.length, 'файл', 'файла', 'файлов')} в data/recipes).</p>
          <p>Меню составляется на устройстве, без ИИ, платных сервисов и подписок.</p>
          <p>${db ? esc(db.attribution) + '. ' : ''}Цены отражают данные источника на дату выгрузки и могут отличаться от цен в магазине.</p>
          ${photoCredits(app)}
          ${logoCredits(app)}
          <p>Пищевая ценность — ориентировочный расчёт по справочным данным ингредиентов.</p>
        </div></div>
      </div>
    </div>
  </div>`;
}

function photoCredits(app) {
  const all = Object.values(app.data.photos || {});
  if (!all.length) return '<p>Блюда показаны векторными иконками категорий. Изображение конкретного блюда можно добавить позже по идентификатору рецепта — оно автоматически заменит иконку.</p>';
  const free = all.filter((p) => p.kind === 'photo').length, own = all.length - free;
  return `<p>Изображения блюд: ${all.length}${free ? ` (со свободной лицензией: ${free}, автор и лицензия указаны в рецепте)` : ''}${own ? `${free ? ', ' : ' — '}свои или сгенерированные: ${own}` : ''}. Остальные блюда показаны иконками категорий.</p>`;
}

function logoCredits(app) {
  const list = (app.data.stores || []).filter((s) => s.logoCredit);
  if (!list.length) return '';
  return `<p>Знаки сетей: ${list.map((s) => `${esc(s.name)} — <a href="${esc(s.logoCredit.sourceUrl)}" target="_blank" rel="noopener">${esc(s.logoCredit.source)}</a>, ${esc(s.logoCredit.license)}`).join('; ')}. Для остальных сетей — стилизованная буква. Товарные знаки принадлежат владельцам.</p>`;
}

function ago(iso) {
  if (!iso) return 'ещё не было';
  return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

/** Статус обновления цен: последняя успешная загрузка, последняя проверка, состояние сервера обновлений. */
function priceStatus(app) {
  const u = app.state.priceUpdate;
  const ch = app.state.priceChannel;
  const r = u.remote;
  const st = { available: 'есть новая база', none: 'база актуальна', error: 'ошибка' }[u.lastCheckStatus] || '';
  const srcName = ch.kind === 'github' && ch.repo ? `закрытый репозиторий ${esc(ch.repo)}` : 'файлы рядом с приложением';
  return `<div class="price-status">
    <div class="ps-row"><span>Источник обновлений</span><b>${srcName}</b></div>
    <div class="ps-row"><span>Последняя загрузка на устройство</span><b>${ago(u.lastSuccessAt)}</b></div>
    <div class="ps-row"><span>Последняя проверка</span><b>${ago(u.lastCheckAt)}${st ? ` — ${st}` : ''}</b></div>
    ${u.lastCheckStatus === 'error' && u.lastCheckMessage ? `<div class="note warn small">${icon('warn')}<span>${esc(u.lastCheckMessage)}. Используется прежняя рабочая база.</span></div>` : ''}
    ${r?.lastAttempt ? `<div class="ps-row"><span>Сервер обновлений</span><b>${r.lastAttempt.ok ? `обновлено ${ago(r.lastAttempt.at)}` : `попытка ${ago(r.lastAttempt.at)} не удалась`}</b></div>
      ${!r.lastAttempt.ok && r.lastAttempt.reason ? `<p class="tiny muted">${esc(r.lastAttempt.reason)}. На сервере оставлена предыдущая база${r.lastSuccessAt ? ` от ${ago(r.lastSuccessAt)}` : ''}.</p>` : ''}` : ''}
  </div>`;
}

function channelForm(app) {
  const ch = app.state.priceChannel;
  const hasToken = !!app.store.getToken();
  return `<details class="sub-details" data-keep="channel" ${app.ui.open?.has('channel') ? 'open' : ''}><summary>Откуда загружать обновления ${icon('chevron', 'chev')}</summary>
    <form id="chForm" class="form" onsubmit="return false">
      <label class="radio-row"><input type="radio" name="kind" value="builtin" ${ch.kind !== 'github' ? 'checked' : ''}> Файлы рядом с приложением (локальная версия на Mac или опубликованная версия, если публикация цен разрешена)</label>
      <label class="radio-row"><input type="radio" name="kind" value="github" ${ch.kind === 'github' ? 'checked' : ''}> Закрытый репозиторий GitHub с базой цен (обновляется GitHub Actions)</label>
      <label class="field"><span class="lbl">Репозиторий (владелец/название)</span><input name="repo" value="${esc(ch.repo || '')}" placeholder="login/foodplanner-prices" autocapitalize="off" spellcheck="false"></label>
      <label class="field"><span class="lbl">Ветка</span><input name="branch" value="${esc(ch.branch || 'main')}" autocapitalize="off" spellcheck="false"></label>
      <label class="field"><span class="lbl">Ключ доступа «только чтение» ${hasToken ? '(сохранён)' : ''}</span><input name="token" type="password" placeholder="${hasToken ? 'оставьте пустым, чтобы не менять' : 'github_pat_…'}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <p class="hint">Ключ хранится только на этом устройстве, не попадает в файл экспорта и отправляется только на api.github.com.
        Создайте его сами в GitHub: Fine-grained token → доступ только к репозиторию с ценами → Contents: Read-only.</p>
      <div class="row gap wrap"><button class="btn light" data-action="saveChannel">Сохранить</button>
        ${hasToken ? '<button class="btn ghost" data-action="clearToken">Удалить ключ</button>' : ''}</div>
    </form></details>`;
}

function coverageInfo(app) {
  const ings = [...app.data.ingMap.values()].filter((i) => !i.notCounted && !i.staple);
  const idx = app.index();
  const missing = ings.filter((i) => !idx.offersFor(i.id).length).map((i) => i.name);
  return { total: ings.length, withPrice: ings.length - missing.length, missing };
}

function download(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function readFile(el) {
  const f = el.files?.[0];
  el.value = '';
  if (!f) return null;
  return f.text();
}

import { ACTIONS_CHANGE } from './forms.js';
ACTIONS_CHANGE.importPrices = async (app, el) => {
  try {
    const text = await readFile(el);
    if (!text) return;
    const db = normalizePriceDb(JSON.parse(text));
    if (!db.offers.length) throw new Error('В файле нет цен');
    const chk = checkBase(db, { prev: app.prices(), requiredKeys: requiredProductKeys(app.data.recipes, app.data.ingMap), today: app.today });
    if (!chk.ok && !(await app.confirm(`В файле есть проблемы: ${chk.critical.join('; ')}. Всё равно использовать эту базу?`, 'Использовать', true))) return;
    app.setImportedPrices(db, { keepPrev: true });
    app.render();
    app.toast(`Загружено ${db.offers.length} цен (${db.generatedAt ? fullDate(db.generatedAt) : 'дата неизвестна'})`);
  } catch (e) { app.toast('Не удалось импортировать: ' + e.message); }
};
ACTIONS_CHANGE.importData = async (app, el) => {
  try {
    const text = await readFile(el);
    if (!text) return;
    const { state, importedPrices } = parseImport(text);
    if (!(await app.confirm('Заменить текущие данные данными из файла? Текущие данные будут сохранены — их можно вернуть в этом же разделе.', 'Заменить'))) return;
    try { localStorage.setItem(PRE_IMPORT_KEY, exportJson(app.state, app.importedPrices)); } catch { /* нет места — импорт всё равно возможен */ }
    app.state = state;
    app.store.save(state);
    // База цен из файла применяется, только если она новее уже загруженной на этом устройстве.
    if (importedPrices) app.setImportedPrices(newerBase(normalizePriceDb(importedPrices), app.importedPrices));
    else app.invalidate();
    app.render();
    app.toast('Данные импортированы');
  } catch (e) { app.toast('Не удалось импортировать: ' + e.message); }
};

const PRE_IMPORT_KEY = 'foodplanner:before-import';
function hasPreImport() { try { return !!localStorage.getItem(PRE_IMPORT_KEY); } catch { return false; } }
function preImportDate() {
  try { const d = JSON.parse(localStorage.getItem(PRE_IMPORT_KEY)).exportedAt; return d ? new Date(d).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''; } catch { return ''; }
}

export const actions = {
  async restorePreImport(app) {
    const text = localStorage.getItem(PRE_IMPORT_KEY);
    if (!text) return;
    if (!(await app.confirm('Вернуть данные, которые были до последнего импорта? Текущие данные будут заменены.', 'Вернуть'))) return;
    try {
      const { state, importedPrices } = parseImport(text);
      app.state = state;
      app.store.save(state);
      app.setImportedPrices(importedPrices ? normalizePriceDb(importedPrices) : null);
      localStorage.removeItem(PRE_IMPORT_KEY);
      app.render();
      app.toast('Данные до импорта восстановлены');
    } catch (e) { app.toast('Не удалось восстановить: ' + e.message); }
  },
  revertPrices(app) { app.setImportedPrices(null); app.render(); app.toast('Используется встроенная база цен'); },
  exportData(app) {
    const withPrices = document.getElementById('expPrices') ? document.getElementById('expPrices').checked : true;
    download(`foodplanner-${app.today}.json`, exportJson(app.state, withPrices ? app.prices() : null));
    app.toast('Файл сохранён');
  },
  checkPrices(app) { app.checkPrices().catch((e) => app.toast('Не удалось проверить: ' + e.message)); },
  applyPriceUpdate(app) { app.applyPriceUpdate().catch((e) => app.toast('Не удалось загрузить: ' + e.message)); },
  dismissPriceChange(app) { app.commit((s) => { if (s.priceUpdate.change) s.priceUpdate.change.dismissed = true; }); },
  async revertPrevPrices(app) {
    const prev = app.store.loadPrices(PRICES_PREV_KEY);
    if (!prev) return;
    if (!(await app.confirm(`Вернуть предыдущую базу цен (от ${fullDate(prev.generatedAt)})? Меню не изменится.`, 'Вернуть'))) return;
    try {
      const db = normalizePriceDb(prev);
      app.store.savePrices(null, PRICES_PREV_KEY);
      app.setImportedPrices(db);
      if (app.prices() !== db) app.toast('Встроенная база новее — используется она');
      app.render();
      app.toast('Возвращена предыдущая база цен');
    } catch (e) { app.toast('Не удалось вернуть: ' + e.message); }
  },
  saveChannel(app) {
    const f = document.getElementById('chForm');
    if (!f) return;
    const kind = f.kind.value === 'github' ? 'github' : 'builtin';
    const repo = f.repo.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    if (kind === 'github' && !/^[\w.-]+\/[\w.-]+$/.test(repo)) { app.toast('Укажите репозиторий в виде владелец/название'); return; }
    if (f.token.value.trim()) app.store.setToken(f.token.value.trim());
    app.commit((s) => { s.priceChannel = { kind, repo, branch: f.branch.value.trim() || 'main' }; });
    app.toast('Источник обновлений сохранён');
  },
  clearToken(app) { app.store.setToken(''); app.render(); app.toast('Ключ доступа удалён с устройства'); },
  async resetData(app) {
    if (!(await app.confirm('Удалить все настройки, меню, оценки, запасы и свои цены на этом устройстве? Это нельзя отменить — сначала сделайте экспорт, если данные нужны.', 'Удалить всё', true))) return;
    app.store.reset();
    app.state = app.store.load();
    app.importedPrices = null;
    app.invalidate();
    app.go('#/setup');
    app.toast('Данные удалены');
  },
};
