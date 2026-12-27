import React, { useEffect, useState } from 'react';
import { Icon, SectionCard } from './shared';
import { getStatus, localCounts, preSyncInfo, restoreFromServer, restorePreSync, serverCounts, signIn, signOut, signUp, startSync, stockDiff, subscribeSync, syncNow } from './sync';

// بصمة النسخة اللي الجهاز شغال عليها (بتتكتب وقت البيلد)
const appBuild = () => {
    try {
        const meta = document.querySelector('meta[name="app-build"]');
        return meta ? String(meta.getAttribute('content') || '') : 'غير معروفة';
    } catch (error) {
        return 'غير معروفة';
    }
};

// «قبل كام ثانية» لآخر تغيير وصل من جهاز تاني
const secondsAgo = (at: number) => {
    const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
    if (seconds < 60) return `${seconds} ثانية`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} دقيقة`;
    return `${Math.round(minutes / 60)} ساعة`;
};

const COUNT_NAMES: Array<[string, string]> = [
    ['products', 'الأصناف'],
    ['stock', 'المخزون'],
    ['customers', 'العملاء'],
    ['suppliers', 'الموردين'],
    ['invoices', 'الفواتير'],
    ['payments', 'المدفوعات'],
    ['orders', 'الطلبيات'],
    ['purchases', 'المشتريات'],
    ['reps', 'المناديب'],
    ['categories', 'الأقسام'],
    ['price_log', 'سجل الأسعار'],
    ['returns', 'المرتجعات'],
    ['charges', 'مبالغ مضافة'],
];

export function SyncScreen() {
    const [status, setLocal] = useState(getStatus());
    const [, tick] = useState(0);
    const [email, setEmail] = useState(getStatus().email || '');
    const [password, setPassword] = useState('');
    const [note, setNote] = useState('');
    const [mode, setMode] = useState<'in' | 'up'>('in');
    const [restoreOpen, setRestoreOpen] = useState(false);
    const [counts, setCounts] = useState<{ local: Record<string, number>; server: Record<string, number> | null }>({ local: localCounts(), server: null });
    const [countsBusy, setCountsBusy] = useState(false);
    const [countsNote, setCountsNote] = useState('');
    const [snapshot, setSnapshot] = useState(preSyncInfo());
    const [snapConfirm, setSnapConfirm] = useState(false);
    const [diff, setDiff] = useState<Array<{ title: string; local: number | null; server: number; localAt: string; serverAt: string }> | null>(null);
    const [diffBusy, setDiffBusy] = useState(false);
    const [restoreBusy, setRestoreBusy] = useState(false);

    useEffect(() => {
        startSync();
        const off = subscribeSync(() => {
            setLocal({ ...getStatus() });
            const info = preSyncInfo();
            setSnapshot((current) => (current && info && current.at === info.at ? current : info));
        });
        setLocal({ ...getStatus() });
        // بنحدّث «قبل كام ثانية» كل ثانية
        const timer = window.setInterval(() => tick((value) => value + 1), 1000);
        // الجلسة انتهت: بنحط إيميله جاهز عشان يسجّل دخول تاني بضغطة
        if (getStatus().needsSignIn && getStatus().email) setEmail((current) => current || getStatus().email);
        return () => { off(); window.clearInterval(timer); };
    }, []);

    // أول ما الجلسة تنتهي: الإيميل بيتحط جاهز في الخانة عشان يدوس دخول وبس
    useEffect(() => {
        if (!status.needsSignIn) return;
        const saved = getStatus().email || '';
        if (saved) setEmail((current) => current || saved);
    }, [status.needsSignIn]);

    const compare = async () => {
        setCountsBusy(true);
        setCountsNote('');
        const local = localCounts();
        const server = await serverCounts();
        setCounts({ local, server });
        setCountsBusy(false);
        setCountsNote(server ? '' : 'مش قادر أقرا أعداد السيرفر دلوقتي.');
    };

    const compareStock = async () => {
        setDiffBusy(true);
        const rows = await stockDiff();
        setDiff(rows || []);
        setDiffBusy(false);
        setNote(rows ? '' : 'مش قادر أقرا مخزون السيرفر دلوقتي.');
    };

    const doRestore = async () => {
        const result = await restorePreSync();
        setSnapConfirm(false);
        setSnapshot(preSyncInfo());
        setCounts({ local: localCounts(), server: counts.server });
        setNote(result.message);
    };

    const submit = async () => {
        if (!email.trim() || !password) {
            setNote('اكتب الإيميل وكلمة السر.');
            return;
        }
        setNote('بيتم الاتصال…');
        const result = mode === 'in' ? await signIn(email.trim(), password) : await signUp(email.trim(), password);
        if (!result.ok) {
            setNote('');
            return;
        }
        if ('confirm' in result && result.confirm) {
            setNote('اتعمل حساب. افتح لينك التأكيد اللي في الإيميل وبعدها سجّل دخول.');
            return;
        }
        setNote('تم الدخول. بنشوف اللي على السيرفر…');
        const synced = await syncNow();
        if (!synced.ok) {
            setNote(synced.message || '');
        } else if ('mode' in synced && synced.mode === 'restore') {
            setNote(`الجهاز ده كان لسه على الكتالوج من غير شغل، فنزّلنا اللي على السيرفر (${synced.replaced} صف) ومش رفعنا أي حاجة من الجهاز.`);
        } else {
            setNote('تم الدخول والمزامنة.');
        }
    };

    return (
        <>
            <div className="ds-hero is-light">
                <div className="ds-hero-top">
                    <span className="ds-hero-ico"><Icon name="users" size={22} /></span>
                    <span className="ds-hero-chip">مزامنة الأجهزة</span>
                </div>
                <p className="ds-hero-title">نفس البيانات على التليفون واللابتوب</p>
                <p className="ds-hero-sub">الشغل بيفضل على الجهاز زي ما هو، والمزامنة بتحصل لوحدها في الخلفية: بعد أي تعديل، وأول ما أي جهاز تاني يعدّل حاجة، وكل ما ترجع للتطبيق، وكل 8 ثواني لو الاشتراك المباشر وقع.</p>
            </div>

            <SectionCard
                title={status.needsSignIn ? 'الجلسة انتهت' : status.signedIn ? 'متصل' : 'تسجيل الدخول'}
                chip={status.email || 'مش مسجّل'}
                lead={status.signedIn ? 'أي تعديل بترفعه بيتبعت، وأي تعديل من جهاز تاني بينزل عندك.' : 'سجّل دخول بنفس الحساب على كل أجهزتك عشان تشوف نفس الأصناف والكميات.'}
            >
                {(status.needsSignIn || !status.signedIn) && (
                    <>
                        {status.needsSignIn && (
                            <div className="ds-catnote is-warn">{`جلسة الدخول انتهت (آخر مزامنة ناجحة: ${status.lastSync || 'من فترة'}). البيانات اللي على الجهاز زي ما هي — سجّل دخول تاني والمزامنة هترجع لوحدها.`}</div>
                        )}
                        <label className="ds-field">
                            <span className="ds-field-label">الإيميل</span>
                            <input className="ds-input" dir="ltr" type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setNote(''); }} placeholder="name@example.com" />
                        </label>
                        <label className="ds-field">
                            <span className="ds-field-label">كلمة السر</span>
                            <input className="ds-input" dir="ltr" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(event) => { setPassword(event.target.value); setNote(''); }} placeholder="••••••••" />
                        </label>
                        <div className="ds-edit-actions">
                            <button type="button" className="file-button" onClick={submit} disabled={status.busy}>{status.busy ? 'بيتم…' : mode === 'in' ? (status.needsSignIn ? 'سجّل دخول تاني' : 'دخول') : 'إنشاء حساب'}</button>
                            <button type="button" className="ds-link-btn" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setNote(''); }}>{mode === 'in' ? 'معنديش حساب — أعمل واحد' : 'عندي حساب — دخول'}</button>
                        </div>
                    </>
                )}

                {status.signedIn && !status.needsSignIn && (
                    <>
                        <div className="ds-edit-actions">
                            <button type="button" className="file-button" onClick={() => { void syncNow(); }} disabled={status.busy}>{status.busy ? 'بيزامن…' : 'زامن دلوقتي'}</button>
                            <button type="button" className="ds-link-btn" onClick={() => { setRestoreOpen(true); setNote(''); }} disabled={status.busy}>استعادة من السيرفر</button>
                            <button type="button" className="ds-link-btn" onClick={() => { signOut(); setNote(''); }}>خروج من الحساب</button>
                        </div>
                        {restoreOpen && (
                            <div className="ds-confirm-block" role="alertdialog" aria-label="تأكيد الاستعادة من السيرفر">
                                <div className="ds-confirm">
                                    <div className="ds-confirm-icon" aria-hidden="true"><Icon name="users" size={26} /></div>
                                    <b className="ds-confirm-title">هتنزّل شغل السيرفر وتحلّ محل اللي على الجهاز؟</b>
                                    <p className="ds-confirm-note">اللي على الجهاز هيتشال ويتحل محله اللي على السيرفر. دي بتنزّل بس — مش بترفع أي حاجة من الجهاز للسيرفر. النسخة القديمة بتتحفظ على الجهاز للطوارئ.</p>
                                    <div className="ds-confirm-actions">
                                        <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setRestoreOpen(false)} disabled={restoreBusy}>إلغاء</button>
                                        <button
                                            type="button"
                                            className="ds-danger-solid"
                                            disabled={restoreBusy}
                                            onClick={async () => {
                                                setRestoreBusy(true);
                                                const result = await restoreFromServer();
                                                setRestoreBusy(false);
                                                setRestoreOpen(false);
                                                setNote(result.ok ? `اتنزّل ${result.replaced} صف من السيرفر، والجهاز بقى نسخة منه.` : (result.message || ''));
                                            }}
                                        >
                                            {restoreBusy ? 'بيستعيد…' : 'أيوه، استعيد'}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {status.needsSignIn && (
                    <button type="button" className="ds-link-btn" onClick={() => { signOut(); setEmail(''); setPassword(''); setNote(''); }}>خروج من الحساب</button>
                )}

                <div className="ds-sync-state">
                    <div className="ds-sync-group">
                        <b className="ds-sync-head">المزامنة</b>
                        <span className={`ds-sync-line${status.signedIn && !status.needsSignIn ? ' is-ok' : status.needsSignIn ? ' is-bad' : ''}`}>{`الحالة: ${status.needsSignIn ? 'محتاج تسجيل دخول تاني' : status.signedIn ? (status.busy ? 'بيزامن' : 'متصل') : 'شغال من الجهاز بس'}`}</span>
                        <span className="ds-sync-line">{status.lastSync ? `آخر مزامنة: ${status.lastSync}` : 'لسه مزامنة ماحصلتش'}</span>
                        <span className="ds-sync-line">{status.pending > 0 ? `التعديلات المستنية: ${status.pending} لسه ما اترفعوش` : 'التعديلات المستنية: مفيش — كله اترفع'}</span>
                        <span className="ds-sync-line">{status.online ? 'النت: شغال' : 'النت: مفيش — الشغل شغال عادي'}</span>
                        {status.retryIn > 0 && <span className="ds-sync-line">{`هيحاول تاني بعد ${status.retryIn} ثانية`}</span>}
                        {status.stampGuard && <span className="ds-sync-line is-bad">{'المزامنة دي اشتغلت بحماية زيادة: صفوف على الجهاز من غير تاريخ مااتلمستش من نسخة السيرفر. المزامنة الجاية تكمّل الترقيم وترجع عادي.'}</span>}
                    </div>
                    <div className="ds-sync-group">
                        <b className="ds-sync-head">الاشتراك المباشر</b>
                        <span className={`ds-sync-line${status.realtime ? ' is-ok' : ''}`}>{status.needsSignIn ? 'واقف لحد ما تسجّل دخول تاني' : status.realtime ? 'شغال — التغيير بيوصل في نفس اللحظة' : 'مش شغال — بنسحب كل 8 ثواني بدلًا منه'}</span>
                        {!status.realtime && !status.needsSignIn && status.rtNote && (
                            <span className="ds-sync-line is-bad">{`السبب: ${status.rtNote}`}</span>
                        )}
                        <span className="ds-sync-line">{status.lastRemoteMs ? `آخر تغيير من جهاز تاني: قبل ${secondsAgo(status.lastRemoteMs)}` : 'آخر تغيير من جهاز تاني: لسه ماجاش'}</span>
                    </div>
                    <span className="ds-sync-build">{`نسخة التطبيق: ${appBuild()}`}</span>
                </div>

                <div className="ds-sync-group ds-sync-counts">
                    <b className="ds-sync-head">أعداد البيانات</b>
                    <button type="button" className="file-button" onClick={compare} disabled={countsBusy}>{countsBusy ? 'بيعد…' : 'قارن الأعداد مع السيرفر'}</button>
                    {countsNote && <span className="ds-sync-line is-bad">{countsNote}</span>}
                    {COUNT_NAMES.map(([name, label]) => (
                        <span className="ds-sync-line" key={name}>{`${label}: على الجهاز ${counts.local[name] ?? 0}${counts.server ? ` · على السيرفر ${counts.server[name] ?? 0}` : ''}`}</span>
                    ))}
                    <button type="button" className="file-button" onClick={compareStock} disabled={diffBusy}>{diffBusy ? 'بيقارن…' : 'قارن المخزون مع السيرفر'}</button>
                    {diff && diff.length === 0 && <span className="ds-sync-line is-ok">المخزون زي السيرفر بالظبط.</span>}
                    {diff && diff.length > 0 && (
                        <>
                            <span className="ds-sync-line is-bad">{`فيه ${diff.length} صنف كميته مختلفة عن السيرفر:`}</span>
                            {diff.slice(0, 25).map((row) => (
                                <span className="ds-sync-line" key={row.title}>{`${row.title}: جهاز ${row.local === null ? 'مش موجود' : row.local} · سيرفر ${row.server}`}</span>
                            ))}
                            {diff.length > 25 && <span className="ds-sync-line">{`و${diff.length - 25} كمان`}</span>}
                        </>
                    )}
                    {snapshot ? (
                        <>
                            <span className="ds-sync-line">{`نسخة محلية محفوظة: ${snapshot.at.slice(0, 16).replace('T', ' ')} (${snapshot.label})`}</span>
                            {snapConfirm ? (
                                <div className="ds-edit-actions">
                                    <button type="button" className="ds-link-btn ds-confirm-cancel" onClick={() => setSnapConfirm(false)}>إلغاء</button>
                                    <button type="button" className="ds-danger-solid" onClick={doRestore}>أيوه، رجّعها</button>
                                </div>
                            ) : (
                                <button type="button" className="ds-link-btn" onClick={() => setSnapConfirm(true)}>رجّع نسخة ما قبل المزامنة</button>
                            )}
                        </>
                    ) : (
                        <span className="ds-sync-line">مفيش نسخة محلية محفوظة لسه.</span>
                    )}
                </div>
                {note && note !== status.lastError && <div className="ds-catnote">{note}</div>}
                {status.lastError && <div className="ds-catnote">{status.lastError}</div>}
            </SectionCard>
        </>
    );
}
