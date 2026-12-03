'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { imageToDataUrl } from '@/lib/stock-request/image-data-url';
import { EmptyState, ErrorState, Field, InlineError, LoadingState, Modal, Spinner, inputClass, primaryButton, secondaryButton } from '@/components/stock-request/ui';
import { apiFetch, errorMessage } from '@/lib/stock-request/client';

// หน้านำเข้า/ส่งออกใช้ไลบรารี Excel หนัก จึงโหลดเฉพาะตอนเปิดหน้าต่างนั้น
const ProductImportDialog = dynamic(() => import('@/components/stock-request/ProductImportDialog'), { ssr: false });
const ProductExportDialog = dynamic(() => import('@/components/stock-request/ProductExportDialog'), { ssr: false });

// สินค้าของระบบแจ้งสินค้าใกล้หมด (แยกจากคลังของระบบเบิกสินค้า)
interface Product {
  id: string;
  name: string;
  product_code: string;
  unit: string | null;
  category: string | null;
  image_url: string | null;
  is_active: boolean;
  price: number | null;
  stock_quantity: number | null;
}

interface Draft {
  id: string | null;
  name: string;
  productCode: string;
  unit: string;
  category: string;
  imageUrl: string; // รูปปัจจุบันของสินค้า (ใช้แสดงตัวอย่าง)
  file: File | null; // รูปที่เลือกจากเครื่องใหม่
}

const DEFAULT_UNIT = 'ชิ้น';
const EMPTY_DRAFT: Draft = { id: null, name: '', productCode: '', unit: DEFAULT_UNIT, category: '', imageUrl: '', file: null };
const UNCATEGORIZED = 'ยังไม่จัดหมวด';

