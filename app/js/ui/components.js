// Общие элементы интерфейса: фото блюда, карточки, блок бюджета, сведения о ценах.
import { CATEGORIES, MEALS, DIFFICULTY } from '../core/constants.js';
import { freshness } from '../core/pricing.js';
import { esc, icon, money, fullDate, plural } from './util.js';

/** Векторная иконка категории блюда (тот же контурный стиль, что и остальные иконки). */
export function dishIcon(r, cls = '') {
  return icon((CATEGORIES[r.category] || CATEGORIES.snack).ic, cls);
}

/** Иконка приёма пищи. */
export function mealIcon(m, cls = 'meal-ic') { return icon(MEALS[m].ic, cls); }

/**
 * Изображение блюда. По умолчанию — иконка категории на мягком цветном фоне.
 * Если для рецепта в data/photos/manifest.json есть изображение, оно автоматически ложится поверх иконки
 * во всех разделах (меню, главная, каталог, рецепт, «Мои вкусы», выбор любимых блюд).
 * Если файл изображения не загрузится, снова видна иконка (см. обработчик ошибок в main.js).
 */
export function photo(r, size = '') {
  const p = r.photo;
  const c = CATEGORIES[r.category] || { hue: 30 };
  const art = `<span class="dish-art" aria-hidden="true">${dishIcon(r, 'dish-ic')}</span>`;
  if (p && p.src && !p.placeholder) {
    const src = (size === 'xs' || size === 'sm' || size === 'md') && p.thumb ? p.thumb : p.src;
    const credit = size === 'lg' ? `<figcaption>${p.kind === 'generated' ? 'Иллюстрация' : 'Фото'}: ${esc(p.author || 'автор не указан')} · ${esc(p.license)}${p.sourceUrl ? ` · <a href="${esc(p.sourceUrl)}" target="_blank" rel="noopener">источник</a>` : ''}</figcaption>` : '';
    return `<figure class="photo has-img ${size}" style="--h:${c.hue}">${art}<img src="${esc(src)}" alt="${esc(r.name)}" loading="lazy" decoding="async">${credit}</figure>`;
  }
  return `<div class="photo ph ${size}" style="--h:${c.hue}" role="img" aria-label="${esc(r.name)}">${art}</div>`;
}

export function difficultyBadge(r) {
  return `<span class="diff d${r.difficulty}">${DIFFICULTY[r.difficulty] || ''}</span>`;
}

export function metaChips(r, { full = false } = {}) {
  return `<span class="meta" title="Активное время / общее время">${icon('clock')}${r.time.active} мин${r.time.total > r.time.active ? ` <span class="muted">· всего ${r.time.total}</span>` : ''}</span>
    <span class="meta" title="Количество ингредиентов">${icon('basket')}${r.ingredientCount}${full ? ' ингр.' : ''}</span>
    ${difficultyBadge(r)}`;
}

/** Цена порции — только если известны цены всех продуктов. */
export function portionPrice(app, r) {
  if (!app.prices()) return '';
  const c = app.recipeCost(r);
  return c.complete ? `<span class="price-tag">≈ ${money(c.perPortion)} <small>/ порция</small></span>`
    : `<span class="price-tag none" title="Нет цены у части продуктов — сумма неполная">от ${money(c.perPortion)} <small>/ порция</small></span>`;
}

export function recipeTile(app, r, { reasons = null } = {}) {
  const fav = app.state.prefs.favorites.includes(r.id);
  const rating = app.state.prefs.ratings[r.id];
  return `<div class="tile card">
    <a class="tile-link" href="#/recipe/${r.id}">
    ${photo(r, 'sm')}
    <div class="tile-body">
      <div class="tile-cat">${CATEGORIES[r.category].name}${rating === 'like' ? ' · <span class="liked">нравится</span>' : ''}</div>
      <div class="tile-name">${esc(r.name)}</div>
      <div class="tile-meta">${metaChips(r)}</div>
      <div class="tile-foot">${portionPrice(app, r)}</div>
      ${reasons && reasons.length ? `<div class="tile-warn">${esc(reasons[0])}${reasons.length > 1 ? ` и ещё ${reasons.length - 1}` : ''}</div>` : ''}
    </div></a>
    <button class="fav-btn ${fav ? 'on' : ''}" data-action="favToggle" data-id="${r.id}" aria-pressed="${fav}" aria-label="${fav ? 'Убрать из избранного' : 'В избранное'}">${icon('star')}</button>
  </div>`;
}

/** Значок магазина: стилизованная буква в цветах сети или логотип из data/stores.json. */
export function storeBadge(app, name, size = '') {
  const s = app.store_(name);
  if (s.logo) return `<span class="store-badge ${size} logo"${s.logoBg ? ` style="background:${esc(s.logoBg)}"` : ''} aria-hidden="true"><img src="${esc(s.logo)}" alt=""></span>`;
  return `<span class="store-badge ${size}" style="--sb:${esc(s.bg)};--sc:${esc(s.color)};--sa:${esc(s.accent || s.bg)}" aria-hidden="true">${esc(s.mark)}</span>`;
}

