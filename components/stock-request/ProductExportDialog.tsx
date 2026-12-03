'use client';

import { useMemo, useState } from 'react';
import { ExportProduct, downloadProductSheets } from '@/lib/stock-request/product-excel';
import { Modal, primaryButton, secondaryButton } from './ui';

const UNCATEGORIZED = 'ยังไม่จัดหมวด';

interface Props {
  open: boolean;
  onClose: () => void;
  products: ExportProduct[];
}

// ส่งออกสินค้า: ชีตเดียวทั้งหมด หรือแยกหนึ่งชีตต่อหนึ่งหมวด (เลือกหมวดที่ต้องการได้)
export default function ProductExportDialog({ open, onClose, products }: Props) {
  const [mode, setMode] = useState<'single' | 'category'>('single');
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach((p) => {
      const key = p.category || UNCATEGORIZED;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => (a[0] === UNCATEGORIZED ? 1 : b[0] === UNCATEGORIZED ? -1 : a[0].localeCompare(b[0], 'th')));
  }, [products]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const selected = picked ?? new Set(categories.map(([name]) => name));

  const toggle = (name: string) => {
    const next = new Set(selected);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setPicked(next);
  };

  const download = () => {
    if (mode === 'single') {
      downloadProductSheets([{ name: 'สินค้า', products }], 'สินค้าแจ้งใกล้หมด');
    } else {
      const groups = categories
        .filter(([name]) => selected.has(name))
        .map(([name]) => ({ name, products: products.filter((p) => (p.category || UNCATEGORIZED) === name) }));
      if (groups.length === 0) return;
      downloadProductSheets(groups, 'สินค้าแจ้งใกล้หมด');
    }
    onClose();
  };

  const chosenCount = mode === 'single' ? products.length : products.filter((p) => selected.has(p.category || UNCATEGORIZED)).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="ส่งออกสินค้า (Excel)"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>ยกเลิก</button>
          <button type="button" onClick={download} disabled={chosenCount === 0} className={primaryButton}>ดาวน์โหลด ({chosenCount} รายการ)</button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-pink-50 p-1">
          <button type="button" onClick={() => setMode('single')} aria-pressed={mode === 'single'} className={`h-10 rounded-xl text-sm font-black ${mode === 'single' ? 'bg-white text-pink-700 shadow-sm' : 'text-slate-500'}`}>
            ชีตเดียว (ทั้งหมด)
          </button>
          <button type="button" onClick={() => setMode('category')} aria-pressed={mode === 'category'} className={`h-10 rounded-xl text-sm font-black ${mode === 'category' ? 'bg-white text-pink-700 shadow-sm' : 'text-slate-500'}`}>
            แยกชีตตามหมวด
          </button>
        </div>

        {mode === 'category' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>เลือกหมวดที่จะส่งออก ({selected.size}/{categories.length})</span>
              <button type="button" onClick={() => setPicked(selected.size === categories.length ? new Set() : new Set(categories.map(([n]) => n)))} className="text-pink-600 hover:underline">
                {selected.size === categories.length ? 'ยกเลิกทั้งหมด' : 'เลือกทั้งหมด'}
              </button>
            </div>
            <ul className="max-h-72 divide-y divide-pink-50 overflow-y-auto rounded-xl ring-1 ring-pink-100">
              {categories.map(([name, count]) => (
                <li key={name}>
                  <label className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 hover:bg-pink-50/60">
                    <span className="flex items-center gap-3">
                      <input type="checkbox" checked={selected.has(name)} onChange={() => toggle(name)} className="h-4 w-4 accent-pink-600" />
                      <span className="font-bold text-slate-800">{name}</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{count} รายการ · ชีต “{name.slice(0, 28)}”</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
        {mode === 'single' && <p className="text-sm text-slate-600">ส่งออกสินค้าทั้งหมดเป็นชีตเดียว ชื่อชีต “สินค้า”</p>}
      </div>
    </Modal>
  );
}
