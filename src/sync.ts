// مزامنة الأجهزة عبر Supabase: تسجيل دخول بالإيميل + رفع وتنزيل التعديلات.
// التطبيق بيفضل شغال من التخزين المحلي بالكامل — المزامنة بتحصل في الخلفية ومابتوقفش الواجهة أبدًا.
import { STAMP_FLOOR, exportAll, getRows, liveListEdits, persist, replaceAll, stampMissingUpdatedAt, subscribe } from './store';

const URL_BASE = 'https://iojeahhzdowjdibsqmhe.supabase.co';
// مفتاح المشروع العام (بيتبدّل بمفتاح publishable الجديد من Settings → API)
const ANON_KEY = 'sb_publishable_hF_TcOsjz_-SdnTXUSUVhQ_qkAASsFA';

const SESSION_KEY = 'abbasi-sync-session';
const STATE_KEY = 'abbasi-sync-state';
const TOMB_KEY = 'abbasi-sync-tombstones';
// بصمة آخر نسخة اترفعت من كل صف، عشان مانرفعش صف مالوش تعديل ونغطي على تعديل أحدث من جهاز تاني
const PUSH_KEY = 'abbasi-sync-pushed';
// عدد التعديلات اللي لسه مااترفعتش — بيتحفظ على الجهاز عشان يفضل ظاهر بعد ما التطبيق يتقفل ويفتح
const DIRTY_KEY = 'abbasi-sync-dirty';

type Row = Record<string, any>;
export type SyncStatus = {
  email: string;
  signedIn: boolean;
  busy: boolean;
  lastSync: string;
  lastError: string;
  online: boolean;
  pending: number;
  retryIn: number;
  // الجلسة انتهت ومحتاجة تسجيل دخول تاني: بنوقف كل المحاولات لحد ما يدخل
  needsSignIn: boolean;
  // الاشتراك المباشر شغال ولا لأ، وآخر مرة وصل تغيير من جهاز تاني
  realtime: boolean;
  // سبب وقوف الاشتراك بكلام قصير مفهوم (بيظهر تحت سطر الاشتراك المباشر)
  rtNote: string;
  lastRemoteMs: number;
  // المزامنة اشتغلت بحماية زيادة: صفوف من غير تاريخ مااتلمستش من نسخة السيرفر
  stampGuard: boolean;
  // الجهاز لسه على الكتالوج التجريبي: مفيش عليه ولا صنف من شغله ولا كمية مسجّلة
  onSeed: boolean;
};

const listeners = new Set<() => void>();
let status: SyncStatus = { email: '', signedIn: false, busy: false, lastSync: '', lastError: '', online: true, pending: 0, retryIn: 0, needsSignIn: false, realtime: false, rtNote: '', lastRemoteMs: 0, stampGuard: false, onSeed: false };
let current: { access_token: string; refresh_token: string; email: string; user_id: string; expires_at: number } | null = null;

export function getStatus() {
  return status;
}

export function subscribeSync(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((fn) => fn());
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch (error) {
    return fallback;
  }
}

function saveJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    /* التخزين ممكن يكون ممتلئ — بنكمل من غير المفتاح ده */
  }
}

// ---------- الجلسة ----------
function readSession() {
  const saved = loadJSON<typeof current>(SESSION_KEY, null as any);
  if (saved && saved.access_token && saved.email) {
    current = saved;
    setStatus({ signedIn: true, email: saved.email });
  }
}

function writeSession(session: typeof current) {
  current = session;
  if (session) {
    saveJSON(SESSION_KEY, session);
    setStatus({ signedIn: true, email: session.email, lastError: '', needsSignIn: false });
  } else {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (error) {
      /* ignore */
    }
    setStatus({ signedIn: false, email: '', needsSignIn: false });
  }
}

async function authCall(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${URL_BASE}/auth/v1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = String((data && (data.msg || data.message || data.error_description || data.error)) || 'فشل الاتصال بسوبابيز');
    throw new Error(message);
  }
  return data as Row;
}

