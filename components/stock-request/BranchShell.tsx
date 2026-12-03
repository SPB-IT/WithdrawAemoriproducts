'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch, errorMessage } from '@/lib/stock-request/client';
import type { Branch } from '@/lib/stock-request/types';
import NotificationBell from './NotificationBell';
import { ErrorState, LoadingState } from './ui';

interface BranchContextValue {
  branch: Branch;
}

const BranchCtx = createContext<BranchContextValue | null>(null);

export function useBranch() {
  const value = useContext(BranchCtx);
  if (!value) throw new Error('useBranch must be used inside BranchShell');
  return value;
}

const tabs = [
  { href: '/stock-request/bill', label: 'เลือกสินค้า', icon: '🛍️' },
  { href: '/stock-request/categories', label: 'หมวดหมู่', icon: '🗂️' },
  { href: '/stock-request/cart', label: 'บิลปัจจุบัน', icon: '📋' },
  { href: '/stock-request/history', label: 'ติดตามสถานะ', icon: '🚚' },
];

/** โครงหน้าฝั่งสาขา: ตรวจว่าเลือกสาขาแล้ว แสดงหัวหน้า เมนู และกระดิ่งแจ้งเตือน (ชื่อพนักงานกรอกตอนลงรายการ) */
export default function BranchShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [context, setContext] = useState<BranchContextValue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [awaitingReceipt, setAwaitingReceipt] = useState(0);
  const [cartCount, setCartCount] = useState(0);

  // จำนวนรายการในบิลปัจจุบัน (แสดงเป็นป้ายบนเมนูล่าง) — อัปเดตทุกครั้งที่เปลี่ยนหน้า
  // อัปเดตทันทีเมื่อหน้าอื่นแก้ไขบิล (ส่งสัญญาณ sr-bill-changed) และเมื่อเปลี่ยนหน้า
  const refreshCount = useCallback(() => {
    apiFetch<{ bill: { items: { is_removed: boolean }[] } }>('/api/stock-request/branch/bill')
      .then((data) => setCartCount(data.bill.items.filter((item) => !item.is_removed).length))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = setTimeout(refreshCount, 0);
    window.addEventListener('sr-bill-changed', refreshCount);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('sr-bill-changed', refreshCount);
    };
  }, [pathname, refreshCount]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<{ branch: Branch | null; awaitingReceipt: number }>('/api/stock-request/branch/context');
      if (!data.branch) {
        router.replace('/stock-request');
        return;
      }
      setContext({ branch: data.branch });
      setAwaitingReceipt(data.awaitingReceipt);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <div className="min-h-screen bg-[#fdf4f7] pb-16 text-slate-800">
      {/* หัวหน้าแบบเดียวกับระบบเบิกสินค้า */}
      {/* แถบบนแบบติดหน้าจอ: สาขา + เปลี่ยนสาขา + แจ้งเตือน (บางและไม่มีกรอบ) */}
      <header className="sticky top-0 z-30 bg-linear-to-r from-white via-white to-pink-50/70 shadow-sm shadow-pink-100/60 backdrop-blur">
        <div className="absolute inset-x-0 top-0 h-[3px] bg-linear-to-r from-pink-400 via-rose-400 to-pink-500" />
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2.5 lg:max-w-6xl">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-pink-50 ring-2 ring-pink-100" aria-label="หน้าหลัก">
              <Image src="/logo.png" alt="Aemori" fill sizes="36px" className="object-cover" />
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-sm font-black text-slate-800">{context?.branch.name ?? 'กำลังโหลด...'}</p>
              {context && (
                <Link href="/stock-request?change=1" className="shrink-0 rounded-full bg-pink-50 px-2.5 py-0.5 text-[11px] font-black text-pink-600 ring-1 ring-pink-100 hover:bg-pink-100">
                  เปลี่ยน
                </Link>
              )}
            </div>
          </div>
          {context && <NotificationBell endpoint="/api/stock-request/branch/notifications" mode="list" onOpenBill={() => router.push('/stock-request/history')} />}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-5 pb-28 lg:max-w-6xl">
        {error ? <ErrorState message={error} onRetry={load} /> : context ? <BranchCtx.Provider value={context}>{children}</BranchCtx.Provider> : <LoadingState />}
      </main>

      {/* เมนูหลักด้านล่าง (ทุกหน้าของสาขา) */}
      <nav aria-label="เมนูหลัก" className="fixed inset-x-0 bottom-0 z-40 border-t border-pink-100 bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-4 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-center text-[11px] font-bold text-slate-400 lg:max-w-6xl">
          {tabs.map((tab) => {
            const active = pathname === tab.href;
            const badge = tab.href === '/stock-request/cart' ? cartCount : tab.href === '/stock-request/history' ? awaitingReceipt : 0;
            return (
              <Link key={tab.href} href={tab.href} aria-current={active ? 'page' : undefined} className={`relative flex flex-col items-center gap-0.5 py-1 transition ${active ? 'text-pink-600' : 'hover:text-pink-600'}`}>
                <span className="relative text-lg">
                  {tab.icon}
                  {badge > 0 && (
                    <span className={`absolute -right-3 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black text-white ${tab.href === '/stock-request/history' ? 'bg-rose-500' : 'bg-pink-500'}`}>{badge}</span>
                  )}
                </span>
                {tab.label}
                {active && <span className="absolute -top-2 h-[3px] w-10 rounded-full bg-linear-to-r from-pink-500 to-rose-400" />}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
