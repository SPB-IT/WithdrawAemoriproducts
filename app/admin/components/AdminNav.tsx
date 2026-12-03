'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/admin/dashboard', label: 'แดชบอร์ด', icon: '📊' },
  { href: '/admin/requisitions', label: 'ใบเบิก', icon: '📝' },
  { href: '/admin/reports', label: 'รายงาน', icon: '📈' },
  { href: '/admin/inventory', label: 'คลัง', icon: '📦' },
];

export default function AdminNav() {
  const pathname = usePathname();
  return (
    <nav className="overflow-hidden rounded-2xl bg-[#2b1b24] p-4 text-pink-50 shadow-sm shadow-pink-900/20 sm:p-5 md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-60 md:flex-col md:overflow-y-auto md:rounded-none md:p-5 md:shadow-none">
      <div className="flex items-center justify-between gap-4 md:flex-col md:items-stretch md:justify-start md:gap-6">
        <div className="flex min-w-0 items-center gap-3.5 md:pt-1">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-pink-100 ring-2 ring-pink-300/30">
            <Image src="/logo.png" alt="Aemori" fill sizes="48px" className="object-cover" priority />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-black leading-tight tracking-tight text-white">Aemori</p>
            <p className="mt-0.5 hidden truncate text-[11px] font-bold uppercase tracking-widest text-pink-300 sm:block">ระบบจัดการเบิกของ Aemori</p>
          </div>
        </div>
        <div className="hidden items-center gap-1 rounded-xl bg-white/5 p-1 text-xs font-bold ring-1 ring-white/10 md:flex md:flex-col md:items-stretch md:gap-1 md:bg-transparent md:p-0 md:text-sm md:ring-0">
          {links.map((link) => {
            const active = pathname === link.href;
            return <Link key={link.href} href={link.href} aria-current={active ? 'page' : undefined} className={`rounded-lg px-4 py-2 transition-all md:rounded-xl md:px-3 md:py-2.5 ${active ? 'bg-pink-500 text-white shadow-md shadow-pink-900/30' : 'text-pink-100/80 hover:bg-white/10 hover:text-white'}`}>{link.icon} {link.label}</Link>;
          })}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-white/5 p-1 text-center text-[11px] font-bold ring-1 ring-white/10 md:hidden">
        {links.map((link) => {
          const active = pathname === link.href;
          return <Link key={link.href} href={link.href} aria-current={active ? 'page' : undefined} className={`rounded-lg px-1 py-2 ${active ? 'bg-pink-500 text-white shadow-sm' : 'text-pink-100/80'}`}><span className="block text-base">{link.icon}</span>{link.label}</Link>;
        })}
      </div>
      <form action="/api/admin/logout" method="post" className="mt-3 flex flex-wrap items-center justify-end gap-2 md:mt-auto md:justify-start md:border-t md:border-white/10 md:pt-4">
        <button type="submit" className="rounded-lg px-3 py-1.5 text-[11px] font-bold text-pink-200/80 transition-colors hover:bg-white/10 hover:text-white">ออกจากโหมดผู้ดูแล</button>
      </form>
    </nav>
  );
}