/** Сведения об источнике и свежести цен. */
export function priceInfo(app, { compact = false } = {}) {
  const db = app.prices();
  if (!db) return `<div class="note warn">${icon('warn')}<div>База цен не загружена${app.data.priceError && !/404/.test(app.data.priceError) ? `: ${esc(app.data.priceError)}` : ''}. Стоимость не рассчитывается.
    <a href="#/settings">Загрузить базу цен</a> или <a href="#/missing">ввести цены вручную</a>.</div></div>`;
  const meta = app.index().meta;
  const f = freshness(meta.latestDate, app.today);
  const cls = f.level === 'fresh' ? 'ok' : 'warn';
  // Подпись источника со ссылкой — на каждом экране с ценами (условие использования данных Шопоклика).
  const attr = `<a href="${esc(db.sourceUrl || 'https://shopoclick.ru')}" target="_blank" rel="noopener">${esc(db.attribution || 'Цены: Шопоклик')}</a>`;
  if (compact) {
    return `<div class="price-src ${cls}">${f.level !== 'fresh' ? icon('warn') : ''}<span>${attr}, ${meta.latestDate ? fullDate(meta.latestDate) : 'дата неизвестна'}${f.level !== 'fresh' ? ` — ${esc(f.label)}` : ''}</span></div>`;
  }
  return `<div class="note ${cls}">
    ${f.level !== 'fresh' ? icon('warn') : ''}
    <div><b>${attr}</b> · ${esc(db.source)}${app.activeIsImported() ? ' (загружена на этом устройстве)' : ''}<br>
    Цены на дату: ${meta.latestDate ? fullDate(meta.latestDate) : 'неизвестно'} (${esc(f.label)})
    ${f.level === 'stale' ? '<br>Цены могли измениться — проверьте обновление базы.' : ''}
    ${f.level === 'very_stale' ? '<br><b>Цены сильно устарели.</b> Суммы ориентировочные.' : ''}</div></div>`;
}

/** Предупреждения об обновлении цен: есть новая база; после обновления изменилась стоимость меню. */
export function priceUpdateNotes(app) {
  const out = [];
  const av = app.priceUpdateAvailable;
  if (av) {
    out.push(`<div class="note info price-upd">${icon('refresh')}<div><b>Доступна новая база цен</b> от ${fullDate(av.generatedAt)}${av.offers ? ` · ${av.offers} цен` : ''}.
      Меню не изменится — пересчитается только стоимость.
      <div class="row gap mt-s"><button class="btn small primary" data-action="applyPriceUpdate">Обновить цены</button></div></div></div>`);
  }
  const ch = app.state.priceUpdate?.change;
  if (ch && !ch.dismissed && app.state.plan) {
    const d = Math.round(ch.to - ch.from);
    const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
    const unk = ch.toUnknown !== ch.fromUnknown ? ` Продуктов без цены: было ${ch.fromUnknown}, стало ${ch.toUnknown}.` : '';
    out.push(`<div class="note ${d > 0 ? 'warn' : 'ok'} price-change">${icon(d > 0 ? 'warn' : 'check')}<div><b>Цены обновлены</b> (база от ${fullDate(ch.baseDate)}).
      Стоимость текущего меню по известным ценам: было ${money(ch.from)}, стало <b>${money(ch.to)}</b> (${sign}${money(Math.abs(d))}).${unk}
      Блюда в меню остались прежними.
      <div class="row gap mt-s"><button class="btn small ghost" data-action="dismissPriceChange">Понятно</button></div></div></div>`);
  }
  return out.join('');
}

/** Сумма с учётом неизвестных цен: «от 4 600 ₽», если часть цен не определена. */
export function costText(known, unknownN) { return `${unknownN ? 'от ' : ''}${money(known)}`; }

/** Ссылка «Уточнить N цен»: по нажатию — объяснение и список продуктов без цены. */
export function refineLink(n, cls = 'link-btn') {
  if (!n) return '';
  return `<button class="${cls}" data-action="unknownOpen">Уточнить ${n} ${plural(n, 'цену', 'цены', 'цен')}</button>`;
}

/**
 * Одна строка о состоянии базы цен — вверху экранов, где есть цены. Подробности — по нажатию.
 * Подпись источника со ссылкой остаётся на экране (условие использования данных Шопоклика).
 */
