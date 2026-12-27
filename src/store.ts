// الكتالوج ونسخة الترحيل بيتحمّلوا في ملف منفصل، وبس على جهاز مفيهوش بيانات محفوظة.
const loadSeed = () => import('./seed-public.json').then((mod) => (mod as { default: { collections: Collections } }).default);
// نسخة الترحيل بقت بصمات بس (id + بصمة) — مفيش أسماء أصناف ولا أسعار في البيلد المنشور
const loadBaseline = () => import('./legacy-baseline.json').then((mod) => (mod as { default: { version: number; rows: Record<string, string> } }).default);

export type Row = Record<string, any>;
type Collections = Record<string, Row[]>;

const KEY = 'abbasi-app-v2';
const LEGACY_KEY = 'abbasi-mobile-v1';
const STORE_VERSION = 2;

type State = { version: number; savedAt: string; collections: Collections };

let state: State | null = null;
let version = 0;
const listeners = new Set<() => void>();
const cache = new Map<string, { v: number; rows: Row[] }>();

export const stamp = () => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const detailFor = (row: Row) => {
    const code = String(row.code ?? '').trim() || 'بدون كود';
    const unit = String(row.unit ?? '').trim() || 'وحدة';
    const section = String(row.section ?? '').trim();
    let detail = `${code} · ${unit}` + (section ? ` · تصنيف ${section}` : '');
    const wholesale = String(row.wholesale ?? '').trim();
    const pack = String(row.pack ?? '').trim();
    if (wholesale) detail += ` · جملة ${wholesale}`;
    if (pack) detail += ` · الكرتونة ${pack}`;
    // سعر الشراء مش جزء من نموذج النسخة القديمة، بس لو موجود فيها بنحتفظ بيه
    const cost = String(row.cost ?? row.buy ?? '').trim();
    if (cost) detail += ` · شراء ${cost}`;
    return detail;
};

// نفس البصمة اللي في scripts/make-baseline-hashes.mjs: بندوّر إذا كان الصف اتعدّل في النسخة القديمة
const BASELINE_FIELDS = ['name', 'code', 'unit', 'section', 'wholesale', 'retail', 'pack'];
const baselineHash = (row: Row) => {
    const text = BASELINE_FIELDS.map((field) => String(row?.[field] ?? '')).join('\u0001');
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
};

function mergeLegacy(collections: Collections, legacyBaseline: { version: number; rows: Record<string, string> }) {
    let legacy: any = null;
    try {
        const raw = localStorage.getItem(LEGACY_KEY);
        if (raw) legacy = JSON.parse(raw);
    } catch (error) {
        legacy = null;
    }
    if (!legacy) return;
    const hashes = (legacyBaseline && legacyBaseline.rows) || {};
    const products = collections.products || (collections.products = []);
    for (const row of (Array.isArray(legacy.products) ? legacy.products : []) as Row[]) {
        const id = String(row.id ?? '');
        if (!id) continue;
        const known = hashes[id];
        const changed = !known || known !== baselineHash(row);
        if (!changed) continue;
        const converted = { id, title: String(row.name ?? ''), price: String(row.retail ?? ''), detail: detailFor(row) };
        const existing = products.find((item) => String(item.id) === id);
        if (existing) Object.assign(existing, converted);
        else products.push(converted);
    }
    const cats = collections.categories || (collections.categories = []);
    for (const section of (Array.isArray(legacy.sections) ? legacy.sections : []) as Row[]) {
        const name = String(section.name ?? '').trim();
        if (!name) continue;
        if (!cats.some((item) => String(item.title) === name)) {
            cats.push({ id: String(section.id || `cat-${name}`), title: name, detail: '' });
        }
    }
    const sups = collections.suppliers || (collections.suppliers = []);
    for (const supplier of (Array.isArray(legacy.suppliers) ? legacy.suppliers : []) as Row[]) {
        const name = String(supplier.name ?? '').trim();
        if (!name) continue;
        if (!sups.some((item) => String(item.title) === name)) {
            sups.push({ id: String(supplier.id || `sup-${name}`), title: name, detail: `أقسام: ${(supplier.cats || []).join('، ')}` });
        }
    }
}

async function buildInitial(): Promise<Collections> {
    const seedData = await loadSeed();
    const collections: Collections = {};
    const seed = (seedData as any).collections as Collections;
    for (const name of Object.keys(seed)) collections[name] = (seed[name] || []).map((row) => ({ ...row }));
    let legacyRaw: string | null = null;
    try {
        legacyRaw = localStorage.getItem(LEGACY_KEY);
    } catch (error) {
        legacyRaw = null;
    }
    if (legacyRaw) mergeLegacy(collections, await loadBaseline());
    return collections;
}

