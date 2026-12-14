// Проверка собранного сайта перед публикацией (GitHub Pages или любой статический хостинг, в том числе не в корне домена).
// Запуск: node app/tools/check_site.mjs ПАПКА_САЙТА [--allow-prices]
// Проверяет: относительные пути, манифест и иконки, файлы офлайн-кэша, рецепты, отсутствие лишних и закрытых файлов.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || '_site');
const allowPrices = process.argv.includes('--allow-prices') || existsSync(path.join(dir, 'data/prices.json'));
const errors = [], notes = [];
const rd = (f) => readFileSync(path.join(dir, f), 'utf8');
const has = (f) => existsSync(path.join(dir, f));

function walk(d, out = []) {
  for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p, out); else out.push(path.relative(dir, p)); }
  return out;
}
const files = walk(dir);

// 1. Обязательные файлы
for (const f of ['index.html', 'manifest.webmanifest', 'sw.js', 'css/app.css', 'js/main.js', 'data/ingredients.json', 'data/recipes/index.json', 'data/stores.json']) {
  if (!has(f)) errors.push(`нет файла ${f}`);
}
// 2. Абсолютные пути (ломаются, если сайт не в корне домена: https://логин.github.io/foodplanner/)
const rooted = /(?:src|href)=["']\/(?!\/)|url\(\s*["']?\/(?!\/)|(?:import|from)\s*\(?\s*["']\/(?!\/)|fetch\(\s*["']\/(?!\/)|register\(\s*["']\/(?!\/)/;
for (const f of files.filter((x) => /\.(html|css|js|webmanifest)$/.test(x))) {
  rd(f).split('\n').forEach((line, i) => { if (rooted.test(line)) errors.push(`${f}:${i + 1}: путь от корня домена: ${line.trim().slice(0, 100)}`); });
}
// 3. Манифест
let man = null;
try { man = JSON.parse(rd('manifest.webmanifest')); } catch (e) { errors.push('манифест не читается: ' + e.message); }
if (man) {
  for (const k of ['start_url', 'scope']) if (!man[k] || man[k].startsWith('/') || /^https?:/.test(man[k])) errors.push(`манифест: ${k} должен быть относительным («./»), сейчас «${man[k]}»`);
  if (man.display !== 'standalone') errors.push('манифест: display должен быть standalone');
  for (const ic of man.icons || []) if (!has(ic.src)) errors.push(`манифест: нет иконки ${ic.src}`);
  if (!(man.icons || []).some((i) => i.sizes === '512x512')) errors.push('манифест: нужна иконка 512×512');
}
const html = has('index.html') ? rd('index.html') : '';
const touch = html.match(/rel="apple-touch-icon"\s+href="([^"]+)"/)?.[1];
if (!touch || !has(touch)) errors.push('нет иконки для главного экрана iPhone (apple-touch-icon)');
if (!/apple-mobile-web-app-capable/.test(html)) errors.push('нет meta apple-mobile-web-app-capable');
if (!/register\(\s*['"]sw\.js['"]/.test(has('js/main.js') ? rd('js/main.js') : '')) errors.push('service worker должен регистрироваться относительным путём sw.js');
// 4. Офлайн-кэш: все файлы оболочки на месте; база цен — необязательна
const sw = has('sw.js') ? rd('sw.js') : '';
const shell = [...(sw.match(/const SHELL = \[([\s\S]*?)\];/)?.[1] || '').matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((x) => x !== './');
if (!shell.length) errors.push('sw.js: не найден список SHELL');
for (const f of shell) if (!has(f)) errors.push(`офлайн-кэш: нет файла ${f}`);
if (shell.includes('data/prices.json')) errors.push('sw.js: база цен не должна быть обязательной в SHELL');
for (const f of files.filter((x) => /^js\/.*\.js$/.test(x))) if (!shell.includes(f)) errors.push(`офлайн-кэш: ${f} не кэшируется`);
try {
  const idx = JSON.parse(rd('data/recipes/index.json'));
  let n = 0;
  for (const f of idx.files) { if (!has('data/recipes/' + f)) errors.push(`нет файла рецептов ${f}`); else n += JSON.parse(rd('data/recipes/' + f)).length; }
  notes.push(`рецептов: ${n}`);
} catch (e) { errors.push('рецепты: ' + e.message); }
// 5. Лишние и закрытые файлы
const allowedTop = /^(index\.html|manifest\.webmanifest|sw\.js|\.nojekyll|css\/|js\/|icons\/|data\/)/;
for (const f of files) {
  if (!allowedTop.test(f)) errors.push(`лишний файл на сайте: ${f}`);
  if (/(^|\/)(\.DS_Store|\.env|.*\.pem|.*\.key|.*\.md|.*\.py|.*\.command|.*\.test\.mjs)$/.test(f)) errors.push(`файл не для публикации: ${f}`);
  if (/^data\/(prices|prices-meta)\.json$/.test(f) && !allowPrices) errors.push(`база цен на сайте без разрешения: ${f}`);
  if (/prices\.prev\.json|update-report\.md|photos\/inbox\//.test(f)) errors.push(`служебный файл: ${f}`);
}
const secret = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16})/;
for (const f of files.filter((x) => /\.(html|css|js|json|webmanifest)$/.test(x))) {
  if (secret.test(rd(f))) errors.push(`похоже на ключ доступа или персональную ссылку: ${f}`);
}
notes.push(`файлов: ${files.length}`, `база цен: ${has('data/prices.json') ? 'включена' : 'не включена'}`);
console.log(notes.join('; '));
if (errors.length) { console.error('ОШИБКИ:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log('Сайт готов к публикации: пути относительные, манифест и иконки на месте, офлайн-кэш полный.');
