'use client';

import { KeyboardEvent, MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_UNIT, type ImportRow } from '@/lib/stock-request/product-excel';

// ตารางแบบ Excel: คลุมลากเลือกหลายช่อง · ก็อปปี้/วาง (Ctrl+C / Ctrl+V) · ลูกศร Enter Tab · Delete ล้างช่อง
type Field = 'code' | 'name' | 'category' | 'unit' | 'qty' | 'price';
const COLUMNS: { key: Field; label: string; width: number; right?: boolean; placeholder?: string }[] = [
  { key: 'code', label: 'รหัสสินค้า', width: 150, placeholder: 'SP-0001' },
  { key: 'name', label: 'ชื่อสินค้า', width: 340 },
  { key: 'category', label: 'หมวดหมู่', width: 180, placeholder: 'ยังไม่ระบุ' },
  { key: 'unit', label: 'หน่วย', width: 100, placeholder: 'ชิ้น' },
  { key: 'qty', label: 'จำนวน', width: 110, right: true, placeholder: 'ว่าง' },
  { key: 'price', label: 'ราคาขาย', width: 120, right: true, placeholder: 'ว่าง' },
];

export interface GridStatus {
  text: string;
  tone: 'new' | 'update' | 'warn';
}

interface Props {
  rows: ImportRow[];
  statuses: GridStatus[];
  categories: string[];
  onChange: (rows: ImportRow[]) => void;
  onRemove: (index: number) => void;
}

interface Pos {
  r: number;
  c: number;
}

const display = (row: ImportRow, field: Field) => {
  if (field === 'qty') return row.qty === null ? '' : String(row.qty);
  if (field === 'price') return row.price === null ? '' : String(row.price);
  return row[field] ?? '';
};

function applyValue(row: ImportRow, field: Field, raw: string): ImportRow {
  if (field === 'qty') {
    const digits = raw.replace(/[^0-9]/g, '');
    return { ...row, qty: digits === '' ? null : Number(digits), warnings: [] };
  }
  if (field === 'price') {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    return { ...row, price: cleaned === '' ? null : Number(cleaned), warnings: [] };
  }
  return { ...row, [field]: field === 'code' ? raw.trim() : raw, warnings: [] };
}

