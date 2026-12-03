-- =====================================================================
-- Stock Request: หมวดหมู่ของสินค้า (เก็บในตาราง products เดียวกัน)
-- ว่าง (null) = ยังไม่ได้จัดหมวด · หน้าเลือกสินค้าจะจัดกลุ่มตามค่านี้
-- =====================================================================

alter table stock_request.products
  add column if not exists category text check (category is null or char_length(category) between 1 and 100);

create index if not exists products_category_idx on stock_request.products (category);

comment on column stock_request.products.category is 'หมวดหมู่สินค้า (ใช้จัดกลุ่มในหน้าเลือกสินค้าของสาขา) · null = ยังไม่จัดหมวด';

notify pgrst, 'reload schema';
