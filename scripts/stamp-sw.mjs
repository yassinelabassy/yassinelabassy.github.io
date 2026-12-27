// بعد البيلد: نحط أسماء ملفات الحزمة جوّه الـservice worker عشان يشتغل بدون نت من أول مرة
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const swPath = path.join(dist, 'sw.js');
const assetsDir = path.join(dist, 'assets');
const files = fs.readdirSync(assetsDir).filter((f) => /\.(js|css|woff2|png|webp)$/.test(f)).map((f) => `/assets/${f}`);
const extra = fs.existsSync(path.join(dist, 'icons')) ? fs.readdirSync(path.join(dist, 'icons')).filter((f) => f.endsWith('.png')).map((f) => `/icons/${f}`) : [];
const list = [...new Set([...files, ...extra])];
let sw = fs.readFileSync(swPath, 'utf8');
if (!sw.includes('const BUILD_ASSETS = [')) { console.error('sw.js has no BUILD_ASSETS placeholder'); process.exit(1); }
sw = sw.replace(/const BUILD_ASSETS = \[[^\]]*\];/, `const BUILD_ASSETS = ${JSON.stringify(list)};`);
const crypto = await import('node:crypto');
const build = crypto.createHash('sha1').update(list.join('|')).digest('hex').slice(0, 8);
sw = sw.replace('__BUILD__', build);
fs.writeFileSync(swPath, sw);
// بصمة النسخة في الصفحة نفسها، عشان تبان على الشاشة ويبقى معروف الجهاز على أي نسخة
const meta = `<meta name="app-build" content="${build}" />`;
for (const name of ['index.html', '200.html']) {
  const file = path.join(dist, name);
  if (!fs.existsSync(file)) continue;
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(/<meta name="app-build"[^>]*>/, '').replace('</head>', `  ${meta}\n  </head>`);
  fs.writeFileSync(file, html);
}
console.log(JSON.stringify({ stamped: list.length, build }));