export default function ImportSheetGrid({ rows, statuses, categories, onChange, onRemove }: Props) {
  const [anchor, setAnchor] = useState<Pos | null>(null);
  const [end, setEnd] = useState<Pos | null>(null);
  const dragging = useRef(false);
  const mouseFocus = useRef(false); // กันการตั้งจุดเลือกซ้ำตอนโฟกัสมาจากการคลิก
  // ลากมุมล่างขวาเพื่อเติมค่า (แบบ Excel): src = ช่วงต้นทาง, end = จุดที่ลากถึง
  const fillRef = useRef<{ src: { r1: number; r2: number; c1: number; c2: number }; end: Pos } | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const [fillEnd, setFillEnd] = useState<Pos | null>(null);
  const [fillSrc, setFillSrc] = useState<{ r1: number; r2: number; c1: number; c2: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef(rows);
  const boxRef = useRef<{ r1: number; r2: number; c1: number; c2: number } | null>(null);

  // ช่วงที่เลือก (สี่เหลี่ยม)
  const box = useMemo(() => {
    if (!anchor || !end) return null;
    return {
      r1: Math.min(anchor.r, end.r),
      r2: Math.max(anchor.r, end.r),
      c1: Math.min(anchor.c, end.c),
      c2: Math.max(anchor.c, end.c),
    };
  }, [anchor, end]);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  useEffect(() => {
    boxRef.current = box;
  }, [box]);

  const isSelected = (r: number, c: number) => !!box && r >= box.r1 && r <= box.r2 && c >= box.c1 && c <= box.c2;
  const isMulti = !!box && (box.r1 !== box.r2 || box.c1 !== box.c2);

  // ช่องปลายทางของการเติม (ไฮไลต์ระหว่างลาก)
  const fillTarget = useMemo(() => {
    if (!fillSrc || !fillEnd) return null;
    const s = fillSrc;
    return {
      r1: Math.min(s.r1, fillEnd.r),
      r2: Math.max(s.r2, fillEnd.r),
      c1: Math.min(s.c1, fillEnd.c),
      c2: Math.max(s.c2, fillEnd.c),
    };
  }, [fillSrc, fillEnd]);
  const isFillCell = (r: number, c: number) =>
    !!fillTarget && r >= fillTarget.r1 && r <= fillTarget.r2 && c >= fillTarget.c1 && c <= fillTarget.c2 && !isSelected(r, c);

  // จบการเติม: คัดลอกค่าจากช่วงต้นทางไปยังช่องปลายทาง (ถ้าต้นทางหลายช่อง จะวนซ้ำรูปแบบเดิม)
  const finishFill = () => {
    const f = fillRef.current;
    fillRef.current = null;
    setFillEnd(null);
    setFillSrc(null);
    if (!f) return;
    const src = f.src;
    const target = {
      r1: Math.min(src.r1, f.end.r),
      r2: Math.max(src.r2, f.end.r),
      c1: Math.min(src.c1, f.end.c),
      c2: Math.max(src.c2, f.end.c),
    };
    if (target.r1 === src.r1 && target.r2 === src.r2 && target.c1 === src.c1 && target.c2 === src.c2) return;
    const srcH = src.r2 - src.r1 + 1;
    const srcW = src.c2 - src.c1 + 1;
    let next = [...rowsRef.current];
    for (let r = target.r1; r <= target.r2; r++) {
      while (r >= next.length) {
        next.push({ rowNumber: next.length + 1, code: '', name: '', category: '', unit: DEFAULT_UNIT, qty: null, price: null, warnings: [] });
      }
      for (let c = target.c1; c <= target.c2; c++) {
        if (r >= src.r1 && r <= src.r2 && c >= src.c1 && c <= src.c2) continue;
        const sr = src.r1 + (((r - src.r1) % srcH) + srcH) % srcH;
        const sc = src.c1 + (((c - src.c1) % srcW) + srcW) % srcW;
        const value = display(rowsRef.current[sr], COLUMNS[sc].key);
        next = next.map((row, i) => (i === r ? applyValue(row, COLUMNS[c].key, value) : row));
      }
    }
    onChange(next);
    setAnchor({ r: target.r1, c: target.c1 });
    setEnd({ r: target.r2, c: target.c2 });
  };

  const startFill = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    if (!box) return;
    dragging.current = false;
    fillRef.current = { src: box, end: { r: box.r2, c: box.c2 } };
    setFillSrc(box);
    setFillEnd({ r: box.r2, c: box.c2 });
    startAutoScroll();
  };

  // เลื่อนตารางอัตโนมัติเมื่อลากเมาส์ใกล้ขอบบนหรือล่างของตาราง
  const cellAtPointer = (): Pos | null => {
    const el = document.elementFromPoint(pointer.current.x, pointer.current.y);
    const td = el?.closest<HTMLElement>('[data-cell]');
    if (!td?.dataset.cell) return null;
    const [r, c] = td.dataset.cell.split('-').map(Number);
    return Number.isFinite(r) && Number.isFinite(c) ? { r, c } : null;
  };

  const autoScrollTick = () => {
    rafRef.current = null;
    if (!dragging.current && !fillRef.current) return;
    const area = containerRef.current;
    if (area) {
      const rect = area.getBoundingClientRect();
      const { y } = pointer.current;
      const edge = 40;
      let dy = 0;
      if (y > rect.bottom - edge) dy = Math.min(28, 6 + (y - (rect.bottom - edge)) / 2);
      else if (y < rect.top + edge) dy = -Math.min(28, 6 + (rect.top + edge - y) / 2);
      if (dy) area.scrollTop += dy;
      const pos = cellAtPointer();
      if (pos) {
        if (fillRef.current) {
          fillRef.current.end = pos;
          setFillEnd(pos);
        } else setEnd(pos);
      }
    }
    rafRef.current = requestAnimationFrame(autoScrollTick);
  };

  const startAutoScroll = () => {
    if (rafRef.current === null) rafRef.current = requestAnimationFrame(autoScrollTick);
  };

  const stopAutoScroll = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  };

  useEffect(() => {
    const onMove = (event: globalThis.MouseEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    const onUp = () => {
      dragging.current = false;
      stopAutoScroll();
      if (fillRef.current) finishFill();
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    // finishFill ใช้ค่าล่าสุดผ่าน ref และ onChange
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onChange]);

  const cellEl = (r: number, c: number) => document.querySelector<HTMLInputElement>(`[data-cell="${r}-${c}"]`);

  const moveTo = (r: number, c: number, extend = false) => {
    const nr = Math.max(0, Math.min(rowsRef.current.length - 1, r));
    const nc = Math.max(0, Math.min(COLUMNS.length - 1, c));
    if (extend && anchor) setEnd({ r: nr, c: nc });
    else {
      setAnchor({ r: nr, c: nc });
      setEnd({ r: nr, c: nc });
    }
    const el = cellEl(nr, nc);
    el?.focus();
    el?.select();
  };

  const setCell = (r: number, c: number, raw: string) => {
    onChange(rowsRef.current.map((row, i) => (i === r ? applyValue(row, COLUMNS[c].key, raw) : row)));
  };

  const clearSelection = () => {
    if (!box) return;
    let next = rowsRef.current;
    for (let r = box.r1; r <= box.r2; r++) {
      for (let c = box.c1; c <= box.c2; c++) {
        next = next.map((row, i) => (i === r ? applyValue(row, COLUMNS[c].key, '') : row));
      }
    }
    onChange(next);
  };

  // คัดลอก/วางระดับเอกสาร: ทำงานเมื่อโฟกัสอยู่ในตาราง (ไม่ขึ้นกับว่าคลิกตรงไหนของช่อง)
  useEffect(() => {
    const focusedInside = () => !!containerRef.current && containerRef.current.contains(document.activeElement);

    const onCopy = (event: ClipboardEvent) => {
      const b = boxRef.current;
      if (!b || !focusedInside()) return;
      const single = b.r1 === b.r2 && b.c1 === b.c2;
      const el = document.activeElement as HTMLInputElement | null;
      if (single && el && typeof el.selectionStart === 'number' && el.selectionStart !== el.selectionEnd) return; // คัดลอกข้อความในช่องตามปกติ
      const lines: string[] = [];
      for (let r = b.r1; r <= b.r2; r++) {
        const cells: string[] = [];
        for (let c = b.c1; c <= b.c2; c++) cells.push(display(rowsRef.current[r], COLUMNS[c].key));
        lines.push(cells.join('\t'));
      }
      event.clipboardData?.setData('text/plain', lines.join('\n'));
      event.preventDefault();
    };

    const onPaste = (event: ClipboardEvent) => {
      const b = boxRef.current;
      if (!b || !focusedInside()) return;
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!text.includes('\t') && !text.includes('\n')) return; // วางข้อความเดียวตามปกติ
      event.preventDefault();
      const lines = text.replace(/\r/g, '').split('\n');
      if (lines.length && lines[lines.length - 1] === '') lines.pop();
      let next = [...rowsRef.current];
      lines.forEach((line, dr) => {
        line.split('\t').forEach((value, dc) => {
          const r = b.r1 + dr;
          const c = b.c1 + dc;
          if (c >= COLUMNS.length) return;
          while (r >= next.length) {
            next.push({ rowNumber: next.length + 1, code: '', name: '', category: '', unit: DEFAULT_UNIT, qty: null, price: null, warnings: [] });
          }
          next = next.map((row, i) => (i === r ? applyValue(row, COLUMNS[c].key, value) : row));
        });
      });
      onChange(next);
      const endR = Math.min(b.r1 + lines.length - 1, next.length - 1);
      const endC = Math.min(b.c1 + (lines[0]?.split('\t').length ?? 1) - 1, COLUMNS.length - 1);
      setAnchor({ r: b.r1, c: b.c1 });
      setEnd({ r: endR, c: endC });
    };

    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, [onChange]);

  const onMouseDown = (r: number, c: number, event: MouseEvent) => {
    if (event.button !== 0) return;
    dragging.current = true;
    startAutoScroll();
    if (event.shiftKey && anchor) setEnd({ r, c });
    else {
      setAnchor({ r, c });
      setEnd({ r, c });
    }
    // โฟกัสช่องที่คลิก เพื่อให้คัดลอก/วางและพิมพ์ได้ (ไม่เลือกข้อความในช่อง)
    mouseFocus.current = true;
    cellEl(r, c)?.focus({ preventScroll: true });
  };

  const onMouseEnter = (r: number, c: number) => {
    if (fillRef.current) {
      fillRef.current.end = { r, c };
      setFillEnd({ r, c });
    } else if (dragging.current) setEnd({ r, c });
  };

  const onKeyDown = (r: number, c: number, event: KeyboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const key = event.key;
    const extend = event.shiftKey;
    if (key === 'Enter') {
      event.preventDefault();
      moveTo(extend ? r - 1 : r + 1, c);
    } else if (key === 'Tab') {
      event.preventDefault();
      moveTo(r, extend ? c - 1 : c + 1);
    } else if (key === 'ArrowDown') {
      event.preventDefault();
      moveTo(r + 1, c, extend);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      moveTo(r - 1, c, extend);
    } else if (key === 'ArrowRight' && input.selectionStart === input.value.length) {
      event.preventDefault();
      moveTo(r, c + 1, extend);
    } else if (key === 'ArrowLeft' && input.selectionStart === 0) {
      event.preventDefault();
      moveTo(r, c - 1, extend);
    } else if ((key === 'Delete' || key === 'Backspace') && isMulti) {
      event.preventDefault();
      clearSelection();
    } else if (key === 'Escape') {
      input.blur();
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col" onMouseUp={() => (dragging.current = false)} onMouseLeave={() => (dragging.current = false)}>
      <div ref={containerRef} className="min-h-0 flex-1 overflow-auto border border-slate-300 bg-white select-none">
        <table className="border-collapse text-sm" style={{ tableLayout: 'fixed', width: COLUMNS.reduce((s, c) => s + c.width, 0) + 60 + 220 + 70 }}>
          <colgroup>
            <col style={{ width: 60 }} />
            {COLUMNS.map((col) => (
              <col key={col.key} style={{ width: col.width }} />
            ))}
            <col style={{ width: 220 }} />
            <col style={{ width: 70 }} />
          </colgroup>
          <thead className="sticky top-0 z-10">
            <tr className="bg-slate-100 text-xs font-black text-slate-600">
              <th className="border border-slate-300 py-2 text-center">#</th>
              {COLUMNS.map((col) => (
                <th key={col.key} className="border border-slate-300 py-2 text-left">{col.label}</th>
              ))}
              <th className="border border-slate-300 py-2 text-left">สถานะ</th>
              <th className="border border-slate-300 py-2 text-center">ลบ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => {
              const status = statuses[r];
              return (
                <tr key={`${row.rowNumber}-${r}`}>
                  <td className="border border-slate-300 bg-slate-50 text-center text-xs font-bold text-slate-500">{r + 1}</td>
                  {COLUMNS.map((col, c) => {
                    const selected = isSelected(r, c);
                    const active = anchor?.r === r && anchor?.c === c;
                    const fillCell = isFillCell(r, c);
                    const isBottomRight = !!box && r === box.r2 && c === box.c2;
                    return (
                      <td
                        key={col.key}
                        onMouseDown={(e) => onMouseDown(r, c, e)}
                        onMouseEnter={() => onMouseEnter(r, c)}
                        className={`relative border border-slate-300 p-0 ${selected ? 'bg-pink-100' : fillCell ? 'bg-pink-50' : 'bg-white'} ${active ? 'outline outline-2 -outline-offset-2 outline-pink-500' : ''}`}
                      >
                        {isBottomRight && (
                          <div
                            onMouseDown={startFill}
                            title="ลากเพื่อเติมค่า"
                            className="absolute -bottom-1 -right-1 z-20 h-2.5 w-2.5 cursor-crosshair border border-white bg-pink-500"
                          />
                        )}
                        <input
                          data-cell={`${r}-${c}`}
                          value={display(row, col.key)}
                          onChange={(e) => setCell(r, c, e.target.value)}
                          onKeyDown={(e) => onKeyDown(r, c, e)}
                          onFocus={() => {
                            if (mouseFocus.current) {
                              mouseFocus.current = false;
                              return;
                            }
                            if (!isSelected(r, c)) {
                              setAnchor({ r, c });
                              setEnd({ r, c });
                            }
                          }}
                          list={col.key === 'category' ? 'sheet-categories' : undefined}
                          placeholder={col.placeholder}
                          inputMode={col.key === 'qty' || col.key === 'price' ? 'decimal' : undefined}
                          className={`block h-full w-full bg-transparent px-2 py-1.5 outline-none ${col.right ? 'text-right' : ''} ${col.key === 'code' ? 'font-mono' : ''}`}
                        />
                      </td>
                    );
                  })}
                  <td className={`border border-slate-300 px-2 text-xs font-bold ${status?.tone === 'warn' ? 'bg-amber-50 text-amber-700' : status?.tone === 'update' ? 'text-sky-700' : 'text-emerald-700'}`}>
                    {status?.text}
                  </td>
                  <td className="border border-slate-300 text-center">
                    <button type="button" onClick={() => onRemove(r)} className="px-2 py-1 text-xs font-bold text-rose-500 hover:underline">ลบ</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <datalist id="sheet-categories">
          {categories.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        ลากคลุมเพื่อเลือกหลายช่อง · Ctrl+C / Ctrl+V คัดลอกและวางได้ (รวมจาก Excel) · ลูกศร / Enter / Tab เลื่อนช่อง · Delete ล้างช่องที่เลือก
      </p>
    </div>
  );
}
