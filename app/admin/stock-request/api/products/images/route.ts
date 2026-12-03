import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/stock-request/admin-auth';
import { ApiError, handle } from '@/lib/stock-request/errors';
import { getServiceClient } from '@/lib/stock-request/supabase-admin';
import { readJson } from '@/lib/stock-request/validation';

export const dynamic = 'force-dynamic';

const PRODUCT_IMAGE_BUCKET = 'product-images'; // ที่เก็บรูปแบบสาธารณะ (ใช้ร่วมกับรูปสินค้าเดิม)
const MAX_BYTES = 2_000_000;

// อัปโหลดรูปหนึ่งใบให้สินค้าที่มีรหัสตรงกัน · index 1 = รูปหลัก (อัปเดต image_url ด้วย)
export const POST = handle(async (request: NextRequest) => {
  await requireAdmin();
  const body = await readJson(request);
  const code = String(body.code ?? '').trim();
  const index = Number(body.index ?? 1);
  const dataUrl = String(body.dataUrl ?? '');
  if (!code) throw new ApiError(400, 'SR_INVALID_INPUT', 'ไม่มีรหัสสินค้า');
  if (!Number.isInteger(index) || index < 1 || index > 20) throw new ApiError(400, 'SR_INVALID_INPUT', 'ลำดับรูปไม่ถูกต้อง');
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!match) throw new ApiError(400, 'SR_INVALID_INPUT', 'รูปแบบรูปไม่ถูกต้อง');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new ApiError(400, 'SR_INVALID_INPUT', 'ไฟล์รูปใหญ่เกินไป');

  const db = getServiceClient();
  const { data: product, error: findError } = await db.from('products').select('id').eq('product_code', code).maybeSingle();
  if (findError) throw new ApiError(500, 'SR_DB_ERROR', 'ค้นหาสินค้าไม่สำเร็จ');
  if (!product) throw new ApiError(404, 'SR_NOT_FOUND', `ไม่พบสินค้ารหัส ${code}`);

  const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
  const safeCode = code.replace(/[^A-Za-z0-9_-]/g, '_');
  const path = `stock-request/${safeCode}/${index}-${Date.now()}.${ext}`;
  const { error: uploadError } = await db.storage.from(PRODUCT_IMAGE_BUCKET).upload(path, bytes, { contentType: match[1], upsert: false });
  if (uploadError) throw new ApiError(500, 'SR_STORAGE_ERROR', 'อัปโหลดรูปไม่สำเร็จ');
  const { data: publicData } = db.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(path);
  const url = publicData.publicUrl;

  // รูปเดิมลำดับเดียวกัน ถูกแทนที่ (ไม่ลบไฟล์เก่าในที่เก็บเพื่อความปลอดภัย)
  const { error: upsertError } = await db
    .from('product_images')
    .upsert({ product_id: product.id, url, sort_order: index }, { onConflict: 'product_id,sort_order' });
  if (upsertError) throw new ApiError(500, 'SR_DB_ERROR', 'บันทึกรูปไม่สำเร็จ');

  if (index === 1) {
    const { error } = await db.from('products').update({ image_url: url }).eq('id', product.id);
    if (error) throw new ApiError(500, 'SR_DB_ERROR', 'ตั้งรูปหลักไม่สำเร็จ');
  }
  return NextResponse.json({ url });
});