function sessionFromAuth(data: Row) {
  const user = data.user || {};
  return {
    access_token: String(data.access_token || ''),
    refresh_token: String(data.refresh_token || ''),
    email: String(user.email || data.email || ''),
    user_id: String(user.id || ''),
    expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
}

export async function signIn(email: string, password: string) {
  setStatus({ busy: true, lastError: '' });
  try {
    const data = await authCall('token?grant_type=password', { email, password });
    // قبل أي مزامنة بعد الدخول: نسخة من اللي على الجهاز
    void snapshotLocal('قبل أول مزامنة بعد الدخول');
    writeSession(sessionFromAuth(data));
    reconnectRealtime();
    return { ok: true as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setStatus({ busy: false, lastError: message });
    return { ok: false as const, message };
  } finally {
    setStatus({ busy: false });
  }
}

export async function signUp(email: string, password: string) {
  setStatus({ busy: true, lastError: '' });
  try {
    const data = await authCall('signup', { email, password });
    if (data.access_token) {
      writeSession(sessionFromAuth(data));
      reconnectRealtime();
      return { ok: true as const, confirm: false };
    }
    setStatus({ busy: false });
    return { ok: true as const, confirm: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setStatus({ busy: false, lastError: message });
    return { ok: false as const, message };
  } finally {
    setStatus({ busy: false });
  }
}

export function signOut() {
  stopRealtime();
  writeSession(null);
  setStatus({ lastError: '' });
}

// ---------- الجلسة: تجديد تلقائي + تعامل مع 401 ----------
export class SyncError extends Error {
  kind: 'auth' | 'network' | 'other';
  constructor(kind: 'auth' | 'network' | 'other', message: string) {
    super(message);
    this.kind = kind;
  }
}

const isNetworkError = (error: unknown) => {
  const text = String((error && (error as Error).message) || error || '');
  return /failed to fetch|networkerror|load failed|network request failed|err_internet|timed? ?out/i.test(text);
};

// رسالة عربية مفهومة بدل كود الخطأ الخام (التفاصيل التقنية بتتسجل في __syncDebug بس)
export function friendlyError(error: unknown) {
  if (error instanceof SyncError) {
    if (error.kind === 'auth') return 'انتهت جلسة الدخول. سجّل دخول تاني عشان المزامنة ترجع تشتغل.';
    if (error.kind === 'network') return 'مفيش نت أو السيرفر مش رادّ دلوقتي. الشغل على الجهاز شغال عادي، وهنحاول تاني لوحدنا.';
  }
  const text = String((error && (error as Error).message) || error || '');
  if (/jwt|\b401\b|invalid.*token|session.*(expired|missing)|pgrst30[13]/i.test(text)) return 'انتهت جلسة الدخول. سجّل دخول تاني عشان المزامنة ترجع تشتغل.';
  if (isNetworkError(error)) return 'مفيش نت أو السيرفر مش رادّ دلوقتي. الشغل على الجهاز شغال عادي، وهنحاول تاني لوحدنا.';
  if (/\b403\b|42501|permission|row-level|rls/i.test(text)) return 'السيرفر رفض العملية دي للحساب ده. لو المشكلة فضلت، كلّم الدعم.';
  return 'حصلت مشكلة والمزامنة ماحصلتش. هنحاول تاني لوحدنا.';
}

// الجلسة خلصت: بنوقف كل المحاولات والاشتراك، والشاشة بتطلب منه يسجّل دخول تاني
function markNeedsSignIn() {
  stopRealtime();
  if (retryTimer) { window.clearTimeout(retryTimer); retryTimer = null; }
  retryDelay = 0;
  setStatus({ needsSignIn: true, lastError: 'انتهت جلسة الدخول. سجّل دخول تاني عشان المزامنة ترجع تشتغل.', retryIn: 0, realtime: false, busy: false });
}

// تجديد واحد في المرة، ولو الريفريش توكن نفسه انتهى بنطلب دخول تاني
let refreshing: Promise<boolean> | null = null;
async function refreshSession(): Promise<boolean> {
  if (!current || !current.refresh_token) { markNeedsSignIn(); return false; }
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const refreshToken = current ? current.refresh_token : '';
      const email = current ? current.email : '';
      const data = await authCall('token?grant_type=refresh_token', { refresh_token: refreshToken });
      writeSession({ ...sessionFromAuth(data), email });
      setStatus({ needsSignIn: false, lastError: '' });
      dbg('الجلسة اتجددت');
      // الاشتراك المباشر كان اتفتح بتوكن قديم: بنوصله تاني بالتوكن الجديد
      reconnectRealtime();
      return true;
    } catch (error) {
      dbg(`تجديد الجلسة فشل: ${String(error).slice(0, 140)}`);
      // لو المشكلة نت مش جلسة، منسجّلش خروج
      if (!isNetworkError(error)) markNeedsSignIn();
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function ensureToken(force = false) {
  if (!current) return '';
  if (!force && current.expires_at > Date.now() + 120000) return current.access_token;
  const ok = await refreshSession();
  if (ok && current) return current.access_token;
  // نجرب بالتوكن القديم، ولو السيرفر رفضه الطلب هيتجدد مرة واحدة أو هنطلب دخول تاني
  return current ? current.access_token : '';
}

// كل طلبات السيرفر بتعدي من هنا: توكن طازة، ولو رجع 401 بنجدد ونجرب الطلب تاني مرة واحدة بس
async function apiFetch(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}, retry = true): Promise<Response> {
  const token = await ensureToken();
  if (!token) { markNeedsSignIn(); throw new SyncError('auth', 'الجلسة انتهت'); }
  let response: Response;
  try {
    response = await fetch(`${URL_BASE}${path}`, { method: init.method || 'GET', headers: restHeaders(token, init.headers || {}), body: init.body });
  } catch (error) {
    throw new SyncError('network', String(error));
  }
  if (response.status === 401) {
    dbg(`401 على ${path.split('?')[0]} — محاولة ${retry ? 'تجديد واعادة' : 'أخيرة'}`);
    if (!retry) { markNeedsSignIn(); throw new SyncError('auth', 'الجلسة انتهت'); }
    const ok = await refreshSession();
    if (!ok) { markNeedsSignIn(); throw new SyncError('auth', 'الجلسة انتهت'); }
    return apiFetch(path, init, false);
  }
  return response;
}

// ---------- الرفع والتنزيل ----------
const COLLECTIONS: { name: string; table: string; columns: (row: Row) => Row }[] = [
  {
    name: 'products',
    table: 'products',
    columns: (row) => ({
      title: String(row.title ?? ''),
      code: String(row.code ?? ''),
      category: String(row.category ?? ''),
      unit: String(row.unit ?? ''),
      wholesale: Number(String(row.wholesale ?? '').replace(/[^\d.-]/g, '')) || null,
      retail: Number(String(row.retail ?? '').replace(/[^\d.-]/g, '')) || null,
      pack: Number(String(row.pack ?? '').replace(/[^\d.-]/g, '')) || null,
      available: String(row.available ?? ''),
    }),
  },
  {
    name: 'stock',
    table: 'stock',
    columns: (row) => ({
      code: String(row.code ?? ''),
      title: String(row.title ?? ''),
      qty: Number(String(row.qty ?? row.available ?? '').replace(/[^\d.-]/g, '')) || 0,
      min_qty: Number(String(row.min ?? row.min_qty ?? '').replace(/[^\d.-]/g, '')) || 0,
    }),
  },
  { name: 'customers', table: 'customers', columns: (row) => ({ name: String(row.title ?? row.name ?? ''), phone: String(row.phone ?? ''), address: String(row.address ?? ''), rep: String(row.rep ?? ''), badge: String(row.badge ?? '') }) },
  { name: 'suppliers', table: 'suppliers', columns: (row) => ({ name: String(row.title ?? row.name ?? ''), phone: String(row.phone ?? ''), address: String(row.address ?? ''), section: String(row.section ?? '') }) },
  {
    name: 'invoices',
    table: 'invoices',
    columns: (row) => ({
      number: String(row.number ?? ''),
      customer: String(row.customer ?? ''),
      kind: String(row.kind ?? ''),
      date_text: String(row.dateText ?? row.date ?? ''),
      subtotal: Number(row.subtotal) || null,
      discount: Number(row.discount) || null,
      net: Number(row.net) || null,
      paid: Number(row.paid) || null,
    }),
  },
];

const OTHER = ['payments', 'orders', 'purchases', 'reps', 'categories', 'price_log', 'returns', 'charges'];

function tombstones(): Record<string, string[]> {
  return loadJSON<Record<string, string[]>>(TOMB_KEY, {});
}

function addTombstone(collection: string, id: string) {
  const all = tombstones();
  const list = all[collection] || (all[collection] = []);
  if (!list.includes(id)) list.push(id);
  saveJSON(TOMB_KEY, all);
}

function clearTombstone(collection: string, id: string) {
  const all = tombstones();
  const list = all[collection] || [];
  const next = list.filter((item) => item !== id);
  if (next.length) all[collection] = next;
  else delete all[collection];
  saveJSON(TOMB_KEY, all);
}

function restHeaders(token: string, extra: Record<string, string> = {}) {
  return {
    apikey: ANON_KEY,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

const rowSignature = (row: Row) => JSON.stringify(Object.keys(row).sort().map((k) => [k, row[k]]));
// تاريخ آخر نسخة على السيرفر لكل صف، من آخر سحب. الرفع بيستخدمه عشان ما نغطيش على نسخة أحدث.
const serverStamp: Record<string, Record<string, string>> = {};
// لو ترقيم الصفوف القديمة ما اكتملش، الصفوف اللي من غير تاريخ بتحمي نفسها في الرحلة دي:
// نسخة السيرفر مايغطيهاش، لأن ضياع سعر أو كمية أسوأ من إن الصف يفضل زي ما هو.
let protectUndatedRows = false;
const rememberServer = (collection: string, id: string, at: string) => {
  const map = serverStamp[collection] || (serverStamp[collection] = {});
  if (id) map[id] = String(at || '');
};
const newerOnServer = (collection: string, row: Row) => {
  const at = String((serverStamp[collection] || {})[String(row.id)] || '');
  if (!at) return false;
  const mineAt = String(row.updated_at || '');
  return !mineAt || mineAt < at;
};
// مين يكسب: الأحدث تاريخ، ولو التاريخين متساويين أو ناقصين قرار ثابت يطلع نفس النتيجة على أي جهاز
function pickSide(remote: Row, remoteAt: string, local: Row, localAt: string): 'remote' | 'local' | 'same' {
  const remoteSig = rowSignature(remote);
  const localSig = rowSignature(local);
  if (remoteSig === localSig) return 'same';
  if (remoteAt && !localAt) return protectUndatedRows ? 'local' : 'remote';
  if (!remoteAt && localAt) return 'local';
  if (remoteAt !== localAt) return remoteAt > localAt ? 'remote' : 'local';
  return remoteSig > localSig ? 'remote' : 'local';
}
const pushedMap = () => loadJSON<Record<string, Record<string, string>>>(PUSH_KEY, {});
const savePushedMap = (map: Record<string, Record<string, string>>) => saveJSON(PUSH_KEY, map);

async function pushCollection(token: string, collection: string, table: string, columns: (row: Row) => Row, sigs: Record<string, string>) {
  // ممنوع نرفع نسخة الكتالوج اللي لسه مفيهاش شغل، بس الحذف لازم يعدّي
  const untouched = collectionUntouched(collection, sigs);
  const rows = getRows(collection) as Row[];
  const dead = tombstones()[collection] || [];
  const live = rows.filter((row) => row && row.id && !dead.includes(String(row.id)));
  const map = pushedMap();
  const mine = map[collection] || (map[collection] = {});
  // بنرفع الصفوف اللي اتغيرت بس: صف مش اتلمس على الجهاز ده مايغطيش على تعديل أحدث من جهاز تاني.
  // وكمان صف أحدث منه على السيرفر مايترفعش خالص — النسخة الأحدث هي اللي تفضل.
  const changed = live.filter((row) => mine[String(row.id)] !== rowSignature(row) && !newerOnServer(collection, row));
  const body = changed.map((row) => ({
    id: String(row.id),
    payload: row,
    // ممنوع نخترع تاريخ جديد لصف مالوش تاريخ: كان بيخلي النسخة القديمة تكسب على السيرفر
    updated_at: row.updated_at || STAMP_FLOOR,
    deleted: false,
    ...columns(row),
  }));
  if (body.length && !untouched) {
    const response = await apiFetch(`/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      dbg(`رفع ${table} فشل: ${response.status} ${text.slice(0, 120)}`);
      throw new SyncError('other', `${table}: ${response.status}`);
    }
    changed.forEach((row) => { mine[String(row.id)] = rowSignature(row); });
    savePushedMap(map);
  }
  if (dead.length) {
    // الحذف بيتسجل كصف deleted=true، عشان الجهاز التاني يشوفه ويشيل نسخته القديمة
    const marks = dead.map((id) => ({ id: String(id), payload: {}, updated_at: new Date().toISOString(), deleted: true }));
    const response = await apiFetch(`/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(marks),
    }).catch(() => undefined);
    // مفيش رجوع للحذف المباشر: لو العلامة اترفضت، الحذف يفضل معلّق والخطأ يظهر، بدل ما الفاتورة ترجع تاني
    if (!response || !response.ok) {
      const text = response ? await response.text().catch(() => '') : '';
      throw new Error(`${table}: علامة الحذف اترفضت (${response ? response.status : 'مفيش رد'}) ${text.slice(0, 120)}`);
    }
    const all = tombstones();
    delete all[collection];
    saveJSON(TOMB_KEY, all);
    dead.forEach((id) => { delete mine[String(id)]; });
    savePushedMap(map);
  }
  return !untouched;
}

const readDirty = () => {
  const raw = loadJSON<Row>(DIRTY_KEY, {} as Row);
  return Number(raw.count) || 0;
};

const setDirty = (count: number) => {
  try { saveJSON(DIRTY_KEY, { count: count > 0 ? count : 0, at: new Date().toISOString() }); } catch (error) { /* ignore */ }
};

function dbg(line: string) {
  try {
    const w = window as any;
    if (!w.__syncDebug) w.__syncDebug = [];
    w.__syncDebug.push(line);
    if (w.__syncDebug.length > 200) w.__syncDebug.splice(0, w.__syncDebug.length - 200);
  } catch (error) { /* ignore */ }
}

function mergeRows(collection: string, remote: Row[]) {
  const local = getRows(collection) as Row[];
  const byId = new Map(local.map((row) => [String(row.id), row]));
  const dead = tombstones()[collection] || [];
  const edits = liveListEdits(collection);
  let changed = 0;
  for (const item of remote) {
    const payload = (item.payload || {}) as Row;
    const id = String(item.id || payload.id || '');
    if (!id || dead.includes(id)) continue;
    // صف متمسوح على جهاز تاني: بنشيل نسختنا القديمة
    if (item.deleted === true) {
      const had = !!byId.get(id);
      if (had) { edits.remove(id); changed += 1; }
      dbg(`merge ${collection} deleted ${id} had=${had}`);
      continue;
    }
    const remoteAt = String(item.updated_at || '');
    const mine = byId.get(id);
    const localAt = String((mine && mine.updated_at) || '');
    if (!mine) {
      edits.add({ ...payload, id, updated_at: remoteAt });
      changed += 1;
      continue;
    }
    // آخر تعديل بيكسب، والدمج بيكمّل الأسعار الناقصة من النسختين. القرار ثابت على أي جهاز،
    // فالجهازين بيقفلوا على نفس الصف بدل ما يفضل كل واحد ماسك نسخته.
    // النسخة اللي بتكسب بتتاخد زي ما هي: مفيش تكميل أسعار من النسخة التانية.
    // أي تعديل بيعمله هو اللي بيمشي على كل الأجهزة، وأي مسح للسعر بيفضل ممسوح.
    const side = pickSide(payload, remoteAt, mine, localAt);
    if (side === 'remote') {
      edits.update(id, { ...payload, id, updated_at: remoteAt || localAt });
      changed += 1;
    }
  }
  if (changed) {
    persist();
    // ده تغيير جاي من جهاز تاني: بنسجل وقته عشان شاشة المزامنة تعرضه
    setStatus({ lastRemoteMs: Date.now() });
  }
  return changed;
}

async function pullCollection(token: string, collection: string, table: string) {
  const rows = await fetchRows(token, table, 'select=id,payload,updated_at,deleted');
  rows.forEach((row) => rememberServer(collection, String(row.id || (row.payload || {}).id || ''), String(row.updated_at || '')));
  dbg(`pull ${collection} rows=${rows.length} deleted=${rows.filter((r) => r.deleted === true).length}`);
  return mergeRows(collection, rows);
}


// ---------- كشف النسخة اللي لسه على الكتالوج (من غير أي شغل) ----------
const rowSig = (row: Row) => [String(row.id ?? ''), String(row.title ?? ''), String(row.price ?? ''), String(row.detail ?? ''), String(row.name ?? '')].join('\u0001');
const rowsSig = (rows: Row[]) => rows.map(rowSig).join('\u0002');

let seedSigs: Record<string, string> | null = null;
async function seedSignature() {
  if (seedSigs) return seedSigs;
  const mod = await import('./seed-public.json');
  const seed = ((mod as any).default?.collections || {}) as Record<string, Row[]>;
  const out: Record<string, string> = {};
  for (const name of Object.keys(seed)) out[name] = rowsSig(seed[name] || []);
  seedSigs = out;
  return out;
}

function collectionUntouched(name: string, sigs: Record<string, string>) {
  const sig = sigs[name];
  if (sig === undefined) return false;
  return rowsSig(getRows(name) as Row[]) === sig;
}

// الجهاز لسه على الكتالوج الأصلي: مفيش أي صنف اتضاف ولا كمية اتسجلت ولا سعر اتغير
export async function isUntouchedSeed() {
  const sigs = await seedSignature();
  const names = Object.keys(sigs);
  if (!names.length) return false;
  return names.every((name) => collectionUntouched(name, sigs));
}

// نفس الكشف، بس بيتحفظ في حالة المزامنة عشان الشاشات تعرف تعرض «الجهاز مفيهوش شغلك»
// بدل ما تعرض الكتالوج التجريبي كأنه أصنافه. لو الكشف نفسه فشل، بنسيبها مقفولة.
export async function refreshSeedState() {
  try {
    const onSeed = await isUntouchedSeed();
    if (status.onSeed !== onSeed) setStatus({ onSeed });
  } catch (error) {
    dbg(`كشف الكتالوج فشل: ${String(error).slice(0, 120)}`);
  }
}

// السحب على دفعات: السيرفر بيرجّع 1000 صف كحد أقصى في الطلب الواحد، وكانت الصفوف
// الزيادة (عندنا أكتر من 1000 صنف) بتضيع من غير ما حد ياخد باله — فالأجهزة تختلف.
const PAGE_SIZE = 500;
async function fetchRows(token: string, table: string, query = 'select=id,payload,updated_at&deleted=eq.false') {
  const out: Row[] = [];
  for (let offset = 0; offset < 400000; offset += PAGE_SIZE) {
    const response = await apiFetch(`/rest/v1/${table}?${query}&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`);
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      dbg(`تنزيل ${table} فشل: ${response.status} ${text.slice(0, 120)}`);
      throw new SyncError('other', `${table}: ${response.status}`);
    }
    const page = (await response.json()) as Row[];
    if (!Array.isArray(page) || page.length === 0) break;
    out.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  dbg(`تنزيل ${table} صفوف=${out.length}`);
  return out;
}

const stampNow = () => new Date().toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

// تنزيل من السيرفر واستبدال اللي على الجهاز — من غير أي رفع
export async function restoreFromServer() {
  if (!current) return { ok: false as const, message: 'مش مسجّل دخول' };
  if (status.needsSignIn) return { ok: false as const, message: 'انتهت جلسة الدخول. سجّل دخول تاني عشان المزامنة ترجع تشتغل.' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setStatus({ online: false });
    return { ok: false as const, message: 'مفيش نت دلوقتي' };
  }
  setStatus({ busy: true, lastError: '' });
  try {
    const token = await ensureToken();
    if (!token) throw new Error('الجلسة انتهت، سجّل دخول تاني');
    const next: Record<string, Row[]> = {};
    let total = 0;
    for (const entry of COLLECTIONS) {
      const rows = await fetchRows(token, entry.table);
      if (!rows.length) continue; // مفيش حاجة على السيرفر: بنسيب اللي على الجهاز زي ما هو
      next[entry.name] = rows.map((item) => ({ ...(item.payload || {}), id: String(item.id || (item.payload || {}).id || ''), updated_at: String(item.updated_at || '') }));
      total += rows.length;
    }
    const others = await fetchRows(token, 'other_rows', 'select=id,collection,payload,updated_at&deleted=eq.false');
    for (const item of others) {
      const name = String(item.collection || '');
      if (!name) continue;
      const list = next[name] || (next[name] = []);
      list.push({ ...(item.payload || {}), id: String(item.id || ''), updated_at: String(item.updated_at || '') });
      total += 1;
    }
    if (!total) {
      setStatus({ busy: false });
      return { ok: false as const, message: 'السيرفر فاضي — مفيش حاجة تتنزّل، واللي على الجهاز زي ما هو' };
    }
    void snapshotLocal('قبل الاستعادة من السيرفر');
    replaceAll(next as any);
    const stampText = stampNow();
    setStatus({ busy: false, lastSync: stampText, lastError: '' });
    saveJSON(STATE_KEY, { lastSync: stampText });
    void refreshSeedState();
    return { ok: true as const, replaced: total };
  } catch (error) {
    dbg(`استعادة فشلت: ${String(error).slice(0, 160)}`);
    const message = friendlyError(error);
    if ((error instanceof SyncError && error.kind === 'auth') || status.needsSignIn) markNeedsSignIn();
    else setStatus({ busy: false, lastError: message });
    return { ok: false as const, message };
  }
}

// باقي المجموعات (مشتريات، مدفوعات، طلبيات، مناديب، تصنيفات، سجل الأسعار) بتتنزّل كمان
async function pullOther(token: string) {
  const rows = await fetchRows(token, 'other_rows', 'select=id,collection,payload,updated_at,deleted');
  const grouped: Record<string, Row[]> = {};
  for (const item of rows) {
    const name = String(item.collection || '');
    if (!name) continue;
    rememberServer(name, String(item.id || ''), String(item.updated_at || ''));
    const list = grouped[name] || (grouped[name] = []);
    list.push({ id: String(item.id || ''), payload: item.payload || {}, updated_at: String(item.updated_at || ''), deleted: item.deleted === true });
  }
  let changed = 0;
  for (const name of Object.keys(grouped)) changed += mergeRows(name, grouped[name]);
  return changed;
}

// ترقيم الصفوف القديمة مرة واحدة قبل أي دمج: بناخد نسخة محلية الأول، وبعدين بندي كل صف
// مالوش updated_at تاريخ قديم ثابت. بعد كده أي تعديل أحدث من جهاز تاني بيوصل للصف ده.
const STAMPED_KEY = 'abbasi-stamp-migration';
async function stampOldRowsOnce(): Promise<{ stamped: number; degraded: boolean }> {
  let degraded = false;
  try {
    const done = Number(loadJSON<Row>(STAMPED_KEY, {}).at) || 0;
    if (!done) {
      const saved = await snapshotLocal('قبل ترقيم الصفوف القديمة');
      if (!saved) throw new Error('النسخة المحلية ما اتحفظتش');
      saveJSON(STAMPED_KEY, { at: Date.now(), floor: STAMP_FLOOR });
      // العلامة لازم تكون اتكتبت فعلًا، وإلا الترقيم بيتكرر من غير ما نعرف
      if (!(Number(loadJSON<Row>(STAMPED_KEY, {}).at) || 0)) throw new Error('علامة الترقيم ما اتكتبتش');
    }
  } catch (error) {
    degraded = true;
    dbg(`ترقيم الصفوف القديمة ما اكتملش: ${String(error).slice(0, 120)}`);
  }
  // في الحالة دي مابنرقّمش الصفوف: بتفضل من غير تاريخ، والدمج بيحميها في الرحلة دي
  if (degraded) return { stamped: 0, degraded: true };
  let stamped = 0;
  try {
    stamped = stampMissingUpdatedAt();
  } catch (error) {
    degraded = true;
    dbg(`كتابة تواريخ الصفوف فشلت: ${String(error).slice(0, 120)}`);
  }
  if (stamped) dbg(`ترقيم ${stamped} صف قديم بتاريخ ${STAMP_FLOOR}`);
  return { stamped, degraded };
}

export async function syncNow() {
  if (!current) return { ok: false as const, message: 'مش مسجّل دخول' };
  if (status.needsSignIn) return { ok: false as const, message: 'انتهت جلسة الدخول. سجّل دخول تاني عشان المزامنة ترجع تشتغل.' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setStatus({ online: false });
    return { ok: false as const, message: 'مفيش نت دلوقتي' };
  }
  setStatus({ busy: true, lastError: '' });
  try {
    // جهاز لسه على الكتالوج: بننزّل بس، ومش بنرفع ولا صف واحد
    if (await isUntouchedSeed()) {
      setStatus({ busy: false });
      const restored = await restoreFromServer();
      return restored.ok ? { ok: true as const, mode: 'restore' as const, replaced: restored.replaced } : { ok: false as const, message: restored.message };
    }
    const sigs = await seedSignature();
    const token = await ensureToken();
    if (!token) throw new Error('الجلسة انتهت، سجّل دخول تاني');
    // الصفوف القديمة اللي مالهاش تاريخ بتاخد تاريخ قديم قبل السحب، عشان تقبل التعديلات الأحدث.
    // لو الخطوة دي ما اكتملتش، بنشتغل في وضع محمي: الصفوف من غير تاريخ مااتلمستش من السيرفر.
    const stampStep = await stampOldRowsOnce();
    protectUndatedRows = stampStep.degraded;
    setStatus({ stampGuard: stampStep.degraded });
    let pulled = 0;
    for (const entry of COLLECTIONS) pulled += await pullCollection(token, entry.name, entry.table);
    pulled += await pullOther(token);
    let pushed = 0;
    let skipped = 0;
    for (const entry of COLLECTIONS) {
      if (await pushCollection(token, entry.name, entry.table, entry.columns, sigs)) pushed += 1;
      else skipped += 1;
    }
    // باقي المجموعات في جدول واحد
    for (const name of OTHER) {
      const untouched = collectionUntouched(name, sigs);
      const rows = getRows(name) as Row[];
      const body = rows.filter((row) => row && row.id && !newerOnServer(name, row)).map((row) => ({
        id: String(row.id),
        collection: name,
        payload: row,
        updated_at: row.updated_at || STAMP_FLOOR,
        deleted: false,
      }));
      if (body.length && !untouched) {
        await apiFetch('/rest/v1/other_rows?on_conflict=collection,id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(body),
        }).catch(() => undefined);
      }
      const dead = tombstones()[name] || [];
      if (dead.length) {
        // الحذف بيتسجل كصف deleted=true بدل DELETE، والتنزيل بيتجاهل deleted
        const marks = dead.map((id) => ({ id: String(id), collection: name, payload: {}, updated_at: new Date().toISOString(), deleted: true }));
        const response = await apiFetch('/rest/v1/other_rows?on_conflict=collection,id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(marks),
        }).catch(() => undefined);
        if (response && response.ok) {
          const all = tombstones();
          delete all[name];
          saveJSON(TOMB_KEY, all);
        }
      }
    }
    const stampText = stampNow();
    retryDelay = 0;
    if (retryTimer) { window.clearTimeout(retryTimer); retryTimer = null; }
    setDirty(0);
    setStatus({ busy: false, lastSync: stampText, lastError: '', pending: 0, retryIn: 0 });
    saveJSON(STATE_KEY, { lastSync: stampText });
    void refreshSeedState();
    return { ok: true as const, mode: 'sync' as const, pulled, pushed, skipped };
  } catch (error) {
    dbg(`مزامنة فشلت: ${String(error).slice(0, 160)}`);
    const message = friendlyError(error);
    // 401 أو جلسة منتهية: بنوقف المحاولات بدل ما نضرب السيرفر كل 8 ثواني
    if ((error instanceof SyncError && error.kind === 'auth') || status.needsSignIn) {
      markNeedsSignIn();
      return { ok: false as const, message };
    }
    retryDelay = retryDelay ? Math.min(300, retryDelay * 3) : 10;
    if (retryTimer) window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => { retryTimer = null; void syncNow(); }, retryDelay * 1000);
    setStatus({ busy: false, lastError: message, retryIn: retryDelay });
    return { ok: false as const, message };
  }
}

let timer: number | null = null;
let intervalId: number | null = null;
let retryTimer: number | null = null;
let retryDelay = 0;
let lastRunAt = 0;
let started = false;

export function startSync() {
  if (started) return;
  started = true;
  readSession();
  if (current) reconnectRealtime();
  setStatus({ online: typeof navigator === 'undefined' || navigator.onLine !== false, lastSync: String(loadJSON<Row>(STATE_KEY, {}).lastSync || ''), pending: readDirty() });
  void refreshSeedState();
  // نسخة تلقائية من الجهاز مرة كل يوم، حتى من غير تسجيل دخول: دي نسخة محلية للطوارئ
  try {
    const meta = preSyncInfo();
    const today = new Date().toISOString().slice(0, 10);
    if (!meta || String(meta.at).slice(0, 10) !== today) void snapshotLocal('نسخة اليوم التلقائية');
  } catch (error) { /* best effort */ }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      setStatus({ online: true });
      reconnectRealtime();
      void syncNow();
    });
    window.addEventListener('offline', () => setStatus({ online: false }));
    // تجديد الجلسة قبل ما تخلص بـ 5 دقايق: بنسأل كل دقيقة، فالتوكن مبيوصلش لحالة «منتهي»
    window.setInterval(() => {
      if (!current || status.needsSignIn) return;
      if (current.expires_at - Date.now() < 300000) void refreshSession();
    }, 60000);
    // تغيير الجلسة من تاب تاني (زي ما onAuthStateChange بيعمل): بنقرا الجلسة الجديدة
    window.addEventListener('storage', (event) => {
      if (event.key !== SESSION_KEY) return;
      if (!event.newValue) {
        current = null;
        stopRealtime();
        setStatus({ signedIn: false, email: '', needsSignIn: false, realtime: false });
        return;
      }
      readSession();
      if (current && !status.needsSignIn) reconnectRealtime();
    });
  }
  subscribe(() => {
    // أي تعديل محلي بيتسجل كمستني، وبيتبعت لوحده بعد ثانيتين
    if (!current || status.needsSignIn) return;
    const nextPending = readDirty() + 1;
    setDirty(nextPending);
    setStatus({ pending: nextPending });
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => { timer = null; void run(); }, 1200);
  });
  const run = async () => {
    if (!current || status.needsSignIn) return;
    if (status.busy) return;
    lastRunAt = Date.now();
    await syncNow();
  };
  document.addEventListener('visibilitychange', () => {
    // رجع للتطبيق: بنسحب آخر حاجة على طول
    if (document.visibilityState === 'visible') {
      reconnectRealtime();
      if (Date.now() - lastRunAt > 10000) void run();
      else void pullChanges();
    }
  });
  if (current) void run();
  // بديل الاشتراك: كل ٨ ثواني بيسأل عن آخر وقت تعديل، ولو اتغير بيسحب على طول
  if (intervalId === null) {
    intervalId = window.setInterval(() => {
      if (!current || status.needsSignIn || document.visibilityState !== 'visible' || status.busy) return;
      // الاشتراك شغال ووصلت أحداث قريب: مش محتاجين السؤال
      if (rtAlive && Date.now() - rtLastEventAt < 120000) return;
      void pullIfChanged();
    }, FAST_PULL_MS);
  }
}