export function priceStatus(app) {
  const db = app.prices();
  if (!db) {
    return `<div class="pstat info">${icon('tag')}<span class="pstat-t">Цены не загружены — стоимость не считается</span>
      <button class="link-btn" data-action="priceInfoOpen">Загрузить</button></div>`;
  }
  const meta = app.index().meta;
  const f = freshness(meta.latestDate, app.today);
  const old = f.level === 'stale' || f.level === 'very_stale';
  const attr = `<a href="${esc(db.sourceUrl || 'https://shopoclick.ru')}" target="_blank" rel="noopener">${esc(db.attribution || 'Цены: Шопоклик')}</a>`;
  return `<div class="pstat ${old ? 'warn' : ''}">${old ? icon('clock') : icon('tag')}<span class="pstat-t">${attr}, ${meta.latestDate ? `на ${dayMonthShort(meta.latestDate)}` : 'дата неизвестна'}${old ? ` · ${f.days} дн. назад` : ''}</span>
    <button class="icon-btn xs" data-action="priceInfoOpen" aria-label="О ценах">${icon('info')}</button></div>`;
}

function dayMonthShort(iso) { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${d} ${['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][m - 1]}`; }

/** Карточка стоимости: сумма покупок и (если задан) бюджет. Подробный расчёт — в раскрывающемся блоке экрана. */
export function budgetCard(app) {
  const st = app.state;
  const s = st.settings;
  const daysTxt = `${s.period.days} ${plural(s.period.days, 'день', 'дня', 'дней')}`;
  if (!st.plan) {
    return `<div class="budget card hero-card">
      <div class="hero-kicker">Покупки на ${daysTxt}${s.budget ? ` · бюджет ${money(s.budget)}` : ''}</div>
      <p>Меню ещё не составлено.</p>
      <button class="btn primary" data-action="generate">Составить меню</button></div>`;
  }
  const list = app.shoppingList();
  const known = list.knownTotal;
  const budget = s.budget;
  const unknownN = list.unknown.length;
  const pct = budget ? Math.min(100, Math.round(known / budget * 100)) : 0;
  let status = '', cls = 'ok';
  if (budget && known > budget) {
    status = `Дороже бюджета на ${money(known - budget)}`;
    cls = 'over';
  } else if (budget && unknownN) {
    status = 'Уложимся ли в бюджет — станет ясно, когда будут все цены';
    cls = 'unknown';
  } else if (budget) {
    status = `В бюджете, остаётся ${money(budget - known)}`;
  }
  return `<div class="budget card hero-card compact ${cls}">
    <div class="hero-kicker">Покупки на ${daysTxt}</div>
    <div class="hero-line"><div class="hero-sum">${costText(known, unknownN)}${budget ? `<small> из ${money(budget)}</small>` : ''}</div>
      <a class="hero-go" href="#/shopping" aria-label="Список покупок">${icon('cart')}</a></div>
    ${budget ? `<div class="bar"><span style="width:${pct}%"></span></div>` : ''}
    ${status || unknownN ? `<p class="status">${esc(status)}${status && unknownN ? ' · ' : ''}${refineLink(unknownN, 'link-btn on-hero')}</p>` : ''}
  </div>`;
}

/** Подробности стоимости: съедим / останется, бюджет в день. */
export function costDetails(app) {
  const st = app.state;
  if (!st.plan) return '';
  const list = app.shoppingList();
  const known = list.knownTotal, consumed = list.consumedTotal, unknownN = list.unknown.length;
  const s = st.settings;
  const people = s.adults + s.children;
  return `<details class="card more-card" data-keep="cost-more" ${app.ui.open?.has('cost-more') ? 'open' : ''}>
    <summary>Подробнее о стоимости ${icon('chevron', 'chev')}</summary>
    <div class="cost-split">
      <div><span>Уйдёт в блюда</span><b>${costText(consumed, unknownN)}</b></div>
      <div><span>Останется в упаковках</span><b>${money(Math.max(0, known - consumed))}</b></div>
    </div>
    <p class="hint">Покупаем целыми упаковками, поэтому часть продуктов останется на потом.
      ${people ? `В день — ${costText(known / s.period.days, unknownN)}, на человека — ${costText(known / s.period.days / people, unknownN)}.` : ''}
      ${unknownN ? ` Сумма неполная: у ${unknownN} ${plural(unknownN, 'продукта', 'продуктов', 'продуктов')} нет цены.` : ''}</p>
  </details>`;
}

export function mealLabel(m) { return `${mealIcon(m)} ${MEALS[m].name}`; }

export function empty(title, text, btn = '') {
  return `<div class="empty card"><div class="empty-ic">${icon('plate')}</div><h3>${esc(title)}</h3><p class="muted">${esc(text)}</p>${btn}</div>`;
}

export function backHeader(title, href, extra = '') {
  return `<header class="page-head with-back"><a class="icon-btn" href="${href}" aria-label="Назад">${icon('back')}</a><h1>${esc(title)}</h1>${extra}</header>`;
}
