import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/stock-request/admin-auth';
import { ApiError, handle } from '@/lib/stock-request/errors';
import { getServiceClient } from '@/lib/stock-request/supabase-admin';
import { optionalText, readJson, requireText, requireUuid } from '@/lib/stock-request/validation';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ productId: string }> };

// แก้ไขสินค้า: ส่งเฉพาะช่องที่เปลี่ยน · ปิดใช้งาน = ซ่อนจากหน้าเลือกสินค้าของสาขา
export const PATCH = handle(async (request: NextRequest, context: Context) => {
  await requireAdmin();
  const { productId } = await context.params;
  const id = requireUuid(productId, 'รหัสสินค้า');
  const body = await readJson(request);
  const patch: Record<string, unknown> = {};
  if ('name' in body) patch.name = requireText(body.name, 200, 'ชื่อสินค้า');
  if ('productCode' in body) patch.product_code = requireText(body.productCode, 100, 'รหัสสินค้า');
  if ('unit' in body) patch.unit = optionalText(body.unit, 50);
  if ('category' in body) patch.category = optionalText(body.category, 100);
  if ('imageUrl' in body) patch.image_url = optionalText(body.imageUrl, 500);
  if ('isActive' in body) {
    if (typeof body.isActive !== 'boolean') throw new ApiError(400, 'SR_INVALID_INPUT', 'สถานะไม่ถูกต้อง');
    patch.is_active = body.isActive;
  }
  if (Object.keys(patch).length === 0) throw new ApiError(400, 'SR_INVALID_INPUT', 'ไม่มีข้อมูลที่ต้องแก้ไข');

  const { error } = await getServiceClient().from('products').update(patch).eq('id', id);
  if (error) {
    if (error.code === '23505') throw new ApiError(400, 'SR_DUPLICATE', 'รหัสสินค้านี้มีอยู่แล้ว');
    throw new ApiError(500, 'SR_DB_ERROR', 'บันทึกสินค้าไม่สำเร็จ');
  }
  return NextResponse.json({ ok: true });
});
