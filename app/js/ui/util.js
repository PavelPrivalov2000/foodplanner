// Мелкие помощники интерфейса: экранирование, форматирование, иконки.

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const rub0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const rub2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

export function money(x, precise = false) {
  if (x === null || x === undefined || Number.isNaN(x)) return '—';
  return (precise ? rub2 : rub0).format(x) + ' ₽';
}

export function qty(v, unit) {
  if (v === null || v === undefined) return '—';
  if (unit === 'g') return v >= 1000 ? num1.format(v / 1000) + ' кг' : Math.round(v) + ' г';
  if (unit === 'ml') return v >= 1000 ? num1.format(v / 1000) + ' л' : Math.round(v) + ' мл';
  if (unit === 'pcs') return num1.format(Math.round(v * 10) / 10) + ' шт';
  return num1.format(v) + ' ' + (unit || '');
}

export function unitName(u) { return { g: 'г', ml: 'мл', pcs: 'шт' }[u] || u; }

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const WD_FULL = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function d(iso) { return new Date(iso.slice(0, 10) + 'T12:00:00'); }
export function weekday(iso, full = false) { return (full ? WD_FULL : WD)[d(iso).getDay()]; }
export function dayMonth(iso) { const x = d(iso); return `${x.getDate()} ${MON[x.getMonth()]}`; }
export function fullDate(iso) { const x = d(iso); return `${x.getDate()} ${MON[x.getMonth()]} ${x.getFullYear()}`; }
export function dayNum(iso) { return d(iso).getDate(); }

