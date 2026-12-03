-- =====================================================================
-- Stock Request: นำเข้าสินค้าจาก Excel + รูปหลายใบต่อสินค้า
-- รันใน SQL Editor ได้ (idempotent) · ไม่แตะตารางของระบบเบิกสินค้า (public)
-- =====================================================================

-- 1) หมวดหมู่ (ถ้ารันไฟล์หมวดหมู่ไปแล้วจะไม่มีผล)
alter table stock_request.products
  add column if not exists category text check (category is null or char_length(category) between 1 and 100);

-- 2) ราคาขาย (บาท)
alter table stock_request.products
  add column if not exists price numeric(12, 2) check (price is null or price >= 0);

comment on column stock_request.products.price is 'ราคาขาย (บาท) จากไฟล์นำเข้า · null = ยังไม่กรอก';

-- 3) รูปเพิ่มเติมของสินค้า (ใบแรก = image_url ของตาราง products)
create table if not exists stock_request.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references stock_request.products (id) on delete cascade,
  url         text not null check (char_length(url) between 1 and 1000),
  sort_order  integer not null default 1 check (sort_order >= 1),
  created_at  timestamptz not null default now(),
  unique (product_id, sort_order)
);

alter table stock_request.product_images enable row level security;
revoke all on stock_request.product_images from public, anon, authenticated;
grant select, insert, update, delete on stock_request.product_images to service_role;

-- 4) สินค้าเดิมที่ยังไม่มีหน่วย ตั้งเป็น "ชิ้น" (แก้ไขภายหลังได้)
update stock_request.products set unit = 'ชิ้น' where unit is null or btrim(unit) = '';

notify pgrst, 'reload schema';
