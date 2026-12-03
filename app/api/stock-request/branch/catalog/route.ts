import { NextRequest, NextResponse } from 'next/server';
import { requireBranchContext } from '@/lib/stock-request/branch-context';
import { ApiError, handle } from '@/lib/stock-request/errors';
import { getServiceClient } from '@/lib/stock-request/supabase-admin';

export const dynamic = 'force-dynamic';

// รายการสินค้าของแจ้งสินค้าใกล้หมด (stock_request.products) — แยกจากรายการของระบบเบิกสินค้า
export const GET = handle(async (request: NextRequest) => {
  await requireBranchContext(request);
  const { data, error } = await getServiceClient()
    .from('products')
    .select('id, name, unit, image_url, product_code, category, price, stock_quantity')
    .eq('is_active', true)
    .order('name');
  if (error) throw new ApiError(500, 'SR_DB_ERROR', 'โหลดรายการสินค้าไม่สำเร็จ กรุณาลองใหม่');
  return NextResponse.json({ items: data ?? [] });
});
