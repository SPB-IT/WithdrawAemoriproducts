'use client';

import Link from 'next/link';
import { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BranchShell, { useBranch } from '@/components/stock-request/BranchShell';
import AddPhotoItemModal from '@/components/stock-request/AddPhotoItemModal';
import { EmptyState, InlineError, LoadingState } from '@/components/stock-request/ui';
import { apiFetch, errorMessage } from '@/lib/stock-request/client';
import type { BillDetail } from '@/lib/stock-request/types';

interface CatalogItem {
  id: string;
  name: string;
  unit: string | null;
  image_url: string | null;
  product_code: string | null;
  category: string | null;
  price: number | null;
  stock_quantity: number | null;
}

const priceText = (price: number | null) => (price === null ? '' : `ราคาขาย ${price.toLocaleString('th-TH')} ฿`);

// รายการที่อยู่ในบิลที่เปิดอยู่ของสาขา (เข้าบิลทันทีที่กด)
interface Line {
  id: string;
  catalog_item_id: string | null;
  product_name: string;
  product_code: string;
  added_by_name: string;
  quantity: number;
  photo_url: string | null;
}

type Zoom = { src: string; name: string };

const ALL = '__all__';
const UNCATEGORIZED = 'ยังไม่จัดหมวด';
const SECTION_LIMIT = 10;
const PAGE_SIZE = 40;

export default function SelectItemsPage() {
  return (
    <BranchShell>
      <WorkPage />
    </BranchShell>
  );
}

// รูปสินค้า: แตะเพื่อขยายดูเต็มจอ (ถ้าไม่มีรูปแสดงไอคอนแทน)
function ProductImage({ src, name, className, onZoom }: { src: string | null; name: string; className: string; onZoom: (zoom: Zoom) => void }) {
  if (!src) {
    return <div className={`flex items-center justify-center bg-pink-50 text-2xl text-pink-300 ${className}`}>📦</div>;
  }
  return (
    <button type="button" onClick={(event) => { event.stopPropagation(); onZoom({ src, name }); }} aria-label={`ขยายรูป ${name}`} className={`block overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={name} className="h-full w-full object-cover transition duration-200 hover:scale-105" loading="lazy" />
    </button>
  );
}

// ช่องพิมพ์จำนวน: กด Enter หรือออกจากช่องเพื่อบันทึก
function QtyInput({ value, onCommit, small = false }: { value: number; onCommit: (next: number) => void; small?: boolean }) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur();
  };
  return (
    <input
      key={value}
      defaultValue={value}
      inputMode="numeric"
      aria-label="จำนวน"
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => {
        const next = Math.max(0, Math.floor(Number(event.currentTarget.value.replace(/[^0-9]/g, '')) || 0));
        if (next !== value) onCommit(next);
        else event.currentTarget.value = String(value);
      }}
      onKeyDown={onKeyDown}
      className={`${small ? 'w-10 text-sm' : 'w-12 text-base'} bg-transparent text-center font-black text-slate-800 outline-none focus:bg-white`}
    />
  );
}

function WorkPage() {
  const { branch } = useBranch();
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set()); // กำลังบันทึก (แสดงแบบเงียบ ๆ ไม่บล็อกปุ่ม)

  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState(ALL);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const searchRef = useRef<HTMLInputElement>(null);

  // ชื่อผู้ลงรายการ: ถามครั้งเดียวต่อเครื่องต่อสาขา แล้วจำไว้ในเครื่องนั้น (localStorage) เปลี่ยนได้จากหัวหน้า
  const nameKey = `sr-staff-${branch.id}`;
  const [staffName, setStaffName] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      let saved = '';
      try {
        saved = window.localStorage.getItem(nameKey) ?? '';
      } catch {
        // ใช้ไม่ได้ก็ให้กรอกชื่อใหม่
      }
      setStaffName(saved);
      setHydrated(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [nameKey]);

  const confirmName = (event: FormEvent) => {
    event.preventDefault();
    const name = draftName.trim();
    if (!name) return;
    setStaffName(name);
    try {
      window.localStorage.setItem(nameKey, name);
    } catch {
      // ไม่กระทบการลงรายการ
    }
    setNameOpen(false);
  };

  // ── โหลดข้อมูล ──
  useEffect(() => {
    let cancelled = false;
    apiFetch<{ items: CatalogItem[] }>('/api/stock-request/branch/catalog')
      .then((data) => !cancelled && setItems(data.items))
      .catch(() => !cancelled && setLoadError('โหลดรายการสินค้าไม่สำเร็จ กรุณารีเฟรชหน้า'));
    return () => {
      cancelled = true;
    };
  }, []);

  // โหลดบิลแบบเงียบ (ไม่แสดงสถานะกำลังโหลด) — ใช้ยืนยันข้อมูลหลังบันทึก
  const loadBill = useCallback(async () => {
    try {
      const data = await apiFetch<{ bill: BillDetail }>('/api/stock-request/branch/bill');
      setLines(
        data.bill.items
          .filter((item) => !item.is_removed)
          .map((item) => ({
            id: item.id,
            catalog_item_id: item.catalog_item_id,
            product_name: item.product_name,
            product_code: item.product_code,
            added_by_name: item.reported_by_name,
            quantity: item.stock_on_hand ?? 0,
            photo_url: item.photo_url,
          })),
      );
      window.dispatchEvent(new Event('sr-bill-changed'));
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadBill, 0);
    return () => clearTimeout(timer);
  }, [loadBill]);

  // มาจากแท็บหมวดหมู่ (?category=...) → เปิดหมวดนั้นทันที
  useEffect(() => {
    const cat = new URLSearchParams(window.location.search).get('category');
    if (!cat) return;
    const timer = setTimeout(() => {
      setCategory(cat);
      setVisibleCount(PAGE_SIZE);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    if (!zoom) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setZoom(null);
    window.addEventListener('keydown', onKey as unknown as EventListener);
    return () => window.removeEventListener('keydown', onKey as unknown as EventListener);
  }, [zoom]);

  // ── ข้อมูลที่คำนวณ ──
  const categories = useMemo(() => {
    const set = new Set((items ?? []).map((item) => item.category ?? UNCATEGORIZED));
    return [...set].sort((a, b) => (a === UNCATEGORIZED ? 1 : b === UNCATEGORIZED ? -1 : a.localeCompare(b, 'th')));
  }, [items]);

  const inCategory = (item: CatalogItem, name: string) => (item.category ?? UNCATEGORIZED) === name;
  const searching = searchTerm.trim().length > 0;

  const listItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (items ?? []).filter((item) => {
      if (category !== ALL && !inCategory(item, category)) return false;
      return !q || item.name.toLowerCase().includes(q) || (item.product_code ?? '').toLowerCase().includes(q);
    });
  }, [items, searchTerm, category]);

  const showList = searching || category !== ALL;
  const totalPieces = lines.reduce((sum, line) => sum + line.quantity, 0);
  const staff = staffName.trim();

  const qtyOf = (itemId: string) => lines.filter((line) => line.catalog_item_id === itemId).reduce((sum, line) => sum + line.quantity, 0);
  const myLineOf = (itemId: string) => lines.find((line) => line.catalog_item_id === itemId && line.added_by_name === staff);

  // ── การกระทำ (อัปเดตหน้าจอทันที แล้วบันทึกเบื้องหลัง) ──
  const requireStaff = () => {
    if (staff) return true;
    setNameOpen(true);
    setActionError('เลือกชื่อผู้ลงรายการก่อน');
    return false;
  };

  const markPending = (id: string, on: boolean) =>
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  // เพิ่มสินค้า n ชิ้น: ถ้าคนนี้เคยลงสินค้านี้แล้ว เพิ่มในบรรทัดเดิมทันที
  const addItem = async (item: CatalogItem, n: number) => {
    if (!requireStaff() || n < 1) return;
    setActionError(null);
    const mine = myLineOf(item.id);
    if (mine) setLines((prev) => prev.map((l) => (l.id === mine.id ? { ...l, quantity: l.quantity + n } : l)));
    // สินค้าใหม่: แสดงในบิลทันที (รายการจริงจะเข้ามาแทนหลังบันทึกเสร็จ)
    else
      setLines((prev) => [
        ...prev,
        { id: `temp-${item.id}`, catalog_item_id: item.id, product_name: item.name, product_code: item.product_code ?? '', added_by_name: staff, quantity: n, photo_url: null },
      ]);
    markPending(item.id, true);
    try {
      await apiFetch('/api/stock-request/branch/catalog-add', { method: 'POST', json: { itemId: item.id, quantity: n, staffName: staff } });
      navigator.vibrate?.(30);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      markPending(item.id, false);
      void loadBill();
    }
  };

  // ตั้งจำนวนของบรรทัดในบิล (0 = ลบ) — อัปเดตทันที แล้วบันทึกเบื้องหลัง
  const setLineQty = async (line: Line, next: number) => {
    if (next >= 1 && !requireStaff()) return;
    if (line.id.startsWith('temp-')) {
      setActionError('กำลังบันทึกรายการนี้ กรุณารอสักครู่แล้วค่อยแก้จำนวน');
      return;
    }
    setActionError(null);
    if (next < 1) setLines((prev) => prev.filter((l) => l.id !== line.id));
    else setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, quantity: next } : l)));
    markPending(line.id, true);
    try {
      if (next < 1) {
        await apiFetch(`/api/stock-request/branch/items/${line.id}`, { method: 'DELETE', json: { staffName: staff } });
      } else {
        await apiFetch(`/api/stock-request/branch/items/${line.id}`, {
          method: 'PATCH',
          json: { productName: line.product_name, productCode: line.product_code, stockOnHand: next, staffName: staff },
        });
      }
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      markPending(line.id, false);
      void loadBill();
    }
  };

  // ค่าที่พิมพ์ในการ์ดสินค้า: ปรับเฉพาะส่วนของคนนี้ (ของคนอื่นไม่ถูกแตะ)
  const setItemQty = (item: CatalogItem, typed: number) => {
    const mine = myLineOf(item.id);
    const others = qtyOf(item.id) - (mine?.quantity ?? 0);
    const target = Math.max(0, typed - others);
    if (mine) void setLineQty(mine, target);
    else if (target > 0) void addItem(item, target);
  };

  const plus = (item: CatalogItem) => void addItem(item, 1);
  const minus = (item: CatalogItem) => {
    const mine = myLineOf(item.id);
    if (!mine) {
      setActionError('ลดได้เฉพาะรายการที่คุณลงเอง');
      return;
    }
    void setLineQty(mine, mine.quantity - 1);
  };

  // ลบรายการ: ไม่ต้องถามชื่อเพิ่ม เพราะหน้านี้บังคับลงชื่อก่อนใช้งานอยู่แล้ว
  const removeLine = (line: Line) => {
    setFlash(`ลบ “${line.product_name}” แล้ว`);
    void setLineQty(line, 0);
  };

  // ปุ่มเพิ่ม/ลด + ช่องพิมพ์จำนวน (ใช้ในการ์ดและรายการ)
  const qtyControl = (item: CatalogItem, size: 'sm' | 'md' = 'md') => {
    const qty = qtyOf(item.id);
    const h = size === 'sm' ? 'h-8' : 'h-10';
    if (qty === 0 && item.stock_quantity === 0) {
      return <div className={`${h} flex w-full items-center justify-center rounded-full bg-slate-100 text-xs font-black text-slate-400`}>หมดแล้ว</div>;
    }
    if (qty === 0) {
      return (
        <button type="button" onClick={() => plus(item)} className={`${h} w-full rounded-full bg-pink-500 px-3 text-xs font-black text-white shadow-sm shadow-pink-200 active:scale-95`}>
          + เพิ่ม
        </button>
      );
    }
    return (
      <div className={`${h} flex w-full items-center justify-between overflow-hidden rounded-full border border-pink-200 bg-pink-50`}>
        <button type="button" onClick={() => minus(item)} aria-label="ลด" className="h-full w-9 text-base font-black text-pink-600">−</button>
        <QtyInput value={qty} onCommit={(n) => setItemQty(item, n)} small={size === 'sm'} />
        <button type="button" onClick={() => plus(item)} aria-label="เพิ่ม" className="h-full w-9 text-base font-black text-pink-600">+</button>
      </div>
    );
  };

  const billPanel = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-pink-100 px-4 py-3">
        <h2 className="font-black text-slate-800">รายการในบิล</h2>
        <span className="text-xs font-bold text-slate-500">{lines.length} รายการ · {totalPieces} ชิ้น</span>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {lines.length === 0 ? (
          <p className="rounded-xl bg-pink-50/50 py-10 text-center text-sm font-semibold text-slate-400">ยังไม่มีสินค้าในบิล<br />กด “+ เพิ่ม” ที่สินค้าเพื่อเริ่ม</p>
        ) : (
          <ul className="space-y-2">
            {lines.map((line) => (
              <li key={line.id} className={`rounded-xl bg-pink-50/50 p-2.5 ${pending.has(line.id) ? 'opacity-70' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="line-clamp-2 text-sm font-bold leading-snug text-slate-800">{line.product_name}</p>
                  <button type="button" onClick={() => removeLine(line)} className="shrink-0 text-xs font-bold text-rose-500 hover:underline">ลบ</button>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="truncate text-[11px] font-semibold text-slate-400">👤 {line.added_by_name}</p>
                  <div className="flex items-center overflow-hidden rounded-full border border-pink-200 bg-white">
                    <button type="button" onClick={() => setLineQty(line, line.quantity - 1)} disabled={line.quantity <= 1} className="h-8 w-8 font-black text-pink-600 disabled:opacity-40">−</button>
                    <QtyInput value={line.quantity} onCommit={(n) => setLineQty(line, n)} small />
                    <button type="button" onClick={() => setLineQty(line, line.quantity + 1)} className="h-8 w-8 font-black text-pink-600">+</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t border-pink-100 p-3">
        <p className="text-center text-xs font-semibold text-slate-500">เข้าบิลแล้วทันที · แก้ไขหรือลบได้จนกว่าสำนักงานใหญ่จะตัดบิล</p>
        <Link href="/stock-request/history" className="mt-2 block text-center text-xs font-bold text-pink-600 hover:underline">ดูสถานะบิลทั้งหมด</Link>
      </div>
    </div>
  );

  // แถวแนวนอนของหมวดหนึ่ง (หน้าแรก)
  const sectionRow = (name: string, members: CatalogItem[]) => (
    <section key={name} className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h3 className="text-base font-black text-slate-800">{name}</h3>
        <button type="button" onClick={() => { setCategory(name); setVisibleCount(PAGE_SIZE); }} className="text-xs font-black text-pink-600 hover:underline">
          ดูทั้งหมด ({members.length}) ›
        </button>
      </div>
      <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        {members.slice(0, SECTION_LIMIT).map((item) => (
          <article key={item.id} className="w-36 shrink-0 snap-start overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-pink-100/70 sm:w-40">
            <ProductImage src={item.image_url} name={item.name} className="aspect-square w-full" onZoom={setZoom} />
            <div className="space-y-2 p-2.5">
              <p className="line-clamp-2 min-h-[2.4rem] text-xs font-bold leading-tight text-slate-800">{item.name}</p>
              {item.price !== null && <p className="text-xs font-black text-pink-600">{priceText(item.price)}</p>}
              {qtyControl(item, 'sm')}
            </div>
          </article>
        ))}
      </div>
    </section>
  );

  return (
    <div className="lg:grid lg:grid-cols-[1fr_340px] lg:items-start lg:gap-6">
      {flash && (
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 top-4 z-[80] mx-auto max-w-sm rounded-2xl bg-emerald-600 px-4 py-3 text-center text-sm font-black text-white shadow-xl">
          ✅ {flash}
        </div>
      )}

      <div className="min-w-0 space-y-5 pb-32 lg:pb-8">
        {/* ── แถวบน: ค้นหา + ชื่อผู้ลงรายการ + ถ่ายรูป ── */}
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-slate-400">🔍</span>
            <input
              ref={searchRef}
              value={searchTerm}
              onChange={(event) => { setSearchTerm(event.target.value); setVisibleCount(PAGE_SIZE); }}
              placeholder="ค้นหาสินค้า หรือรหัส"
              className="h-12 w-full rounded-full border border-pink-100 bg-white pl-11 pr-4 text-base font-semibold text-slate-700 shadow-sm outline-none placeholder:text-slate-300 focus:border-pink-400 focus:ring-2 focus:ring-pink-400/15"
              aria-label="ค้นหาสินค้า"
            />
          </div>
          {hydrated && staff && (
            <button type="button" onClick={() => { setDraftName(staff); setNameOpen(true); }} title="เปลี่ยนชื่อผู้ลงรายการ" className="flex h-12 max-w-[9rem] shrink-0 items-center gap-1.5 rounded-full bg-linear-to-r from-pink-500 to-rose-500 px-3.5 text-xs font-black text-white shadow-md shadow-pink-200">
              <span className="truncate">👤 {staff}</span>
            </button>
          )}
          <button type="button" onClick={() => setAddingPhoto(true)} className="flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-black text-pink-600 shadow-sm ring-1 ring-pink-100 hover:bg-pink-50">
            📸 <span className="hidden sm:inline">ถ่ายรูปเอง</span>
          </button>
        </div>

        {/* ── หมวดหมู่เป็นวงกลม ── */}
        {items !== null && categories.length > 0 && !searching && (
          <div className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-6 lg:grid-cols-8">
            {[ALL, ...categories].map((name) => {
              const active = category === name;
              const sample = name === ALL ? undefined : items.find((item) => inCategory(item, name) && item.image_url)?.image_url;
              return (
                <button key={name} type="button" onClick={() => { setCategory(name); setVisibleCount(PAGE_SIZE); }} className="flex min-w-0 flex-col items-center gap-1.5">
                  <span className={`flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-white shadow-sm ring-2 transition ${active ? 'ring-pink-500' : 'ring-pink-100'}`}>
                    {sample ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={sample} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <span className="text-xl">{name === ALL ? '🏷️' : '🗂️'}</span>
                    )}
                  </span>
                  <span className={`w-full truncate text-center text-xs font-bold ${active ? 'text-pink-600' : 'text-slate-600'}`}>{name === ALL ? 'ทั้งหมด' : name}</span>
                </button>
              );
            })}
          </div>
        )}

        <InlineError message={loadError} />
        <InlineError message={actionError} />

        {items === null ? (
          <LoadingState label="กำลังโหลดรายการสินค้า..." />
        ) : showList ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-black text-slate-800">{searching ? `ผลการค้นหา ${listItems.length} รายการ` : category}</p>
              {category !== ALL && !searching && (
                <button type="button" onClick={() => setCategory(ALL)} className="text-xs font-black text-pink-600 hover:underline">← ทุกหมวด</button>
              )}
            </div>
            {listItems.length === 0 ? (
              <EmptyState icon="📂" title="ไม่พบสินค้า" description="ลองคำค้นอื่น หรือกด “ถ่ายรูปเอง”" />
            ) : (
              <>
                <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {listItems.slice(0, visibleCount).map((item) => (
                    <li key={item.id} className="min-w-0 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-pink-100/70">
                      <ProductImage src={item.image_url} name={item.name} className="aspect-square w-full" onZoom={setZoom} />
                      <div className="space-y-2 p-2.5">
                        <p className="line-clamp-2 min-h-[2.4rem] text-xs font-bold leading-tight text-slate-800">{item.name}</p>
                        {item.price !== null && <p className="text-xs font-black text-pink-600">{priceText(item.price)}</p>}
                        {qtyControl(item, 'sm')}
                      </div>
                    </li>
                  ))}
                </ul>
                {listItems.length > visibleCount && (
                  <button type="button" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)} className="h-12 w-full rounded-full bg-white text-sm font-bold text-pink-600 ring-1 ring-pink-100 hover:bg-pink-50">
                    แสดงเพิ่ม ({listItems.length - visibleCount} รายการ)
                  </button>
                )}
              </>
            )}
          </div>
        ) : categories.length === 0 ? (
          <EmptyState icon="📂" title="ยังไม่มีสินค้า" description="ถ้าหาไม่เจอ กด “ถ่ายรูปเอง” ได้เลย" />
        ) : (
          <div className="space-y-6">
            {categories.map((name) => {
              const members = items.filter((item) => inCategory(item, name));
              return members.length > 0 ? sectionRow(name, members) : null;
            })}
          </div>
        )}
      </div>

      {/* ── คอม: แผงบิลด้านขวา ── */}
      <aside className="hidden lg:sticky lg:top-24 lg:block lg:h-[calc(100vh-7rem)] lg:overflow-hidden lg:rounded-3xl lg:bg-white lg:shadow-sm lg:ring-1 lg:ring-pink-100">
        {billPanel}
      </aside>

      {/* ── มือถือ: ปุ่มดูรายการในบิลลอยด้านล่าง ── */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden">
        <button type="button" onClick={() => setCartOpen(true)} className="flex h-12 items-center gap-2 rounded-full bg-linear-to-r from-pink-500 to-rose-500 px-6 text-sm font-black text-white shadow-xl shadow-pink-500/30">
          📋 รายการในบิล {lines.length > 0 && <span className="rounded-full bg-white px-2 text-xs text-pink-600">{totalPieces}</span>}
        </button>
      </div>

      {cartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="ปิด" onClick={() => setCartOpen(false)} className="absolute inset-0 bg-slate-900/30" />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-3xl bg-white shadow-2xl">
            <div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-pink-100" />
            {billPanel}
          </div>
        </div>
      )}

      {/* ── ชื่อผู้ลงรายการ (ครั้งเดียวต่อการเข้าสาขา) ── */}
      {hydrated && (nameOpen || !staff) && (
        <div className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-900/40 p-4 sm:items-center">
          <form onSubmit={confirmName} className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <p className="text-lg font-black text-slate-800">ใครกำลังลงรายการ?</p>
            <p className="mt-1 text-sm text-slate-500">ชื่อจะติดกับทุกรายการที่คุณเพิ่มเข้าบิล</p>
            <input
              autoFocus
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              maxLength={100}
              placeholder="ชื่อ - นามสกุล"
              autoComplete="name"
              className="mt-4 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-400/15"
            />
            <button type="submit" disabled={!draftName.trim()} className="mt-4 h-12 w-full rounded-full bg-linear-to-r from-pink-500 to-rose-500 text-sm font-black text-white shadow-lg shadow-pink-500/25 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none">
              เริ่มลงรายการ
            </button>
            {staff && (
              <button type="button" onClick={() => setNameOpen(false)} className="mt-2 h-10 w-full text-sm font-bold text-slate-400">
                ยกเลิก
              </button>
            )}
          </form>
        </div>
      )}

      {/* ── กล่องขยายรูปสินค้า ── */}
      {zoom && (
        <div role="dialog" aria-modal="true" aria-label={zoom.name} className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-slate-900/85 p-4" onClick={() => setZoom(null)}>
          <button type="button" onClick={() => setZoom(null)} aria-label="ปิด" className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-xl font-bold text-white hover:bg-white/25">×</button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom.src} alt={zoom.name} className="max-h-[78vh] max-w-full rounded-2xl bg-white object-contain" onClick={(event) => event.stopPropagation()} />
          <p className="mt-4 max-w-md text-center text-sm font-bold text-white">{zoom.name}</p>
        </div>
      )}

      <AddPhotoItemModal
        open={addingPhoto}
        staffName={staff}
        onClose={() => setAddingPhoto(false)}
        onAdded={(name) => {
          setFlash(`เพิ่ม “${name}” แล้ว`);
          void loadBill();
        }}
      />
    </div>
  );
}
