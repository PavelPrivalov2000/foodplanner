// Точечное обновление экрана: новая разметка сравнивается с текущей, и меняются только отличающиеся
// узлы. Элементы, которые не изменились, остаются теми же объектами DOM — поэтому не сбрасываются
// прокрутка вложенных областей, фокус, раскрытые блоки и анимации, а страница не «дёргается».
// Элементы списков сопоставляются по ключу data-k (если он задан), иначе — по порядку.

const isInput = (el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';

export function morph(target, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  morphChildren(target, tpl.content);
}

function keyOf(n) { return n.nodeType === 1 ? (n.getAttribute('data-k') || (n.id ? '#' + n.id : null)) : null; }

function same(a, b) {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== 1) return true;
  if (a.tagName !== b.tagName) return false;
  const ka = keyOf(a), kb = keyOf(b);
  return ka === kb;
}

function morphChildren(from, to) {
  const keyed = new Map();
  for (let c = from.firstChild; c; c = c.nextSibling) { const k = keyOf(c); if (k) keyed.set(k, c); }
  let cur = from.firstChild;
  let next = to.firstChild;
  while (next) {
    const nn = next.nextSibling;
    const k = keyOf(next);
    let match = null;
    if (k && keyed.has(k)) {
      match = keyed.get(k);
      keyed.delete(k);
    } else if (cur && !keyOf(cur) && same(cur, next)) {
      match = cur;
    }
    if (match) {
      if (match !== cur) from.insertBefore(match, cur);
      else cur = cur.nextSibling;
      morphNode(match, next);
    } else {
      from.insertBefore(next, cur); // новый узел переносится из шаблона как есть
    }
    next = nn;
  }
  // всё, что осталось после последнего совпадения, — лишнее
  while (cur) { const n = cur.nextSibling; from.removeChild(cur); cur = n; }
  for (const el of keyed.values()) if (el.parentNode === from) from.removeChild(el);
}

function morphNode(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  const oldValue = a.getAttribute('value');
  syncAttrs(a, b);
  if (isInput(a)) { syncValue(a, b, oldValue); if (a.tagName !== 'SELECT') return; }
  morphChildren(a, b);
  if (a.tagName === 'SELECT') syncSelect(a);
}

function syncAttrs(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
}

function syncValue(a, b, oldValue) {
  // Флажки и переключатели всегда показывают сохранённое состояние.
  if (a.type === 'checkbox' || a.type === 'radio') { a.checked = b.hasAttribute('checked'); return; }
  if (a.type === 'file' || a.tagName === 'SELECT') return;
  if (a === document.activeElement) return; // не мешаем вводу
  // Текст, который человек ввёл, но ещё не сохранил, не стираем: значение меняется, только если оно изменилось в данных.
  const v = a.tagName === 'TEXTAREA' ? b.textContent : (b.getAttribute('value') ?? '');
  if (a.tagName === 'TEXTAREA' ? a.defaultValue !== v : oldValue !== b.getAttribute('value')) a.value = v;
}

function syncSelect(sel) {
  const opt = [...sel.options].find((o) => o.hasAttribute('selected'));
  if (opt && !opt.selected && sel !== document.activeElement) opt.selected = true;
}
