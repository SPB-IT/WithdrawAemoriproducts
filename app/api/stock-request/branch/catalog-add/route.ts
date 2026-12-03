import { NextRequest, NextResponse } from 'next/server';
import { requireBranchContext } from '@/lib/stock-request/branch-context';
import { ApiError, handle } from '@/lib/stock-request/errors';
import { rpc } from '@/lib/stock-request/queries';
import { getServiceClient } from '@/lib/stock-request/supabase-admin';
import type { BillItemRow } from '@/lib/stock-request/types';
import { readJson, requireOrderQty, requireText, requireUuid } from '@/lib/stock-request/validation';

export const dynamic = 'force-dynamic';

// เลือกสินค้าจากรายการ → เข้าบิลที่เปิดอยู่ทันที (ชื่อ/รหัสดึงจากฐานข้อมูลเสมอ)
export const POST = handle(async (request: NextRequest) => {
  const branch = await requireBranchContext(request);
  const body = await readJson(request);
  const itemId = requireUuid(body.itemId, 'รหัสสินค้า');
  const quantity = body.quantity === undefined ? 1 : requireOrderQty(body.quantity);
  const staffName = requireText(body.staffName, 100, 'ชื่อผู้ลงรายการ');

  const { data: product, error } = await getServiceClient()
    .from('products')
    .select('id, name, product_code, is_active')
    .eq('id', itemId)
    .maybeSingle();
  if (error) throw new ApiError(500, 'SR_DB_ERROR', 'ตรวจสินค้าไม่สำเร็จ กรุณาลองใหม่');
  if (!product || !product.is_active) throw new ApiError(400, 'SR_INVALID_INPUT', 'สินค้านี้ไม่อยู่ในรายการแล้ว');
  if (!product.product_code) throw new ApiError(400, 'SR_INVALID_INPUT', 'สินค้านี้ยังไม่มีรหัสสินค้า แจ้งผู้ดูแล');

  const item = await rpc<BillItemRow>('add_branch_catalog_item', {
    p_branch_id: branch.id,
    p_catalog_item_id: itemId,
    p_product_name: product.name,
    p_product_code: product.product_code,
    p_quantity: quantity,
    p_staff_name: staffName,
  });
  return NextResponse.json({ item });
});
