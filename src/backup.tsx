import React, { useRef, useState } from 'react';
import { FileButton } from '@app/files';
import { exportAll, getSavedAt, importAll } from './store';
import { preSyncInfo, readLatestSnapshot } from './sync';

export function BackupCard() {
    const inputRef = useRef<HTMLInputElement | null>(null);
    const [note, setNote] = useState('');
    const [snap, setSnap] = useState(preSyncInfo());
    const localDay = (value: string) => {
        const when = new Date(value);
        return `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
    };
    const today = localDay(new Date().toISOString());
    const snapToday = !!snap && localDay(String(snap.at)) === today;

    React.useEffect(() => { setSnap(preSyncInfo()); }, []);

    // نسخة اليوم التلقائية: موجودة على الجهاز دايمًا، والزرار بينزّلها كملف يقدر يحفظه
    const downloadAuto = async () => {
        const saved = await readLatestSnapshot();
        if (!saved) { setNote('مفيش نسخة تلقائية على الجهاز لسه.'); return; }
        try {
            const blob = new Blob([saved.data], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            const when = new Date(saved.at);
            const day = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
            link.download = `abbasi-backup-${day}-auto.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            setNote('اتنزلت نسخة اليوم. احفظها بره التطبيق (واتساب لنفسك أو درايف).');
        } catch (error) {
            setNote('مش قادر أنزّل النسخة.');
        }
    };

    const download = () => {
        try {
            const text = exportAll();
            const blob = new Blob([text], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const d = new Date();
            const name = `abbasi-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
            const link = document.createElement('a');
            link.href = url;
            link.download = name;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            setNote('اتنزلت نسخة على جهازك. احفظها في مكان آمن.');
        } catch (error) {
            setNote('مش قادر أعمل النسخة. جرب تاني.');
        }
    };

    // تشخيص التخزين: بيصدّر كل مفاتيح الجهاز وكل قواعد IndexedDB في ملف واحد (قراءة بس)
    const dumpStorage = async () => {
        try {
            const out: Record<string, unknown> = { at: new Date().toISOString(), origin: location.origin, local: {}, idb: {} as Record<string, unknown> };
            const local: Record<string, string | null> = {};
            for (let i = 0; i < localStorage.length; i += 1) {
                const key = localStorage.key(i);
                if (key) local[key] = localStorage.getItem(key);
            }
            out.local = local;
            const dbs = await (indexedDB as unknown as { databases?: () => Promise<Array<{ name?: string }>> }).databases?.() || [];
            const idb: Record<string, unknown> = {};
            for (const info of dbs) {
                const name = String(info.name || '');
                if (!name) continue;
                const db = await new Promise<IDBDatabase>((resolve, reject) => {
                    const request = indexedDB.open(name);
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => reject(request.error);
                });
                const stores: Record<string, unknown> = {};
                for (const store of Array.from(db.objectStoreNames)) {
                    stores[store] = await new Promise((resolve) => {
                        try {
                            const tx = db.transaction(store, 'readonly');
                            const object = tx.objectStore(store);
                            const keys = object.getAllKeys();
                            const vals = object.getAll();
                            vals.onsuccess = () => resolve({ keys: keys.result, values: vals.result });
                            vals.onerror = () => resolve(null);
                        } catch (error) { resolve(null); }
                    });
                }
                idb[name] = stores;
                db.close();
            }
            out.idb = idb;
            const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const d = new Date();
            const link = document.createElement('a');
            link.href = url;
            link.download = `abbasi-storage-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            setNote('اتنزل ملف التشخيص. ابعته زي ما هو.');
        } catch (error) {
            setNote('مش قادر أعمل ملف التشخيص.');
        }
    };

    const restore = async (file: File | undefined) => {
        if (!file) return;
        try {
            const text = await file.text();
            const result = importAll(text);
            setNote(`اترجع ${result.products} صنف من الملف. اقفل التطبيق وافتحه تشوف القايمة.`);
        } catch (error) {
            setNote('الملف مش مقروء أو مش نسخة من التطبيق.');
        }
    };

    return (
        <section className="ds-card">
            <div className="ds-card-head">
                <h2 className="ds-card-title">نسخة احتياطية</h2>
                {getSavedAt() ? <span className="ds-chip">آخر حفظ {getSavedAt()}</span> : null}
            </div>
            <p className="ds-lead">البيانات متخزنة على الموبايل ده بس. نزّل نسخة كل فترة، ولو غيّرت الموبايل رجّعها من الملف.</p>
            <p className={`ds-catnote${snapToday ? ' is-ok' : ' is-warn'}`}>
                {snap ? `نسخة تلقائية محفوظة على الجهاز: ${new Date(String(snap.at)).toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} (${snap.label}). ${snapToday ? 'دي نسخة النهاردة — نزّلها واحفظها بره التطبيق.' : 'دي مش نسخة النهاردة — نزّلها برضه كنسخة احتياطية.'}` : 'لسه مفيش نسخة تلقائية. بتتعمل لوحدها أول ما تفتح التطبيق كل يوم.'}
            </p>
            <div className="ds-quick" style={{ gap: 8 }}>
                <FileButton onClick={download}>نزّل نسخة على الجهاز</FileButton>
                <FileButton onClick={() => inputRef.current && inputRef.current.click()}>رجّع من ملف</FileButton>
                <FileButton onClick={() => { void dumpStorage(); }}>نزّل تشخيص التخزين</FileButton>
                <FileButton onClick={() => { void downloadAuto(); }}>نزّل النسخة التلقائية</FileButton>
            </div>
            <input
                ref={inputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(event) => {
                    const file = event.target.files && event.target.files[0];
                    void restore(file);
                    event.target.value = '';
                }}
            />
            {note ? <p className="ds-empty-line">{note}</p> : null}
        </section>
    );
}
