// بيحوّل نسخة الترحيل القديمة (legacy-baseline) لبصمات بس:
// مفيش أسماء أصناف ولا أسعار ولا أسماء موردين — الصف بيتخزن كـ id + بصمة.
// التطبيق بيستخدم البصمة عشان يعرف إذا كان الصف اتعدّل في النسخة القديمة ولا لأ.
// الملف الكامل بيتسيب في private/legacy-baseline.full.json (مش بيتنشر).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const fullPath = path.join(root, 'private', 'legacy-baseline.full.json');
const outPath = path.join(root, 'src', 'legacy-baseline.json');
const FIELDS = ['name', 'code', 'unit', 'section', 'wholesale', 'retail', 'pack'];

const rowHash = (row) => {
    const text = FIELDS.map((field) => String(row?.[field] ?? '')).join('\u0001');
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
};

const rows = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
const out = { version: 2, rows: {} };
for (const row of rows) {
    const id = String(row?.id ?? '');
    if (!id) continue;
    out.rows[id] = rowHash(row);
}
fs.writeFileSync(outPath, JSON.stringify(out), 'utf8');
console.log(JSON.stringify({ rows: Object.keys(out.rows).length, bytes: fs.statSync(outPath).size }));