export function localToday() {
  const x = new Date();
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function uid(prefix = 'id') { return prefix + Math.random().toString(36).slice(2, 9); }

const P = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9a1 1 0 0 0 1 1H10v-5h4v5h3.5a1 1 0 0 0 1-1v-9"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  book: '<path d="M5 4.5h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>',
  cart: '<path d="M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.2"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  more: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
  star: '<path d="m12 3.8 2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5 2.7 1-5.6-4-3.9 5.5-.8z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  swap: '<path d="M7 4 3.5 7.5 7 11"/><path d="M3.5 7.5H17"/><path d="m17 13 3.5 3.5L17 20"/><path d="M20.5 16.5H7"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.1"/>',
  tack: '<path d="M9 3.5h6l-1 5 3.5 3.5v1.5h-11V12L10 8.5z"/><path d="M12 13.5V20.5"/>',
  minus: '<path d="M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pan: '<path d="M3 12h13a0 0 0 0 1 0 0 6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z"/><path d="M16 12h5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  box: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>',
  scale: '<path d="M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z"/>',
  taste: '<path d="M7 3v8a3 3 0 0 0 6 0V3M10 3v18"/><path d="M17 3c-1.7 0-3 2.5-3 6s1.3 4 3 4v8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  basket: '<path d="M4 10h16l-1.5 9a1.5 1.5 0 0 1-1.5 1.2H7a1.5 1.5 0 0 1-1.5-1.2z"/><path d="M8.5 10 12 4l3.5 6"/>',
  users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.5"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5"/>',
  store: '<path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v8h13v-8M10 20v-4.5h4V20"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.7-4.3L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.7 4.3L20 16"/><path d="M20 20.5V16h-4.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/>',
  warn: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.2"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 13.5l5-5 5 5M5 4h14"/>',
  // ── Категории блюд (вместо фото и эмодзи; тот же контурный стиль 24×24) ──
  c_breakfast: '<path d="M6 20v-8.4A4 4 0 0 1 4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4 4 4 0 0 1-2 3.6V20z"/><rect x="9.3" y="11.5" width="5.4" height="4.5" rx="1.2"/>',
  c_porridge: '<path d="M3.5 11.5h17a8.5 8 0 0 1-17 0z"/><path d="M9 20.5h6"/><path d="m13.5 11.5 5-7"/><path d="M8 8.5c0-1.4 1.2-1.8 1.2-3.3"/>',
  c_soup: '<path d="M5 10h14v5.5a4.5 4.5 0 0 1-4.5 4.5h-5A4.5 4.5 0 0 1 5 15.5z"/><path d="M5 12.5H3M19 12.5h2"/><path d="M9.5 7c0-1.4 1.2-1.8 1.2-3.2M13.8 7c0-1.4 1.2-1.8 1.2-3.2"/>',
  c_meat: '<path d="M7.6 5.6c3.2-2.2 9.3-2.2 11.3 1.4 2 3.5-.5 8.9-4.7 10.9-4.2 2-9.6 2.2-10.7-1.6-.8-2.8 1.2-3.7 1.9-5.4.7-1.7-.8-3.1 2.2-5.3z"/><circle cx="14.2" cy="10.6" r="2.1"/>',
  c_chicken: '<path d="M11.9 15.3A5.6 5.6 0 1 1 15.3 11.9l1.9 1.9M11.9 15.3l1.9 1.9"/><path d="M17.2 13.8a1.7 1.7 0 1 1 1.6 2.9 1.7 1.7 0 1 1-2.1 2.1 1.7 1.7 0 1 1-2.9-1.6"/>',
  c_fish: '<path d="M2.8 12c3.2-4.6 9.4-6 13.8-2.3L20.5 7v10l-3.9-2.7C12.2 18 6 16.6 2.8 12z"/><path d="M7.6 11h.01"/>',
  c_side: '<path d="M12 9.5V21"/><path d="M12 9.5c-1.5-1.1-1.5-4.4 0-6 1.5 1.6 1.5 4.9 0 6z"/><path d="M12 13.5c-3 0-4.6-1.8-4.6-4.1 3 0 4.6 1.8 4.6 4.1zM12 13.5c3 0 4.6-1.8 4.6-4.1-3 0-4.6 1.8-4.6 4.1z"/><path d="M12 17.8c-3 0-4.6-1.8-4.6-4.1 3 0 4.6 1.8 4.6 4.1zM12 17.8c3 0 4.6-1.8 4.6-4.1-3 0-4.6 1.8-4.6 4.1z"/>',
  c_potato: '<path d="M6.4 7.2c2.6-3 8.7-3.4 11.4-.4 2.6 2.9 2.1 8.3-1.1 10.9-3.3 2.6-9.1 2.4-11.3-.7C3.6 14.6 4.1 10 6.4 7.2z"/><path d="M9.4 9.4h.01M14.3 10.6h.01M11.2 14.6h.01M15.6 14.2h.01"/>',
  c_veg: '<path d="M15.6 8.4c-1.6-1.6-4.2-1.3-5.7.3L4.3 18.7c-.5.6.3 1.4.9.9l10-5.6c1.6-1.5 2-4 .4-5.6z"/><path d="M15.6 8.4 19 5M15.4 8.6c-.3-1.7-.1-3.4 1-4.6M15.6 8.4c1.7.3 3.4.1 4.6-1"/><path d="m9.5 11.5 1.4 1.4M7 15l1.2 1.2"/>',
  c_pasta: '<path d="M12 8.5V21"/><path d="M9.5 3v3.5a2.5 2.5 0 0 0 5 0V3M12 3v3"/><path d="M7.5 12.3c1.3-1.2 7.7-1.2 9 0 1.2 1.1-9.6 1.9-9 3.3.6 1.5 7.6 1.4 9 .1"/>',
  c_salad: '<path d="M3.5 12.5h17a8.5 7.5 0 0 1-17 0z"/><path d="M8.2 12.5c-1.6-2.2-1-5.3 1.4-6.4 1.3 2.2.9 4.9-1.4 6.4z"/><path d="M12.8 12.5c-.4-3.1 1.4-5.6 4.3-6 .4 2.9-1.2 5.1-4.3 6z"/><path d="M12 9.3V6"/>',
  c_eggs: '<path d="M8 5.4c2.6-2 6.6-1.3 7.6 1.4 3.5.2 5.5 3.6 4.2 6.7-.9 2.2-.4 4.6-2.9 5.8-2.6 1.2-4.8-.6-7.4.1-3 .8-6-1.3-6-4.2 0-2.2 1.4-3 1.5-4.9.1-2 1.3-3.5 3-4.9z"/><circle cx="12" cy="12" r="2.8"/>',
  c_cottage: '<path d="M3.5 10.5 15 5.5l5.5 5v8h-17z"/><path d="M3.5 10.5h17"/><circle cx="8.3" cy="14.6" r="1.3"/><circle cx="14.6" cy="15.3" r="1"/><path d="M16.8 12.9h.01"/>',
  c_snack: '<path d="M12 7.6c-1.8-1.3-5.5-1.5-7 1.5-1.6 3.2-.2 8.6 2.4 10.5 1.5 1.1 3 .4 4.6.4s3.1.7 4.6-.4c2.6-1.9 4-7.3 2.4-10.5-1.5-3-5.2-2.8-7-1.5z"/><path d="M12 7.6c0-1.9.7-3.2 1.9-4"/>',
  // ── Приёмы пищи и разделы настроек ──
  m_breakfast: '<path d="M3.5 18.5h17M7 18.5a5 5 0 0 1 10 0"/><path d="M12 10V7.5M6.6 12.6 4.9 11M17.4 12.6l1.7-1.6"/>',
  m_lunch: '<path d="M3.5 11.5h17a8.5 8 0 0 1-17 0z"/><path d="M9 20.5h6"/><path d="M9.5 8c0-1.4 1.2-1.8 1.2-3.2M13.5 8c0-1.4 1.2-1.8 1.2-3.2"/>',
  m_dinner: '<path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.3 6.3 0 0 0 10.1 10.1z"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  wallet: '<path d="M17 7V5.6A1.6 1.6 0 0 0 15.4 4H6a2.5 2.5 0 0 0-2.5 2.5v11A2.5 2.5 0 0 0 6 20h12.5a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H6"/><path d="M16.5 13.5h.01"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  chef: '<path d="M7 14.5a4 4 0 0 1-.7-7.9 5.8 5.8 0 0 1 11.4 0 4 4 0 0 1-.7 7.9V19.5H7z"/><path d="M7 16.5h10"/>',
  plug: '<path d="M9 3v4M15 3v4"/><path d="M6.5 7h11v3a5.5 5.5 0 0 1-11 0z"/><path d="M12 15.5V21"/>',
  jar: '<rect x="4" y="9.5" width="16" height="10" rx="2.5"/><path d="M3 9.5h18M9.5 6.5h5"/><path d="M8 14.5h8"/>',
  tag: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.6 6.6a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.3"/>',
  thumbdown: '<path d="M16.5 13.5V4"/><path d="M16.5 13.5 13 20.5a2 2 0 0 1-2-2.2l.5-3.8H6.3a2 2 0 0 1-2-2.3l1-6.3A2 2 0 0 1 7.3 4h12.2v9.5z"/>',
  gauge: '<path d="M4 17.5a8 8 0 1 1 16 0"/><path d="m12 17.5 4.2-5"/>',
  skip: '<path d="M6 5.5 15 12l-9 6.5z"/><path d="M18 5.5v13"/>',
  plate: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}