// بيتنادى مرة واحدة قبل أول رسم: لو فيه بيانات محفوظة بيفتحها، ولو مفيش بيجيب الكتالوج.
export async function initStore(): Promise<void> {
    if (state) return;
    try {
        const raw = localStorage.getItem(KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && parsed.collections && typeof parsed.collections === 'object') {
            state = {
                version: Number(parsed.version) || STORE_VERSION,
                savedAt: String(parsed.savedAt || ''),
                collections: parsed.collections as Collections,
            };
            return;
        }
    } catch (error) {
        /* المخزن تالف: بنبدأ من الكتالوج */
    }
    state = { version: STORE_VERSION, savedAt: stamp(), collections: await buildInitial() };
    persist();
}

export function persist() {
    if (!state) return;
    state.savedAt = stamp();
    try {
        localStorage.setItem(KEY, JSON.stringify(state));
    } catch (error) {
        /* storage blocked or full: the app keeps working in memory */
    }
    version += 1;
    cache.clear();
    listeners.forEach((listener) => {
        try {
            listener();
        } catch (error) {
            /* a listener that throws must not block the save */
        }
    });
}

function ensure(): State {
    if (state) return state;
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.collections && typeof parsed.collections === 'object') {
                state = {
                    version: Number(parsed.version) || STORE_VERSION,
                    savedAt: String(parsed.savedAt || ''),
                    collections: parsed.collections as Collections,
                };
                return state;
            }
        }
    } catch (error) {
        /* a broken store falls back to a fresh one */
    }
    state = { version: STORE_VERSION, savedAt: stamp(), collections: {} };
    return state;
}

export function getRows(name: string): Row[] {
    const current = ensure();
    const hit = cache.get(name);
    if (hit && hit.v === version) return hit.rows;
    const rows = ((current.collections[name] || []) as Row[]).slice();
    cache.set(name, { v: version, rows });
    return rows;
}

export function getSavedAt(): string {
    return ensure().savedAt;
}

