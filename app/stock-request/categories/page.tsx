'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import BranchShell from '@/components/stock-request/BranchShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/stock-request/ui';
import { apiFetch, errorMessage } from '@/lib/stock-request/client';

interface CatalogItem {
  id: string;
  image_url: string | null;
  category: string | null;
}

const UNCATEGORIZED = 'ยังไม่จัดหมวด';

export default function CategoriesPage() {
  return (
    <BranchShell>
      <Categories />
    </BranchShell>
  );
}

// หมวดหมู่: แตะหมวดเพื่อไปดูสินค้าในหมวดนั้น
function Categories() {
  const router = useRouter();
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ items: CatalogItem[] }>('/api/stock-request/branch/catalog')
      .then((data) => !cancelled && setItems(data.items))
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const groups = useMemo(() => {
    const map = new Map<string, { count: number; image: string | null }>();
    (items ?? []).forEach((item) => {
      const key = item.category || UNCATEGORIZED;
      const entry = map.get(key) ?? { count: 0, image: null };
      entry.count += 1;
      if (!entry.image && item.image_url) entry.image = item.image_url;
      map.set(key, entry);
    });
    return [...map.entries()].sort((a, b) => (a[0] === UNCATEGORIZED ? 1 : b[0] === UNCATEGORIZED ? -1 : a[0].localeCompare(b[0], 'th')));
  }, [items]);

  if (error) return <ErrorState message={error} />;
  if (!items) return <LoadingState label="กำลังโหลดหมวดหมู่..." />;
  if (groups.length === 0) return <EmptyState icon="🗂️" title="ยังไม่มีหมวดหมู่" description="สินค้ายังไม่ได้จัดหมวด" />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-black text-slate-800">หมวดหมู่สินค้า</h1>
        <p className="text-xs font-semibold text-slate-500">แตะหมวดเพื่อดูสินค้าในหมวดนั้น</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {groups.map(([name, info]) => (
          <button
            key={name}
            type="button"
            onClick={() => router.push(`/stock-request/bill?category=${encodeURIComponent(name)}`)}
            className="flex flex-col gap-3 rounded-2xl bg-white p-3 text-left shadow-sm ring-1 ring-pink-100/70 transition hover:shadow-md active:scale-[0.98]"
          >
            <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-pink-50">
              {info.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={info.image} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-4xl opacity-40">🗂️</div>
              )}
            </div>
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-slate-800">{name}</p>
                <p className="text-xs font-semibold text-slate-400">{info.count} รายการ</p>
              </div>
              <span className="text-xl font-black text-pink-400">›</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
