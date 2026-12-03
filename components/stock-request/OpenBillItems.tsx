'use client';

// รายการในบิลที่เปิดอยู่ (ส่งเข้าบิลแล้ว รอสำนักงานใหญ่ตัดบิล) — แก้ไข/ลบได้จนกว่าจะถูกตัดบิล
// ไม่มีการเพิ่มรายการตรงที่นี่: เพิ่มผ่านหน้าเลือกสินค้า/ถ่ายรูป แล้วส่งจากตะกร้า
import { FormEvent, useCallback, useEffect, useState } from 'react';
import CameraCapture from '@/components/stock-request/CameraCapture';
import StaffNameField from '@/components/stock-request/StaffNameField';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  InlineError,
  LoadingState,
  Modal,
  PhotoThumb,
  Spinner,
  StatusBadge,
  inputClass,
  primaryButton,
  secondaryButton,
} from '@/components/stock-request/ui';
import { apiFetch, errorMessage, formatDateTime, formatNumber, uploadPhoto } from '@/lib/stock-request/client';
import type { BillDetail, BillItemDetail } from '@/lib/stock-request/types';
import { sortBillItems } from '@/lib/stock-request/sort';

const REFRESH_MS = 30_000;

export default function OpenBillItems({ embedded = false }: { embedded?: boolean }) {
  const [bill, setBill] = useState<BillDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // รูปของสินค้าในรายการ (สำหรับรายการที่เลือกจากรายการสินค้า ซึ่งไม่มีรูปที่ถ่ายเอง)
  const [catalogImages, setCatalogImages] = useState<Map<string, string | null>>(new Map());

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ items: { id: string; image_url: string | null }[] }>('/api/stock-request/branch/catalog')
      .then((data) => {
        if (!cancelled) setCatalogImages(new Map(data.items.map((item) => [item.id, item.image_url])));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const [editing, setEditing] = useState<BillItemDetail | null>(null);
  const [deleting, setDeleting] = useState<BillItemDetail | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ bill: BillDetail }>('/api/stock-request/branch/bill');
      setBill(data.bill);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 2500);
    return () => clearTimeout(timer);
  }, [flash]);

  const removeItem = async () => {
    if (!deleting) return;
    // ลบไม่ต้องลงชื่อ (กฎเดียวกับหน้าเลือกสินค้า): ใช้ชื่อที่จำไว้ในเครื่องนี้ ถ้าไม่มีบันทึกเป็น "ไม่ระบุชื่อ"
    const who = storedStaffName(bill?.branch_id) || 'ไม่ระบุชื่อ';
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/stock-request/branch/items/${deleting.id}`, { method: 'DELETE', json: { staffName: who } });
      setFlash(`ลบ “${deleting.product_name}” แล้ว`);
      setDeleting(null);
      void load();
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (error && !bill) return <ErrorState message={error} onRetry={load} />;
  if (!bill) return <LoadingState label="กำลังโหลดบิลปัจจุบัน..." />;

  return (
    <div className="space-y-4">
      {!embedded && (
        <section className="rounded-3xl border border-pink-100 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-slate-500">บิลที่เปิดอยู่</p>
              <p className="font-mono text-lg font-black text-slate-800">{bill.bill_no}</p>
              <p className="text-xs text-slate-400">เปิดเมื่อ {formatDateTime(bill.created_at)}</p>
            </div>
            <StatusBadge status={bill.status} />
          </div>
          <p className="mt-3 rounded-xl bg-pink-50 px-3 py-2 text-xs text-pink-700">
            รายการที่ส่งเข้าบิลแล้วจะค้างอยู่ตรงนี้ — ลงผิดแก้ไขหรือลบได้จนกว่าสำนักงานใหญ่จะตัดบิล
          </p>
        </section>
      )}

      {flash && (
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 top-3 z-[70] mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-xl shadow-emerald-200">
          <span className="text-lg">✅</span>
          <span className="min-w-0 flex-1">{flash}</span>
        </div>
      )}
      {error && <InlineError message={`อัปเดตข้อมูลล่าสุดไม่สำเร็จ: ${error}`} />}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-700">ส่งเข้าบิลแล้ว · {bill.bill_no} ({bill.items.length})</h2>
          <button type="button" onClick={load} className="text-xs font-bold text-pink-600 hover:underline">
            รีเฟรช
          </button>
        </div>
        {bill.items.length === 0 ? (
          <EmptyState icon="🧺" title="ยังไม่มีรายการในบิลนี้" description="เลือกสินค้าหรือถ่ายรูปในหน้าเลือกสินค้า แล้วส่งเข้าบิลจากตะกร้า" />
        ) : (
          <ul className="space-y-2.5">
            {sortBillItems(bill.items)
              .map((item) => (
                <li key={item.id} className="flex gap-3 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
                  {item.catalog_item_id && !item.photo_url && !catalogImages.get(item.catalog_item_id) ? (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-3xl">📦</div>
                  ) : (
                    <PhotoThumb url={item.photo_url ?? (item.catalog_item_id ? catalogImages.get(item.catalog_item_id) ?? null : null)} alt={item.product_name} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-slate-800">{item.product_name}</p>
                      {item.source === 'branch' && (
                        <div className="flex shrink-0 gap-1">
                          <button type="button" onClick={() => setEditing(item)} className="rounded-lg bg-pink-50 px-2.5 py-1 text-xs font-bold text-pink-600 ring-1 ring-pink-100 hover:bg-pink-100">
                            ✏️ แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleting(item);
                            }}
                            className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600 ring-1 ring-rose-100 hover:bg-rose-100"
                          >
                            🗑️ ลบ
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">รหัส {item.product_code}</p>
                    <p className="mt-1 text-sm">
                      สั่ง <span className="font-black text-pink-700">{formatNumber(item.stock_on_hand)}</span> ชิ้น
                    </p>
                    {item.staff_note && <p className="mt-1 text-xs text-slate-600">📝 {item.staff_note}</p>}
                    {item.source === 'hq' && item.hq_note && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">🏢 {item.hq_note}</p>}
                    <p className="mt-1 text-[11px] text-slate-400">
                      {item.source === 'hq' ? 'สำนักงานใหญ่เพิ่ม' : `โดย ${item.reported_by_name}`} · {formatDateTime(item.created_at)}
                    </p>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </section>

      <EditItemModal
        item={editing}
        onClose={() => setEditing(null)}
        onSaved={(name) => {
          setEditing(null);
          setFlash(`แก้ไข “${name}” แล้ว`);
          void load();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="ลบรายการนี้?"
        tone="danger"
        confirmLabel="ลบรายการ"
        busy={deleteBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={removeItem}
        message={
          <>
            ลบ <span className="font-bold">{deleting?.product_name}</span> ({deleting?.product_code}) ออกจากบิล รวมถึงรูปสินค้า
          </>
        }
      >
        <InlineError message={deleteError} />
      </ConfirmDialog>

    </div>
  );
}

// ชื่อที่จำไว้ในเครื่องนี้สำหรับสาขานั้น (ตั้งจากหน้าเลือกสินค้า)
function storedStaffName(branchId: number | undefined): string {
  if (!branchId) return '';
  try {
    return window.localStorage.getItem(`sr-staff-${branchId}`)?.trim() ?? '';
  } catch {
    return '';
  }
}

// แก้ไขรายการที่ลงผิด (ก่อนตัดบิล) — เปลี่ยนรูปได้ ถ้าไม่ถ่ายใหม่จะใช้รูปเดิม
function EditItemModal({ item, onClose, onSaved }: { item: BillItemDetail | null; onClose: () => void; onSaved: (name: string) => void }) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [productName, setProductName] = useState('');
  const [productCode, setProductCode] = useState('');
  const [stock, setStock] = useState('');
  const [note, setNote] = useState('');
  const [staffName, setStaffName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    const timer = setTimeout(() => {
      setPhoto(null);
      setProductName(item.product_name);
      setProductCode(item.product_code);
      setStock(item.stock_on_hand === null ? '' : String(item.stock_on_hand));
      setNote(item.staff_note ?? '');
      setStaffName('');
      setError(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [item]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!item) return;
    const stockValue = Number(stock);
    if (!productName.trim()) return setError('กรุณากรอกชื่อสินค้า');
    if (!productCode.trim()) return setError('กรุณากรอกรหัสสินค้า');
    if (stock.trim() === '' || !Number.isInteger(stockValue) || stockValue < 1) return setError('จำนวนที่ต้องการสั่งต้องเป็นจำนวนเต็มอย่างน้อย 1');

    if (!staffName.trim()) return setError('กรุณาระบุชื่อผู้แก้ไข');
    setSaving(true);
    setError(null);
    try {
      const photoPath = photo ? await uploadPhoto('/api/stock-request/branch/upload-url', photo) : null;
      await apiFetch(`/api/stock-request/branch/items/${item.id}`, {
        method: 'PATCH',
        json: { productName: productName.trim(), productCode: productCode.trim(), stockOnHand: stockValue, staffNote: note.trim() || null, photoPath, staffName: staffName.trim() },
      });
      onSaved(productName.trim());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(item)}
      onClose={saving ? () => undefined : onClose}
      title="แก้ไขรายการ"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} disabled={saving} className={secondaryButton}>
            ยกเลิก
          </button>
          <button type="submit" form="edit-item-form" disabled={saving} className={primaryButton}>
            {saving && <Spinner className="h-4 w-4" />}
            {saving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
          </button>
        </div>
      }
    >
      {item && (
        <form id="edit-item-form" onSubmit={submit} className="space-y-4">
          {item.catalog_item_id ? (
            // สินค้าจากรายการ: ใช้รูปของสินค้านั้น ถ่ายซ้ำไม่ได้
            <div className="flex items-center gap-3 rounded-xl bg-pink-50/60 p-3 ring-1 ring-pink-100">
              <PhotoThumb url={item.photo_url} alt={item.product_name} className="h-16 w-16" />
              <p className="text-xs font-semibold text-slate-600">รูปนี้มาจากรายการสินค้า แก้ไขรูปไม่ได้ (แก้ได้เฉพาะชื่อ รหัส และจำนวน)</p>
            </div>
          ) : (
            <>
              {!photo && (
                <div className="flex items-center gap-3 rounded-xl bg-pink-50/60 p-3 ring-1 ring-pink-100">
                  <PhotoThumb url={item.photo_url} alt={item.product_name} className="h-16 w-16" />
                  <p className="text-xs font-semibold text-slate-600">รูปปัจจุบัน — ถ้าต้องการเปลี่ยน ถ่ายหรือเลือกรูปใหม่ด้านล่าง</p>
                </div>
              )}
              <CameraCapture key={item.id} value={photo} onChange={setPhoto} />
            </>
          )}
          <Field label="ชื่อสินค้า" required>
            <input value={productName} onChange={(event) => setProductName(event.target.value)} className={inputClass} maxLength={200} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="รหัสสินค้า" required>
              <input value={productCode} onChange={(event) => setProductCode(event.target.value)} className={inputClass} maxLength={100} autoCapitalize="characters" />
            </Field>
            <Field label="จำนวนที่ต้องการสั่ง" required>
              <input value={stock} onChange={(event) => setStock(event.target.value.replace(/[^0-9]/g, ''))} className={inputClass} inputMode="numeric" />
            </Field>
          </div>
          <Field label="หมายเหตุ (ไม่บังคับ)">
            <textarea value={note} onChange={(event) => setNote(event.target.value)} className={`${inputClass} min-h-20`} maxLength={1000} />
          </Field>
          <StaffNameField label="ชื่อผู้แก้ไข" value={staffName} onChange={setStaffName} />
          <InlineError message={error} />
          <p className="text-[11px] text-slate-400">ลงรายการโดย {item.reported_by_name} · {formatDateTime(item.created_at)}</p>
        </form>
      )}
    </Modal>
  );
}