export function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function liveListEdits(name: string) {
    const rowsOf = () => {
        const current = ensure();
        if (!current.collections[name]) current.collections[name] = [];
        return current.collections[name];
    };
    return {
        add(props: Row, after?: string) {
            const rows = rowsOf();
            const id = String(props.id || `${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
            // لو الصف جاي من السيرفر ومعه تاريخه، بنحتفظ بتاريخه — التاريخ بيتحط دلوقتي لتعديل محلي بس
            const row = { ...props, id, updated_at: String(props.updated_at || new Date().toISOString()) };
            if (after) {
                const index = rows.findIndex((item) => String(item.id) === String(after));
                if (index >= 0) rows.splice(index + 1, 0, row);
                else rows.push(row);
            } else {
                rows.push(row);
            }
            persist();
            return id;
        },
        update(id: string, props: Row) {
            const rows = rowsOf();
            const index = rows.findIndex((item) => String(item.id) === String(id));
            if (index < 0) return;
            // نفس الحكاية: صف جاي من السيرفر بيفضل بتاريخه، وإلا كان هيبان أحدث من السيرفر بعد كل سحب
            rows[index] = { ...rows[index], ...props, updated_at: String(props.updated_at || new Date().toISOString()) };
            persist();
        },
        remove(id: string) {
            const rows = rowsOf();
            const index = rows.findIndex((item) => String(item.id) === String(id));
            if (index < 0) return;
            rows.splice(index, 1);
            persist();
            // بنسجّل الحذف عشان المزامنة تشيله من الأجهزة التانية وماترجّعوش تاني
            try {
                const key = 'abbasi-sync-tombstones';
                const all = JSON.parse(localStorage.getItem(key) || '{}');
                const list = all[name] || (all[name] = []);
                if (!list.includes(String(id))) list.push(String(id));
                localStorage.setItem(key, JSON.stringify(all));
            } catch (error) {
                /* best effort */
            }
        },
    };
}

// ترقيم الصفوف القديمة اللي متخزنة من غير updated_at.
// من غير تاريخ، الدمج بيعتبر الصف المحلي «مش مختوم» فمايقبلش أي تعديل جاي من جهاز تاني،
// وفي نفس الوقت أي تعديل من جهاز تاني بيتكتب بتاريخ جديد ويغطي على السيرفر — فالجهازين يفضلوا مختلفين.
// الحل: تاريخ قديم ثابت (أقدم من أي تعديل حقيقي)، فالصف يقبل التعديل الأحدث من السيرفر.
export const STAMP_FLOOR = '2025-01-01T00:00:00.000Z';

export function stampMissingUpdatedAt(value: string = STAMP_FLOOR): number {
    const current = ensure();
    let count = 0;
    for (const name of Object.keys(current.collections)) {
        const rows = current.collections[name];
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
            if (!row || typeof row !== 'object') continue;
            if (String((row as Row).updated_at ?? '').trim()) continue;
            (row as Row).updated_at = value;
            count += 1;
        }
    }
    if (count) persist();
    return count;
}

// حذف دفعة صفوف مرة واحدة (بيفضل الحذف معلّم في نفس مكانه للتزامن)
export function removeRowsByIds(name: string, ids: string[]): number {
    const target = new Set(ids.map((id) => String(id)));
    if (!target.size) return 0;
    const current = ensure();
    const rows = (current.collections[name] || []) as Row[];
    const removed = rows.filter((row) => target.has(String(row.id ?? '')));
    if (!removed.length) return 0;
    current.collections[name] = rows.filter((row) => !target.has(String(row.id ?? '')));
    persist();
    try {
        const key = 'abbasi-sync-tombstones';
        const all = JSON.parse(localStorage.getItem(key) || '{}');
        const list = all[name] || (all[name] = []);
        for (const row of removed) {
            const id = String(row.id ?? '');
            if (id && !list.includes(id)) list.push(id);
        }
        localStorage.setItem(key, JSON.stringify(all));
    } catch (error) { /* best effort */ }
    return removed.length;
}

// بتستبدل كل اللي على الجهاز بنسخة جاية من السيرفر (استعادة)، وبتسيب النسخة القديمة في مكانها للطوارئ
export function replaceAll(collections: Collections) {
    const current = ensure();
    try {
        localStorage.setItem(KEY + '-previous', JSON.stringify(current));
    } catch (error) {
        /* keeping the previous copy is best effort */
    }
    state = { version: STORE_VERSION, savedAt: stamp(), collections };
    persist();
}

// حذف صفوف بشرط (للصفوف القديمة اللي مالهاش معرّف): بيسجل حذف عشان المزامنة تشيلهم من الأجهزة التانية
export function removeRowsWhere(name: string, test: (row: Row) => boolean) {
    const current = ensure();
    const rows = (current.collections[name] || []) as Row[];
    const kept = rows.filter((row) => !test(row));
    const removed = rows.filter((row) => test(row));
    current.collections[name] = kept;
    persist();
    try {
        const key = 'abbasi-sync-tombstones';
        const all = JSON.parse(localStorage.getItem(key) || '{}');
        const list = all[name] || (all[name] = []);
        for (const row of removed) {
            const id = String(row.id ?? '');
            if (id && !list.includes(id)) list.push(id);
        }
        localStorage.setItem(key, JSON.stringify(all));
    } catch (error) { /* best effort */ }
    return removed.length;
}

export function exportAll() {
    const current = ensure();
    return JSON.stringify({ version: current.version, savedAt: current.savedAt, collections: current.collections }, null, 2);
}

export function importAll(text: string): { products: number } {
    const parsed = JSON.parse(text);
    let collections: Collections | null = null;
    if (parsed && parsed.collections && typeof parsed.collections === 'object') {
        collections = parsed.collections as Collections;
    } else if (parsed && Array.isArray(parsed.products)) {
        collections = JSON.parse(JSON.stringify(ensure().collections)) as Collections;
        const products: Row[] = [];
        for (const row of parsed.products as Row[]) {
            const id = String(row.id ?? '');
            if (!id) continue;
            if (row.title || row.detail) products.push({ ...row });
            else products.push({ id, title: String(row.name ?? ''), price: String(row.retail ?? ''), detail: detailFor(row) });
        }
        if (!products.length) throw new Error('empty');
        collections.products = products;
    }
    if (!collections || !Array.isArray(collections.products)) throw new Error('bad file');
    const current = ensure();
    try {
        localStorage.setItem(KEY + '-previous', JSON.stringify(current));
    } catch (error) {
        /* keeping the previous copy is best effort */
    }
    state = { version: STORE_VERSION, savedAt: stamp(), collections };
    persist();
    return { products: collections.products.length };
}
