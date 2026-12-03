'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState, ErrorState, InlineError, LoadingState, Modal, Spinner, inputClass, primaryButton, secondaryButton } from '@/components/stock-request/ui';
import { apiFetch, errorMessage, formatDateTime } from '@/lib/stock-request/client';

interface PickingBill {
  id: string;
  bill_no: string;
  branch_name: string;
  billed_at: string | null;
  total: number;
  picked: number;
  version: number;
  checkers: string[];
}

const REFRESH_MS = 15_000;
// แพ็คของ: รายการบิลที่รอแพ็ค · ปุ่มจัดส่งเพียงปุ่มเดียว กดแล้วเลือกสาขาที่จะส่ง (สาขาที่ยังแพ็คไม่ครบจะเลือกไม่ได้)
export default function PickingListPage() {
  const [bills, setBills] = useState<PickingBill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shipOpen, setShipOpen] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [shipper, setShipper] = useState('');
  const [shipBusy, setShipBusy] = useState(false);
  const [shipError, setShipError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(async () => {
    try {
      setBills((await apiFetch<{ bills: PickingBill[] }>('/admin/stock-request/api/picking')).bills);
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

  const isReady = (bill: PickingBill) => bill.total > 0 && bill.picked === bill.total;
  const readyCount = useMemo(() => (bills ?? []).filter(isReady).length, [bills]);

  const openShip = () => {
    setShipError(null);
    setShipper('');
    // เลือกล่วงหน้าเฉพาะบิลที่แพ็คครบ
    setChosen(new Set((bills ?? []).filter(isReady).map((bill) => bill.id)));
    setShipOpen(true);
  };

  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // จัดส่งทีละบิลตามที่เลือก (ใช้ชื่อผู้ส่งเดียวกัน) และรายงานผลรวม
  const confirmShip = async () => {
    const name = shipper.trim();
    if (!name) return setShipError('กรุณาระบุชื่อผู้ส่ง');
    const targets = (bills ?? []).filter((bill) => chosen.has(bill.id) && isReady(bill));
    if (targets.length === 0) return setShipError('เลือกสาขาที่แพ็คครบแล้วอย่างน้อย 1 สาขา');
    setShipBusy(true);
    setShipError(null);
    const failed: string[] = [];
    let shipped = 0;
    setProgress({ done: 0, total: targets.length });
    for (let i = 0; i < targets.length; i++) {
      const bill = targets[i];
      try {
        await apiFetch(`/admin/stock-request/api/bills/${bill.id}/ship`, { method: 'POST', json: { expectedVersion: bill.version, shipperName: name } });
        shipped += 1;
      } catch (err) {
        failed.push(`${bill.branch_name}: ${errorMessage(err)}`);
      }
      setProgress({ done: i + 1, total: targets.length });
    }
    setProgress(null);
    setShipBusy(false);
    setShipOpen(false);
    setNotice(`จัดส่งแล้ว ${shipped} สาขา${failed.length ? ` · ไม่สำเร็จ ${failed.length}` : ''}${failed.length ? ` (${failed.join(' · ')})` : ''}`);
    await load();
  };

  if (error && !bills) return <ErrorState message={error} onRetry={load} />;
  if (!bills) return <LoadingState label="กำลังโหลดบิลที่รอแพ็คของ..." />;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">📦 แพ็คของ</h1>
          <p className="text-sm text-slate-500">บิลที่ตัดแล้วรอแพ็คของ · แตะบิลเพื่อเริ่มแพ็ค (ติ๊กทีละรายการ)</p>
        </div>
        <button type="button" onClick={openShip} disabled={readyCount === 0} className={`${primaryButton} px-6 py-3`}>
          🚚 จัดส่ง{readyCount ? ` (${readyCount} สาขาพร้อม)` : ''}
        </button>
      </div>

      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-700">✅ {notice}</p>}

      {bills.length === 0 ? (
        <EmptyState icon="✅" title="ไม่มีบิลที่รอแพ็คของ" description="เมื่อสำนักงานใหญ่ตัดบิลแล้ว บิลจะมาแสดงที่นี่" />
      ) : (
        <ul className="space-y-3">
          {bills.map((bill) => {
            const done = isReady(bill);
            const percent = bill.total ? Math.round((bill.picked / bill.total) * 100) : 0;
            return (
              <li key={bill.id}>
                <Link href={`/admin/stock-request/bills/${bill.id}/pick`} className="block rounded-2xl border border-pink-100 bg-white p-4 shadow-sm transition hover:border-pink-300 hover:shadow-md active:scale-[0.99]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-black text-slate-800">{bill.branch_name}</p>
                      <p className="font-mono text-xs text-slate-500">{bill.bill_no}</p>
                      <p className="text-[11px] text-slate-400">ตัดบิล {formatDateTime(bill.billed_at)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-black ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-pink-100 text-pink-700'}`}>
                      {done ? '✓ ครบแล้ว' : `${bill.picked}/${bill.total}`}
                    </span>
                  </div>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full transition-all ${done ? 'bg-emerald-500' : 'bg-linear-to-r from-pink-500 to-rose-400'}`} style={{ width: `${percent}%` }} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* กล่องเลือกสาขาที่จะจัดส่ง */}
      <Modal
        open={shipOpen}
        onClose={shipBusy ? () => undefined : () => setShipOpen(false)}
        title="จัดส่งสาขา"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setShipOpen(false)} disabled={shipBusy} className={secondaryButton}>ยกเลิก</button>
            <button type="button" onClick={confirmShip} disabled={shipBusy} className={primaryButton}>
              {shipBusy && <Spinner className="h-4 w-4" />}
              {shipBusy && progress ? `กำลังจัดส่ง ${progress.done}/${progress.total}` : `🚚 ยืนยันจัดส่ง (${chosen.size})`}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="block text-sm font-black text-slate-700">ชื่อผู้ส่ง <span className="text-rose-500">*</span></label>
            <input value={shipper} onChange={(e) => setShipper(e.target.value)} className={inputClass} maxLength={100} placeholder="ชื่อผู้ส่ง (ใช้ชื่อเดียวกันทุกสาขาที่เลือก)" />
          </div>

          <ul className="max-h-[50vh] divide-y divide-pink-50 overflow-y-auto rounded-xl ring-1 ring-pink-100">
            {bills.map((bill) => {
              const done = isReady(bill);
              const left = bill.total - bill.picked;
              return (
                <li key={bill.id}>
                  <label className={`flex items-center justify-between gap-3 px-3 py-3 ${done ? 'cursor-pointer hover:bg-pink-50/60' : 'bg-slate-50 text-slate-400'}`}>
                    <span className="flex min-w-0 items-center gap-3">
                      <input type="checkbox" checked={chosen.has(bill.id)} disabled={!done} onChange={() => toggle(bill.id)} className="h-4 w-4 accent-pink-600" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-black">{bill.branch_name}</span>
                        <span className="block font-mono text-[11px]">{bill.bill_no}</span>
                      </span>
                    </span>
                    {done ? (
                      <span className="shrink-0 text-xs font-black text-emerald-700">✓ แพ็คครบ</span>
                    ) : (
                      <span className="shrink-0 text-xs font-black text-rose-600">ยังไม่ได้จัดของ {left} รายการ</span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
          <InlineError message={shipError} />
        </div>
      </Modal>
    </div>
  );
}
