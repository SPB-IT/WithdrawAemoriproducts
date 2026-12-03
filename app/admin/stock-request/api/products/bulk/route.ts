import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/stock-request/admin-auth';
import { ApiError, handle } from '@/lib/stock-request/errors';
import { getServiceClient } from '@/lib/stock-request/supabase-admin';
import { readJson } from '@/lib/stock-request/validation';

export const dynamic = 'force-dynamic';

interface BulkRow {
  code: string;
  name: string;
  category: string | null;
  unit: string | null;
  qty: number | null;
  price: number | null;
}

// นำเข้าสินค้าจากหน้าพรีวิว: รหัสซ้ำ = อัปเดต (เฉพาะช่องที่กรอก) · รหัสใหม่ = เพิ่ม
export const POST = handle(async (request: NextRequest) => {
  await requireAdmin();
  const body = await readJson(request);
  if (!Array.isArray(body.rows)) throw new ApiError(400, 'SR_INVALID_INPUT', 'ข้อมูลนำเข้าไม่ถูกต้อง');
  const rows = body.rows as BulkRow[];
  if (rows.length === 0 || rows.length > 1000) throw new ApiError(400, 'SR_INVALID_INPUT', 'นำเข้าได้ 1–1000 รายการต่อครั้ง');

  const db = getServiceClient();
  const codes = [...new Set(rows.map((r) => String(r.code ?? '').trim()).filter(Boolean))];
  const { data: existing, error: findError } = await db.from('products').select('id, product_code').in('product_code', codes);
  if (findError) throw new ApiError(500, 'SR_DB_ERROR', 'ตรวจสินค้าเดิมไม่สำเร็จ');
  const existingByCode = new Map((existing ?? []).map((row: { id: string; product_code: string }) => [row.product_code, row.id]));

  let created = 0;
  let updated = 0;
  const failed: { code: string; error: string }[] = [];

  for (const row of rows) {
    const code = String(row.code ?? '').trim();
    const name = String(row.name ?? '').trim();
    if (!code || !name) {
      failed.push({ code: code || '(ไม่มีรหัส)', error: 'ต้องมีรหัสและชื่อสินค้า' });
      continue;
    }
    const fields: Record<string, unknown> = { name };
    if (row.category && String(row.category).trim()) fields.category = String(row.category).trim().slice(0, 100);
    if (row.unit && String(row.unit).trim()) fields.unit = String(row.unit).trim().slice(0, 50);
    if (row.qty !== null && row.qty !== undefined && Number.isFinite(row.qty)) fields.stock_quantity = Math.max(0, Math.floor(row.qty));
    if (row.price !== null && row.price !== undefined && Number.isFinite(row.price) && row.price >= 0) fields.price = row.price;

    const existingId = existingByCode.get(code);
    if (existingId) {
      const { error } = await db.from('products').update(fields).eq('id', existingId);
      if (error) failed.push({ code, error: 'อัปเดตไม่สำเร็จ' });
      else updated += 1;
    } else {
      const { error } = await db.from('products').insert({ unit: 'ชิ้น', ...fields, product_code: code, is_active: true });
      if (error) failed.push({ code, error: error.code === '23505' ? 'รหัสซ้ำ' : 'เพิ่มไม่สำเร็จ' });
      else {
        created += 1;
        existingByCode.set(code, 'new');
      }
    }
  }

  return NextResponse.json({ created, updated, failed });
});
