'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { SR_HQ_API, SR_HQ_HOME } from '@/lib/stock-request/constants';
import { ClientApiError, apiFetch, errorMessage } from '@/lib/stock-request/client';
import type { AdminProfile } from '@/lib/stock-request/types';
import NotificationBell from './NotificationBell';
import { ErrorState, LoadingState } from './ui';

const AdminCtx = createContext<AdminProfile | null>(null);

export function useAdmin() {
  const admin = useContext(AdminCtx);
  if (!admin) throw new Error('useAdmin must be used inside HqShell');
  return admin;
}

// เมนูหลังบ้าน แบ่งเป็นกลุ่มตามงาน: วันนี้ / บิล / คลัง / ตรวจสอบ
const groups = [
  { title: 'งานวันนี้', links: [{ href: SR_HQ_HOME, label: 'ภาพรวม', icon: '📊' }] },
  {
    title: 'บิล',
    links: [
      { href: `${SR_HQ_HOME}/bills`, label: 'บิลทุกสาขา', icon: '🧾' },
      { href: `${SR_HQ_HOME}/pick`, label: 'แพ็คของ', icon: '📦' },
    ],
  },
  {
    title: 'คลัง',
    links: [{ href: `${SR_HQ_HOME}/products`, label: 'สินค้า', icon: '🛍️' }],
  },
  {
    title: 'ตรวจสอบ',
    links: [
      { href: `${SR_HQ_HOME}/branches`, label: 'ประวัติบิล', icon: '🗂️' },
      { href: `${SR_HQ_HOME}/audit`, label: 'ประวัติการแก้ไข', icon: '🕘' },
    ],
  },
];

const allLinks = groups.flatMap((group) => group.links);

type State = { kind: 'loading' } | { kind: 'ready'; admin: AdminProfile } | { kind: 'error'; message: string };

/**
 * โครงหน้าฝั่งสำนักงานใหญ่ของระบบแจ้งสินค้าใกล้หมด (เมนูซ้ายบนคอม · แถบไอคอนบนมือถือ)
 * สิทธิ์เข้าใช้ = โหมดผู้ดูแลเดิม (/admin/access) เหมือนระบบเบิกสินค้าเดิม ไม่ต้องเลือกชื่อ
 */
export default function HqShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ admin: AdminProfile }>(`${SR_HQ_API}/me`);
      setState({ kind: 'ready', admin: data.admin });
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 401) {
        window.location.replace(`/admin/access?returnTo=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      setState({ kind: 'error', message: errorMessage(err) });
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const admin = state.kind === 'ready' ? state.admin : null;
  const isActive = (href: string) => (href === SR_HQ_HOME ? pathname === href : pathname.startsWith(href));
  const body =
    state.kind === 'ready' ? (
      <AdminCtx.Provider value={state.admin}>{children}</AdminCtx.Provider>
    ) : state.kind === 'error' ? (
      <ErrorState message={state.message} onRetry={load} />
    ) : (
      <LoadingState label="กำลังตรวจสอบสิทธิ์..." />
    );

  return (
    <div className="min-h-screen bg-[#fdf4f7] text-slate-800 md:flex">
      {/* ── เมนูซ้าย (คอม) ── */}
      <aside className="hidden w-60 shrink-0 flex-col bg-[#2b1b24] text-pink-50 md:sticky md:top-0 md:flex md:h-screen">
        <Link href={SR_HQ_HOME} className="flex items-center gap-3 px-5 pb-4 pt-6">
          <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-pink-100 ring-2 ring-pink-300/30">
            <Image src="/logo.png" alt="Aemori" fill sizes="40px" className="object-cover" priority />
          </span>
          <span className="min-w-0">
            <span className="block text-lg font-black leading-tight">Aemori</span>
            <span className="block truncate text-[11px] font-bold uppercase tracking-widest text-pink-300">แจ้งสินค้าใกล้หมด</span>
          </span>
        </Link>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2" aria-label="เมนูหลังบ้าน">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="px-3 pb-1.5 text-[10px] font-black uppercase tracking-widest text-pink-300/70">{group.title}</p>
              <ul className="space-y-0.5">
                {group.links.map((link) => {
                  const active = isActive(link.href);
                  return (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        aria-current={active ? 'page' : undefined}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition ${active ? 'bg-pink-500 text-white shadow-md shadow-pink-900/30' : 'text-pink-100/80 hover:bg-white/10 hover:text-white'}`}
                      >
                        <span className="text-base">{link.icon}</span>
                        {link.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="space-y-2 border-t border-white/10 p-4">
          {admin && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-pink-200">แจ้งเตือน</span>
              <NotificationBell endpoint={`${SR_HQ_API}/notifications`} mode="list" placement="sidebar" onOpenBill={(billId) => router.push(`${SR_HQ_HOME}/bills/${billId}`)} />
            </div>
          )}
          <form action="/api/admin/logout" method="post">
            <button type="submit" className="w-full rounded-xl px-3 py-2 text-left text-xs font-bold text-pink-200/80 hover:bg-white/10 hover:text-white">
              ออกจากโหมดผู้ดูแล
            </button>
          </form>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* ── แถบบนมือถือ: โลโก้ + แจ้งเตือน + ไอคอนเมนู ── */}
        <header className="sticky top-0 z-30 border-b border-pink-100 bg-white/95 px-3 py-2.5 backdrop-blur md:hidden">
          <div className="flex items-center justify-between gap-3">
            <Link href={SR_HQ_HOME} className="flex min-w-0 items-center gap-2">
              <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-pink-50">
                <Image src="/logo.png" alt="Aemori" fill sizes="32px" className="object-cover" />
              </span>
              <span className="truncate text-sm font-black text-slate-800">แจ้งสินค้าใกล้หมด</span>
            </Link>
            {admin && <NotificationBell endpoint={`${SR_HQ_API}/notifications`} mode="list" onOpenBill={(billId) => router.push(`${SR_HQ_HOME}/bills/${billId}`)} />}
          </div>
          <nav className="mt-2 grid grid-cols-6 gap-1 text-center text-[10px] font-bold" aria-label="เมนูหลังบ้าน">
            {allLinks.map((link) => {
              const active = isActive(link.href);
              return (
                <Link key={link.href} href={link.href} aria-current={active ? 'page' : undefined} className={`rounded-lg py-1.5 ${active ? 'bg-pink-500 text-white' : 'text-slate-500'}`}>
                  <span className="block text-base">{link.icon}</span>
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="w-full px-4 py-6 sm:px-6 lg:px-8 2xl:px-10">
          {body}
          <form action="/api/admin/logout" method="post" className="mt-8 md:hidden">
            <button type="submit" className="text-xs font-bold text-slate-400 hover:text-rose-600">ออกจากโหมดผู้ดูแล</button>
          </form>
        </main>
      </div>
    </div>
  );
}