export default function StockRequestProductsPage() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ products: Product[] }>('/admin/stock-request/api/products');
      setProducts(data.products);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2000);
    return () => clearTimeout(timer);
  }, [notice]);

  const categories = useMemo(() => {
    const set = new Set((products ?? []).map((p) => p.category ?? UNCATEGORIZED));
    return [...set].sort((a, b) => (a === UNCATEGORIZED ? 1 : b === UNCATEGORIZED ? -1 : a.localeCompare(b, 'th')));
  }, [products]);

  const PAGE_SIZE = 50;
  const [page, setPage] = useState(1);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (products ?? []).filter((p) => {
      if (categoryFilter !== 'all' && (p.category ?? UNCATEGORIZED) !== categoryFilter) return false;
      return !q || p.name.toLowerCase().includes(q) || p.product_code.toLowerCase().includes(q);
    });
  }, [products, search, categoryFilter]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openNew = () => {
    setFormError(null);
    setDraft({ ...EMPTY_DRAFT });
  };

  const openEdit = (p: Product) => {
    setFormError(null);
    setDraft({ id: p.id, name: p.name, productCode: p.product_code, unit: p.unit || DEFAULT_UNIT, category: p.category ?? '', imageUrl: p.image_url ?? '', file: null });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) return setFormError('กรุณากรอกชื่อสินค้า');
    if (!draft.productCode.trim()) return setFormError('กรุณากรอกรหัสสินค้า');
    const payload = {
      name: draft.name.trim(),
      productCode: draft.productCode.trim(),
      unit: draft.unit.trim() || null,
      category: draft.category.trim() || null,
    };
    setSaving(true);
    setFormError(null);
    try {
      if (draft.id) {
        await apiFetch(`/admin/stock-request/api/products/${draft.id}`, { method: 'PATCH', json: payload });
        setNotice('บันทึกแล้ว');
      } else {
        await apiFetch('/admin/stock-request/api/products', { method: 'POST', json: payload });
        setNotice('เพิ่มสินค้าแล้ว');
      }
      // รูปที่เลือกจากเครื่อง → อัปโหลดเป็นรูปหลักของรหัสสินค้านี้
      if (draft.file) {
        const dataUrl = await imageToDataUrl(draft.file);
        await apiFetch('/admin/stock-request/api/products/images', { method: 'POST', json: { code: payload.productCode, index: 1, dataUrl } });
      }
      setDraft(null);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (p: Product) => {
    setBusyId(p.id);
    try {
      await apiFetch(`/admin/stock-request/api/products/${p.id}`, { method: 'PATCH', json: { isActive: !p.is_active } });
      setNotice(p.is_active ? `ซ่อน “${p.name}” จากสาขาแล้ว` : `เปิดให้สาขาเลือก “${p.name}” แล้ว`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (error && !products) return <ErrorState message={error} onRetry={load} />;
  if (!products) return <LoadingState label="กำลังโหลดสินค้า..." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-800">🛍️ สินค้าแจ้งสินค้าใกล้หมด</h1>
          <p className="text-xs font-semibold text-slate-500">รายการที่สาขาเลือกได้ · {products.length} รายการ ({products.filter((p) => p.is_active).length} เปิดใช้งาน)</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={async () => { const { downloadTemplate } = await import('@/lib/stock-request/product-excel'); downloadTemplate(); }} className={`${secondaryButton} px-4 py-2.5`}>⬇️ ดาวน์โหลดฟอร์ม</button>
          <button type="button" onClick={() => setExporting(true)} className={`${secondaryButton} px-4 py-2.5`}>📤 ส่งออกสินค้า</button>
          <button type="button" onClick={() => setImporting(true)} className={`${secondaryButton} px-4 py-2.5`}>📥 นำเข้า Excel / รูป</button>
          <button type="button" onClick={openNew} className={`${primaryButton} px-5 py-2.5`}>+ เพิ่มสินค้า</button>
        </div>
      </div>

      {notice && <div role="status" className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-700 ring-1 ring-emerald-200">✅ {notice}</div>}

      {/* สรุปสต็อก: ของใกล้หมด (1–10 ชิ้น) และหมดแล้ว (0 ชิ้น) */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-pink-100">
          <p className="text-xs font-black text-slate-500">สินค้าทั้งหมด</p>
          <p className="mt-1 text-2xl font-black text-slate-800">{products.length}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-amber-100">
          <p className="text-xs font-black text-amber-700">⚠️ ของใกล้หมด (1–10 ชิ้น)</p>
          <p className="mt-1 text-2xl font-black text-amber-700">{products.filter((p) => p.stock_quantity !== null && p.stock_quantity > 0 && p.stock_quantity <= 10).length}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-rose-100">
          <p className="text-xs font-black text-rose-600">หมดแล้ว (0 ชิ้น)</p>
          <p className="mt-1 text-2xl font-black text-rose-600">{products.filter((p) => p.stock_quantity === 0).length}</p>
        </div>
      </div>
      <InlineError message={error} />

      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="ค้นหาชื่อหรือรหัสสินค้า" className={`${inputClass} sm:max-w-xs`} />
        <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} className={`${inputClass} sm:max-w-xs`}>
          <option value="all">ทุกหมวด ({products.length})</option>
          {categories.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon="📂" title="ไม่พบสินค้า" description={products.length === 0 ? 'กด “+ เพิ่มสินค้า” เพื่อเริ่มเพิ่มรายการ' : 'ลองเปลี่ยนคำค้นหรือหมวด'} />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-pink-100">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-pink-50/60 text-xs font-black uppercase tracking-wider text-pink-500">
              <tr>
                <th className="p-3">สินค้า</th>
                <th className="p-3">รหัส</th>
                <th className="p-3">หน่วย</th>
                <th className="p-3">หมวด</th>
                <th className="p-3 text-right">จำนวน</th>
                <th className="p-3 text-right">ราคาขาย</th>
                <th className="p-3">สถานะ</th>
                <th className="p-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pink-50">
              {pageRows.map((p) => (
                <tr key={p.id} className={p.is_active ? '' : 'opacity-60'}>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-pink-50">
                        {p.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm opacity-40">📦</div>
                        )}
                      </div>
                      <span className="font-bold text-slate-800">{p.name}</span>
                    </div>
                  </td>
                  <td className="p-3 font-mono text-xs text-slate-500">{p.product_code}</td>
                  <td className="p-3 text-slate-600">{p.unit || DEFAULT_UNIT}</td>
                  <td className="p-3 text-slate-600">{p.category ?? <span className="text-slate-400">ยังไม่จัดหมวด</span>}</td>
                  <td className="p-3 text-right font-semibold text-slate-700">{p.stock_quantity ?? '—'}</td>
                  <td className="p-3 text-right font-semibold text-slate-700">{p.price !== null ? `${p.price.toLocaleString('th-TH')} ฿` : '—'}</td>
                  <td className="p-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-black ${p.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{p.is_active ? 'เปิดใช้งาน' : 'ซ่อนอยู่'}</span>
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => openEdit(p)} className="rounded-lg bg-white px-3 py-1.5 text-xs font-black text-pink-600 ring-1 ring-pink-200 hover:bg-pink-50">แก้ไข</button>
                      <button type="button" onClick={() => toggleActive(p)} disabled={busyId === p.id} className="rounded-lg px-3 py-1.5 text-xs font-black text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-50">
                        {busyId === p.id ? <Spinner className="h-3.5 w-3.5" /> : p.is_active ? 'ซ่อน' : 'เปิด'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* แบ่งหน้าการแสดงผล: หน้าละ 50 รายการ */}
      {filtered.length > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="font-semibold text-slate-500">
            แสดง {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} จาก {filtered.length} รายการ
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className={`${secondaryButton} px-3 py-2`}>← ก่อนหน้า</button>
            <span className="text-xs font-black text-slate-600">หน้า {page} / {totalPages}</span>
            <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className={`${secondaryButton} px-3 py-2`}>ถัดไป →</button>
          </div>
        </div>
      )}

      {exporting && <ProductExportDialog open={exporting} onClose={() => setExporting(false)} products={products} />}

      {importing && <ProductImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        onDone={load}
        existingCodes={new Set(products.map((p) => p.product_code))}
        categories={categories.filter((name) => name !== UNCATEGORIZED)}
      />}

      <Modal
        open={Boolean(draft)}
        onClose={saving ? () => undefined : () => setDraft(null)}
        title={draft?.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้าใหม่'}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setDraft(null)} disabled={saving} className={secondaryButton}>ยกเลิก</button>
            <button type="submit" form="product-form" disabled={saving} className={primaryButton}>
              {saving && <Spinner className="h-4 w-4" />}
              {saving ? 'กำลังบันทึก...' : 'บันทึก'}
            </button>
          </div>
        }
      >
        {draft && (
          <form id="product-form" onSubmit={save} className="space-y-4">
            <Field label="ชื่อสินค้า" required>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputClass} maxLength={200} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="รหัสสินค้า" required>
                <input value={draft.productCode} onChange={(e) => setDraft({ ...draft, productCode: e.target.value })} className={inputClass} maxLength={100} autoCapitalize="characters" />
              </Field>
              <Field label="หน่วย">
                <input value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} className={inputClass} maxLength={50} placeholder="เช่น ด้าม, ชิ้น" />
              </Field>
            </div>
            <Field label="หมวดหมู่" hint="สาขาจะเห็นสินค้าแยกตามหมวดนี้ · เว้นว่างได้">
              <input value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className={inputClass} maxLength={100} list="product-categories" placeholder="เช่น เครื่องเขียน" />
              <datalist id="product-categories">
                {categories.filter((name) => name !== UNCATEGORIZED).map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </Field>
            <Field label="รูปสินค้า" hint="เลือกรูปจากเครื่อง · ถ้าไม่เลือกจะใช้รูปเดิม">
              <div className="flex items-center gap-3">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-pink-50 ring-1 ring-pink-100">
                  {draft.file ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={URL.createObjectURL(draft.file)} alt="" className="h-full w-full object-cover" />
                  ) : draft.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={draft.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-2xl opacity-40">📦</div>
                  )}
                </div>
                <input type="file" accept="image/*" onChange={(e) => setDraft({ ...draft, file: e.target.files?.[0] ?? null })} className="min-w-0 flex-1 text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-pink-50 file:px-3 file:py-2 file:font-bold file:text-pink-600" />
              </div>
            </Field>
            <InlineError message={formError} />
          </form>
        )}
      </Modal>
    </div>
  );
}
