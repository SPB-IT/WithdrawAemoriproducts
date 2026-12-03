import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/stock-request/admin-auth';
import { ApiError, handle } from '@/lib/stock-request/errors';
import { getServiceClient } from '@/lib/stock-request/supabase-admin';
import { optionalText, readJson, requireText } from '@/lib/stock-request/validation';

export const dynamic = 'force-dynamic';

// รายการสินค้าของแจ้งสินค้าใกล้หมด (stock_request.products) — แยกจากคลังของระบบเบิกสินค้า
export const GET = handle(async () => {
  await requireAdmin();
  const { data, error } = await getServiceClient()
    .from('products')
    .select('id, name, product_code, unit, category, image_url, is_active, updated_at, price, stock_quantity')
    .order('name');
  if (error) throw new ApiError(500, 'SR_DB_ERROR', 'โหลดรายการสินค้าไม่สำเร็จ');
  return NextResponse.json({ products: data ?? [] });
});

export const POST = handle(async (request: NextRequest) => {
  await requireAdmin();
  const body = await readJson(request);
  const row = {
    name: requireText(body.name, 200, 'ชื่อสินค้า'),
    product_code: requireText(body.productCode, 100, 'รหัสสินค้า'),
    unit: optionalText(body.unit, 50),
    category: optionalText(body.category, 100),
    image_url: optionalText(body.imageUrl, 500),
    is_active: true,
  };
  const { data, error } = await getServiceClient().from('products').insert(row).select('id').single();
  if (error) {
    if (error.code === '23505') throw new ApiError(400, 'SR_DUPLICATE', 'รหัสสินค้านี้มีอยู่แล้ว');
    throw new ApiError(500, 'SR_DB_ERROR', 'เพิ่มสินค้าไม่สำเร็จ');
  }
  return NextResponse.json({ id: data.id });
});