// ---------- التحديث اللحظي ----------
// اشتراك مباشر (Realtime) على جداول سوبابيز: أي حفظ أو تعديل أو حذف على جهاز بيوصل للجهاز التاني في نفس اللحظة.
// لو الاشتراك وقع أو الشبكة قفلته، فيه سحب سريع كل ٨ ثواني بيسأل بس عن آخر وقت تعديل، وبيجيب البيانات لما تلاقيه اتغير.
const REALTIME_SOCKET = `${URL_BASE.replace(/^http/, 'ws')}/realtime/v1/websocket`;
const REALTIME_TABLES = [...COLLECTIONS.map((entry) => entry.table), 'other_rows'];
const FAST_PULL_MS = 8000;
let rtSocket: WebSocket | null = null;
let rtRef = 0;
let rtHeartbeat: number | null = null;
let rtRetry: number | null = null;
let rtAlive = false;
let rtTries = 0;
let rtLastEventAt = 0;
let pullTimer: number | null = null;
let pulling = false;
const stamps: Record<string, string> = {};

const collectionOfTable = (table: string) => COLLECTIONS.find((entry) => entry.table === table)?.name || '';

async function pullChanges(collection?: string) {
    if (!current || status.needsSignIn) return;
    if (pulling) { schedulePull(collection, 1200); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    pulling = true;
    try {
        const token = await ensureToken();
        if (!token) return;
        if (collection) {
            const entry = COLLECTIONS.find((item) => item.name === collection);
            if (entry) await pullCollection(token, entry.name, entry.table);
            else await pullOther(token);
        } else {
            for (const entry of COLLECTIONS) await pullCollection(token, entry.name, entry.table);
            await pullOther(token);
        }
        const stampText = stampNow();
        setStatus({ lastSync: stampText, lastError: '' });
        saveJSON(STATE_KEY, { lastSync: stampText });
    } catch (error) {
        dbg(`سحب سريع فشل: ${String(error).slice(0, 120)}`);
    } finally {
        pulling = false;
    }
}

function schedulePull(collection?: string, delay = 400) {
    if (typeof window === 'undefined') return;
    if (pullTimer) window.clearTimeout(pullTimer);
    pullTimer = window.setTimeout(() => { pullTimer = null; void pullChanges(collection); }, delay);
}

function sendRealtime(topic: string, event: string, payload: Row) {
    if (!rtSocket || rtSocket.readyState !== 1) return;
    try { rtSocket.send(JSON.stringify({ topic, event, payload, ref: String(++rtRef) })); } catch (error) { /* ignore */ }
}

function stopRealtime() {
    if (rtHeartbeat) { window.clearInterval(rtHeartbeat); rtHeartbeat = null; }
    if (rtRetry) { window.clearTimeout(rtRetry); rtRetry = null; }
    rtAlive = false;
    setStatus({ realtime: false });
    const socket = rtSocket;
    rtSocket = null;
    if (socket) { try { socket.close(); } catch (error) { /* ignore */ } }
}

function scheduleRealtime() {
    if (!current || status.needsSignIn || rtRetry || typeof window === 'undefined') return;
    rtTries += 1;
    const wait = Math.min(60000, 2000 * rtTries);
    rtRetry = window.setTimeout(() => { rtRetry = null; connectRealtime(); }, wait);
}

// سبب وقوف الاشتراك بكلام قصير: عشان لقطة شاشة واحدة تقول المشكلة فين
function realtimeNote(raw: string) {
    const text = String(raw || '').trim();
    if (!text) return 'مش شغال';
    if (/unauthor|jwt|token|401|403/i.test(text)) return 'مرفوض: الجلسة أو المفتاح';
    if (/publication|not\s*(found|added|enabled)|unable to subscribe|realtime.*(disabled|not)/i.test(text)) return 'الجداول مش منشورة للاشتراك';
    if (/tenant|project|quota|plan/i.test(text)) return 'مشكلة في المشروع نفسه';
    if (/network|failed|refused/i.test(text)) return 'الشبكة قافلة السوكت';
    return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

// إعادة توصيل الاشتراك بالتوكن الحالي (بعد تجديد الاشتراك أو لو وقع)
function reconnectRealtime() {
    if (!current || status.needsSignIn) return;
    if (rtSocket && rtAlive) return;
    const old = rtSocket;
    rtSocket = null;
    if (old) { try { old.close(); } catch (error) { /* ignore */ } }
    if (rtRetry) { window.clearTimeout(rtRetry); rtRetry = null; }
    rtTries = 0;
    connectRealtime();
}

function connectRealtime() {
    if (!current || typeof WebSocket === 'undefined' || rtSocket) return;
    const token = current.access_token;
    let socket: WebSocket;
    try {
        // ممنوع vsn=1.0 هنا: بوابة سوبابيز بترفض الـ handshake بـ 403 لو موجودة، والسوكت ما بيفتحش خالص.
        // من غيرها السوكت بيفتح وبروتوكول Phoenix v1 (رسايل object) شغال عادي.
        socket = new WebSocket(`${REALTIME_SOCKET}?apikey=${encodeURIComponent(ANON_KEY)}`);
    } catch (error) {
        scheduleRealtime();
        return;
    }
    rtSocket = socket;
    socket.onopen = () => {
        dbg('realtime بيوصل');
        sendRealtime('realtime:abbasi', 'phx_join', {
            config: { postgres_changes: REALTIME_TABLES.map((table) => ({ event: '*', schema: 'public', table })) },
            access_token: token,
        });
        if (rtHeartbeat) window.clearInterval(rtHeartbeat);
        rtHeartbeat = window.setInterval(() => sendRealtime('phoenix', 'heartbeat', {}), 25000);
    };
    socket.onmessage = (event) => {
        let message: Row;
        try { message = JSON.parse(String(event.data)) as Row; } catch (error) { return; }
        const kind = String(message.event || '');
        if (kind === 'postgres_changes') {
            const data = ((message.payload || {}).data || message.payload || {}) as Row;
            const table = String(data.table || '');
            rtAlive = true;
            rtTries = 0;
            rtLastEventAt = Date.now();
            dbg(`realtime ${table} ${String(data.type || '')}`);
            schedulePull(collectionOfTable(table));
            return;
        }
        if (kind === 'phx_reply') {
            const state = String((message.payload || {}).status || '');
            if (state === 'ok') { rtAlive = true; rtTries = 0; rtLastEventAt = Date.now(); setStatus({ realtime: true, rtNote: '' }); dbg('realtime متصل'); }
            else {
                // الرفض غالبًا توكن قديم: بنقفل، بنجدد الجلسة، وبنجرب تاني
                rtAlive = false;
                const reason = String(((message.payload || {}).response || {}).reason || (message.payload || {}).reason || '').slice(0, 120);
                setStatus({ realtime: false, rtNote: realtimeNote(reason || 'مرفوض') });
                dbg(`realtime رفض: ${JSON.stringify(message.payload).slice(0, 140)}`);
                const dead = rtSocket;
                rtSocket = null;
                if (dead) { try { dead.close(); } catch (error) { /* ignore */ } }
                void refreshSession().then(() => scheduleRealtime());
            }
            return;
        }
        if (kind === 'phx_error' || kind === 'phx_close') rtAlive = false;
    };
    socket.onclose = (event) => {
        rtAlive = false;
        const code = Number(event && event.code) || 0;
        const reason = String((event && event.reason) || '').slice(0, 80);
        dbg(`realtime اتقفل ${code} ${reason}`);
        setStatus({ realtime: false, rtNote: realtimeNote(reason || `اتقفل (${code})`) });
        if (rtHeartbeat) { window.clearInterval(rtHeartbeat); rtHeartbeat = null; }
        if (rtSocket === socket) rtSocket = null;
        dbg('realtime اتقفل');
        scheduleRealtime();
    };
    socket.onerror = () => { try { socket.close(); } catch (error) { /* ignore */ } };
}

// فحص رخيص: آخر وقت تعديل بس، والسحب الكامل لما يحصل فرق
async function pullIfChanged() {
    if (!current || status.needsSignIn || pulling) return;
    const token = await ensureToken();
    if (!token) return;
    const dirty = new Set<string>();
    const check = async (table: string) => {
        try {
            const response = await apiFetch(`/rest/v1/${table}?select=updated_at&order=updated_at.desc&limit=1`);
            if (!response.ok) return '';
            const rows = (await response.json()) as Row[];
            return rows.length ? String(rows[0].updated_at || '') : '';
        } catch (error) {
            return '';
        }
    };
    for (const entry of COLLECTIONS) {
        const newest = await check(entry.table);
        if (newest && stamps[entry.name] !== newest) { stamps[entry.name] = newest; dirty.add(entry.name); }
    }
    const otherNewest = await check('other_rows');
    if (otherNewest && stamps.other_rows !== otherNewest) { stamps.other_rows = otherNewest; dirty.add('other_rows'); }
    if (dirty.size === 0) return;
    dbg(`في جديد: ${[...dirty].join(',')}`);
    await pullChanges(dirty.size === 1 && !dirty.has('other_rows') ? [...dirty][0] : undefined);
}

// ---------- نسخة محلية قبل أي مزامنة، وأعداد الجهاز مقابل السيرفر ----------
const PRESYNC_META = 'abbasi-sync-presync-meta';
const PRESYNC_DB = 'abbasi-backups';
const PRESYNC_STORE = 'snapshots';

const allCollectionNames = () => [...COLLECTIONS.map((entry) => entry.name), ...OTHER];

export function localCounts() {
  const out: Record<string, number> = {};
  for (const name of allCollectionNames()) {
    try { out[name] = (getRows(name) as Row[]).length; } catch (error) { out[name] = 0; }
  }
  return out;
}

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PRESYNC_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PRESYNC_STORE)) db.createObjectStore(PRESYNC_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbPut(key: string, value: Row) {
  const db = await idbOpen();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PRESYNC_STORE, 'readwrite');
    tx.objectStore(PRESYNC_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function idbGet(key: string): Promise<Row | null> {
  const db = await idbOpen();
  const value = await new Promise<Row | null>((resolve, reject) => {
    const tx = db.transaction(PRESYNC_STORE, 'readonly');
    const request = tx.objectStore(PRESYNC_STORE).get(key);
    request.onsuccess = () => resolve((request.result as Row) || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}

// نسخة كاملة من الجهاز قبل المزامنة، في IndexedDB (مساحة أكبر من localStorage)
export async function snapshotLocal(label: string) {
  try {
    const data = exportAll();
    const counts = localCounts();
    const at = new Date().toISOString();
    await idbPut('latest', { at, label, data });
    saveJSON(PRESYNC_META, { at, label, counts });
    dbg(`نسخة محلية (${label}): ${JSON.stringify(counts)}`);
    return true;
  } catch (error) {
    dbg(`مش قادر أحفظ نسخة محلية: ${String(error).slice(0, 120)}`);
    return false;
  }
}

export async function readLatestSnapshot() {
  try {
    const saved = await idbGet('latest');
    if (!saved || !saved.data) return null;
    return { at: String(saved.at || ''), label: String(saved.label || ''), data: String(saved.data) };
  } catch (error) {
    return null;
  }
}

export function preSyncInfo() {
  const meta = loadJSON<Row | null>(PRESYNC_META, null);
  if (!meta || !meta.at) return null;
  return { at: String(meta.at), label: String(meta.label || ''), counts: (meta.counts || {}) as Record<string, number> };
}

export async function restorePreSync() {
  try {
    const saved = await idbGet('latest');
    if (!saved || !saved.data) return { ok: false as const, message: 'مفيش نسخة محلية محفوظة على الجهاز.' };
    const parsed = JSON.parse(String(saved.data)) as Row;
    const collections = (parsed.collections || {}) as Row;
    replaceAll(collections as any);
    return { ok: true as const, message: `رجعت نسخة الجهاز اللي قبل المزامنة (${String(saved.at || '').slice(0, 16).replace('T', ' ')}). اقفل التطبيق وافتحه، وبعدها اعمل مزامنة عشان اللي رجع يترفع.` };
  } catch (error) {
    return { ok: false as const, message: 'النسخة المحفوظة مش مقروءة.' };
  }
}

// عدّ الصفوف على السيرفر — قراءة بس، من غير أي كتابة
export async function serverCounts() {
  if (!current || status.needsSignIn) return null;
  const out: Record<string, number> = {};
  try {
    for (const entry of COLLECTIONS) {
      const response = await apiFetch(`/rest/v1/${entry.table}?select=id`, { headers: { Prefer: 'count=exact', Range: '0-0' } });
      const range = response.headers.get('content-range') || '';
      const total = Number(String(range).split('/')[1]);
      out[entry.name] = Number.isFinite(total) ? total : -1;
    }
    for (const name of OTHER) {
      const response = await apiFetch(`/rest/v1/other_rows?select=id&collection=eq.${encodeURIComponent(name)}`, { headers: { Prefer: 'count=exact', Range: '0-0' } });
      const range = response.headers.get('content-range') || '';
      const total = Number(String(range).split('/')[1]);
      out[name] = Number.isFinite(total) ? total : -1;
    }
    return out;
  } catch (error) {
    dbg(`عدّ السيرفر فشل: ${String(error).slice(0, 120)}`);
    return null;
  }
}

// ---------- فروق المخزون: أنهي أصناف كميتها عندنا مختلفة عن السيرفر ----------
const normKey = (value: string) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
const qtyOfDetail = (detail: string, fallback: number) => {
  const match = /المتاح\s*(\d+)/.exec(String(detail || ''));
  return match ? Number(match[1]) : fallback;
};

export async function stockDiff() {
  if (!current || status.needsSignIn) return null;
  try {
    const response = await apiFetch('/rest/v1/stock?select=id,payload,updated_at&deleted=eq.false');
    if (!response.ok) return null;
    const remote = (await response.json()) as Row[];
    const local = getRows('stock') as Row[];
    const byKey = new Map(local.map((row) => [normKey(String(row.title ?? '')), row]));
    const out: Array<{ title: string; local: number | null; server: number; localAt: string; serverAt: string }> = [];
    for (const item of remote) {
      const payload = (item.payload || {}) as Row;
      const title = String(payload.title ?? '');
      const serverQty = qtyOfDetail(String(payload.detail ?? ''), Number(payload.qty ?? payload.available ?? 0) || 0);
      const mine = byKey.get(normKey(title));
      if (!mine) {
        if (serverQty > 0) out.push({ title, local: null, server: serverQty, localAt: '', serverAt: String(item.updated_at || '') });
        continue;
      }
      const localQty = qtyOfDetail(String(mine.detail ?? ''), Number(mine.qty ?? 0) || 0);
      if (localQty !== serverQty) out.push({ title, local: localQty, server: serverQty, localAt: String(mine.updated_at || ''), serverAt: String(item.updated_at || '') });
    }
    return out;
  } catch (error) {
    dbg(`فروق المخزون فشلت: ${String(error).slice(0, 120)}`);
    return null;
  }
}

export function markDeleted(collection: string, id: string) {
  addTombstone(collection, id);
  clearTombstone(collection, id);
  addTombstone(collection, id);
}
