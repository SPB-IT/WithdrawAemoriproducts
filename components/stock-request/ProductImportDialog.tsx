'use client';

import { ChangeEvent, useMemo, useState } from 'react';
import { ImportRow, parseImageName, parseImportWorkbook, readSheetNames } from '@/lib/stock-request/product-excel';
import { Modal, Spinner, primaryButton, secondaryButton } from './ui';
import ImportSheetGrid, { GridStatus } from './ImportSheetGrid';
import { apiFetch, errorMessage } from '@/lib/stock-request/client';

// ย่อรูปในเบราว์เซอร์ให้ไม่เกิน 1000px แล้วได้ data URL (ประหยัดขนาดส่งขึ้นเซิร์ฟเวอร์)
export function imageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('ใช้งานรูปไม่ได้'));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`เปิดรูป ${file.name} ไม่ได้`));
    };
    img.src = url;
  });
}

interface Props {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  existingCodes: Set<string>;
  categories: string[];
}

export default function ProductImportDialog({ open, onClose, onDone, existingCodes, categories }: Props) {
  // ข้อมูลทุกชีต (แก้ไขได้ในพรีวิว) — ชีตที่กำลังดูอยู่ใช้ rows
  const [sheetRows, setSheetRows] = useState<Record<string, ImportRow[]>>({});
  const [sheetErrors, setSheetErrors] = useState<Record<string, string>>({});
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [images, setImages] = useState<{ file: File; code: string; index: number }[]>([]);
  const [imageProgress, setImageProgress] = useState<{ done: number; total: number } | null>(null);

  const reset = () => {
    setSheetRows({});
    setSheetErrors({});
    setSheetNames([]);
    setActiveSheet('');
    setRows([]);
    setFileName('');
    setParseError(null);
    setPreviewOpen(false);
    setConfirmOpen(false);
    setPicked(new Set());
    setMessage(null);
    setErrors([]);
    setImages([]);
    setImageProgress(null);
  };

  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  // อ่านทุกชีตตั้งแต่ต้น แล้วเปิดพรีวิวที่ชีตแรกที่มีข้อมูล
  const onPickWorkbook = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setMessage(null);
    setErrors([]);
    const buffer = await file.arrayBuffer();
    const names = readSheetNames(buffer);
    const data: Record<string, ImportRow[]> = {};
    const errs: Record<string, string> = {};
    names.forEach((name) => {
      const parsed = parseImportWorkbook(buffer, name);
      data[name] = parsed.rows;
      if (parsed.error) errs[name] = parsed.error;
    });
    const first = names.find((name) => data[name].length > 0) ?? names[0] ?? '';
    setFileName(file.name);
    setSheetNames(names);
    setSheetRows(data);
    setSheetErrors(errs);
    setActiveSheet(first);
    setRows(data[first] ?? []);
    setParseError(errs[first] ?? (names.length === 0 ? 'ไม่พบชีตในไฟล์' : null));
    setPicked(new Set(names.filter((name) => data[name].length > 0)));
    setPreviewOpen(true);
  };

  // สลับชีต: เก็บการแก้ไขของชีตปัจจุบันก่อน แล้วโหลดชีตที่เลือก
  const switchSheet = (name: string) => {
    if (name === activeSheet) return;
    const next = { ...sheetRows, [activeSheet]: rows };
    setSheetRows(next);
    setActiveSheet(name);
    setRows(next[name] ?? []);
    setParseError(sheetErrors[name] ?? null);
  };

  // ข้อมูลล่าสุดของทุกชีต (รวมชีตที่กำลังเปิดอยู่)
  const latestSheets = useMemo(() => ({ ...sheetRows, [activeSheet]: rows }), [sheetRows, activeSheet, rows]);

  // ตรวจซ้ำในไฟล์ และสถานะรหัสที่มีอยู่แล้ว (เฉพาะชีตที่เปิดอยู่)
  const statuses: GridStatus[] = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((row) => counts.set(row.code, (counts.get(row.code) ?? 0) + 1));
    return rows.map((row) => {
      const warnings = [...row.warnings];
      if (row.code && (counts.get(row.code) ?? 0) > 1) warnings.push('รหัสซ้ำในไฟล์');
      if (!row.code) warnings.push('ไม่มีรหัส');
      if (!row.name) warnings.push('ไม่มีชื่อ');
      if (warnings.length) return { text: warnings.join(', '), tone: 'warn' };
      if (existingCodes.has(row.code)) return { text: 'มีอยู่แล้ว (อัปเดต)', tone: 'update' };
      return { text: 'เพิ่มใหม่', tone: 'new' };
    });
  }, [rows, existingCodes]);

  const hasBlocking = statuses.some((s) => s.tone === 'warn');
  const newCount = statuses.filter((s) => s.tone === 'new').length;
  const updateCount = statuses.filter((s) => s.tone === 'update').length;

  // จำนวนรายการในชีตที่เลือกเพื่อนำเข้า
  const pickedRows = useMemo(() => [...picked].flatMap((name) => latestSheets[name] ?? []), [picked, latestSheets]);

  const openConfirm = () => {
    setPicked((prev) => (prev.size ? prev : new Set([activeSheet])));
    setConfirmOpen(true);
  };

  const togglePick = (name: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const importRows = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const result = await apiFetch<{ created: number; updated: number; failed: { code: string; error: string }[] }>(
        '/admin/stock-request/api/products/bulk',
        {
          method: 'POST',
          json: {
            rows: pickedRows.map((row) => ({ code: row.code, name: row.name, category: row.category || null, unit: row.unit || null, qty: row.qty, price: row.price })),
          },
        },
      );
      setMessage(`เพิ่มใหม่ ${result.created} · อัปเดต ${result.updated}${result.failed.length ? ` · ไม่สำเร็จ ${result.failed.length}` : ''}`);
      setErrors(result.failed.map((f) => `${f.code}: ${f.error}`));
      setConfirmOpen(false);
      setPreviewOpen(false);
      setSheetRows({});
      setRows([]);
      onDone();
    } catch (err) {
      setMessage(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onPickImages = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    const next = files
      .map((file) => {
        const parsed = parseImageName(file.name);
        return parsed ? { file, code: parsed.code, index: parsed.index } : null;
      })
      .filter((item): item is { file: File; code: string; index: number } => item !== null);
    setImages(next);
  };

  const uploadImages = async () => {
    setBusy(true);
    setErrors([]);
    const failed: string[] = [];
    setImageProgress({ done: 0, total: images.length });
    for (let i = 0; i < images.length; i++) {
      const item = images[i];
      try {
        const dataUrl = await imageToDataUrl(item.file);
        await apiFetch('/admin/stock-request/api/products/images', { method: 'POST', json: { code: item.code, index: item.index, dataUrl } });
      } catch (err) {
        failed.push(`${item.file.name}: ${errorMessage(err)}`);
      }
      setImageProgress({ done: i + 1, total: images.length });
    }
    setErrors(failed);
    setMessage(`อัปโหลดรูปสำเร็จ ${images.length - failed.length} จาก ${images.length}`);
    setImageProgress(null);
    setImages([]);
    setBusy(false);
    onDone();
  };

  const matchedImages = images.filter((item) => existingCodes.has(item.code)).length;

  return (
    <>
      <Modal
        open={open && !previewOpen}
        onClose={close}
        title="นำเข้าสินค้าจาก Excel และรูป"
        footer={
          <div className="flex justify-end gap-2">
            {sheetNames.length > 0 && !previewOpen && (
              <button type="button" onClick={() => setPreviewOpen(true)} className={secondaryButton}>กลับไปพรีวิว</button>
            )}
            <button type="button" onClick={close} disabled={busy} className={secondaryButton}>ปิด</button>
          </div>
        }
      >
        <div className="space-y-6">
          {/* ── ขั้นที่ 1: ไฟล์สินค้า ── */}
          <section className="space-y-3">
            <h3 className="text-sm font-black text-slate-800">1) ไฟล์สินค้า (.xlsx)</h3>
            <p className="text-xs text-slate-500">คอลัมน์ที่ใช้: รหัสสินค้า · ชื่อสินค้า (หรือ “รายการ”) · หมวดหมู่ · หน่วย · จำนวน (หรือ “am”) · ราคาขาย (หรือ “ราคาขายAM”) ไฟล์ที่มีหลายชีตเลือกนำเข้าได้ทีละชีต</p>
            <input type="file" accept=".xlsx,.xls" onChange={onPickWorkbook} disabled={busy} className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-pink-50 file:px-3 file:py-2 file:font-bold file:text-pink-600" />
            {fileName && <p className="text-xs font-bold text-slate-500">ไฟล์: {fileName} · {sheetNames.length} ชีต</p>}
            {sheetNames.length > 0 && (
              <button type="button" onClick={() => setPreviewOpen(true)} className={`${primaryButton} w-full py-3`}>เปิดหน้าพรีวิว</button>
            )}
          </section>

          {/* ── ขั้นที่ 2: รูปสินค้า ── */}
          <section className="space-y-3 border-t border-pink-100 pt-5">
            <h3 className="text-sm font-black text-slate-800">2) รูปสินค้า</h3>
            <p className="text-xs text-slate-500">ตั้งชื่อไฟล์เป็นรหัสสินค้า เช่น <b>SP-0001.jpg</b> (รูปหลัก) หรือ <b>SP-0001_2.jpg</b> (รูปที่ 2) เลือกได้หลายไฟล์พร้อมกัน</p>
            <input type="file" accept="image/*" multiple onChange={onPickImages} disabled={busy} className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-pink-50 file:px-3 file:py-2 file:font-bold file:text-pink-600" />
            {images.length > 0 && (
              <>
                <p className="text-xs font-bold text-slate-600">
                  พบ {images.length} ไฟล์ · ตรงกับสินค้าที่มีอยู่ {matchedImages} · ไม่ตรง {images.length - matchedImages} (จะข้าม)
                </p>
                {imageProgress && <p className="text-xs font-bold text-pink-600">กำลังอัปโหลด {imageProgress.done}/{imageProgress.total}</p>}
                <div className="flex justify-end">
                  <button type="button" onClick={uploadImages} disabled={busy || matchedImages === 0} className={primaryButton}>
                    {busy && <Spinner className="h-4 w-4" />}
                    อัปโหลดรูปที่ตรงกัน {matchedImages} ไฟล์
                  </button>
                </div>
              </>
            )}
          </section>

          {message && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">✅ {message}</p>}
          {errors.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-auto rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      {/* ── หน้าพรีวิวเต็มจอ แบบชีต: ตารางอยู่บน แท็บชีตอยู่ล่างแบบ Excel ── */}
      {open && previewOpen && (
        <div className="fixed inset-x-0 bottom-0 top-0 z-[90] flex h-[100dvh] flex-col overflow-hidden bg-[#fdf4f7]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-pink-100 bg-white px-5 py-4 shadow-sm">
            <div>
              <h2 className="text-lg font-black text-slate-800">พรีวิวการนำเข้าสินค้า</h2>
              <p className="text-xs font-semibold text-slate-500">
                {fileName} · ชีต “{activeSheet}” · {rows.length} รายการ · เพิ่มใหม่ {newCount} · อัปเดตที่มีอยู่ {updateCount}
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPreviewOpen(false)} disabled={busy} className={secondaryButton}>กลับ</button>
              <button type="button" onClick={openConfirm} disabled={busy || hasBlocking || pickedRows.length === 0} className={primaryButton}>
                ยืนยันนำเข้า...
              </button>
            </div>
          </header>

          {parseError && <p className="bg-rose-50 px-5 py-2 text-sm font-bold text-rose-600">⚠️ {parseError}</p>}
          {hasBlocking && <p className="bg-amber-50 px-5 py-2 text-sm font-bold text-amber-700">มีแถวที่ไม่มีรหัส ชื่อ หรือรหัสซ้ำในชีตนี้ แก้ก่อนยืนยัน</p>}

          <div className="flex min-h-0 flex-1 flex-col p-3 sm:p-5">
            <ImportSheetGrid
              rows={rows}
              statuses={statuses}
              categories={categories}
              onChange={setRows}
              onRemove={(index) => setRows((prev) => prev.filter((_, i) => i !== index))}
            />
          </div>

          {/* แท็บชีตด้านล่าง (แบบ Excel) */}
          <nav className="flex shrink-0 items-end gap-1 overflow-x-auto border-t border-slate-300 bg-slate-200 px-2 pb-[env(safe-area-inset-bottom,0px)] pt-1 shadow-[0_-2px_6px_rgba(0,0,0,0.06)]" aria-label="ชีต">
            {sheetNames.map((name) => {
              const active = name === activeSheet;
              const count = (name === activeSheet ? rows : sheetRows[name] ?? []).length;
              const failed = Boolean(sheetErrors[name]);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => switchSheet(name)}
                  aria-current={active ? 'true' : undefined}
                  className={`shrink-0 rounded-t-lg border border-b-0 px-4 py-2 text-xs font-bold ${active ? 'border-slate-300 bg-white text-pink-700' : 'border-transparent bg-slate-300/60 text-slate-600 hover:bg-slate-300'}`}
                >
                  {name}
                  <span className="ml-1.5 text-[10px] text-slate-400">{failed ? 'ไม่มีข้อมูล' : count}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* ── กล่องเลือกชีตที่จะนำเข้า ── */}
      {/* ซ้อนเหนือหน้าพรีวิวเต็มจอ (z-90) */}
      <div className="relative z-[100]">
      <Modal
        open={open && previewOpen && confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="เลือกชีตที่จะนำเข้า"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmOpen(false)} disabled={busy} className={secondaryButton}>ยกเลิก</button>
            <button type="button" onClick={importRows} disabled={busy || pickedRows.length === 0} className={primaryButton}>
              {busy && <Spinner className="h-4 w-4" />}
              นำเข้า {pickedRows.length} รายการ
            </button>
          </div>
        }
      >
        <ul className="divide-y divide-pink-50 overflow-hidden rounded-xl ring-1 ring-pink-100">
          {sheetNames.map((name) => {
            const count = (latestSheets[name] ?? []).length;
            return (
              <li key={name}>
                <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-pink-50/60">
                  <span className="flex items-center gap-3">
                    <input type="checkbox" checked={picked.has(name)} onChange={() => togglePick(name)} disabled={count === 0} className="h-4 w-4 accent-pink-600" />
                    <span className="font-bold text-slate-800">{name}</span>
                  </span>
                  <span className="text-xs font-semibold text-slate-500">{count === 0 ? 'ไม่มีข้อมูล' : `${count} รายการ`}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-slate-500">ข้อมูลจากชีตที่เลือกจะถูกรวมแล้วนำเข้าพร้อมกัน ถ้ารหัสซ้ำกันระหว่างชีต ระบบจะอัปเดตตามชีตหลัง</p>
      </Modal>
      </div>
    </>
  );
}
