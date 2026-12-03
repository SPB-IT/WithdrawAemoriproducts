-- =====================================================================
-- Stock Request: ตะกร้าฝั่งสาขา
-- สาขาเลือกสินค้าจากรายการ (ไม่ต้องถ่ายรูป) หรือถ่ายรูปสินค้าที่ไม่มีในรายการ
-- ทั้งสองแบบเก็บในตะกร้าบนเซิร์ฟเวอร์ แล้วส่งเข้าบิลที่เปิดอยู่พร้อมกันทีเดียว
-- เขียนผ่าน API ด้วย service role เท่านั้น (anon/authenticated ไม่มีสิทธิ์)
-- =====================================================================

-- 1) รายการในบิลจากการเลือกสินค้าในรายการ ไม่ต้องมีรูป
alter table stock_request.bill_items
  add column if not exists catalog_item_id uuid;

comment on column stock_request.bill_items.catalog_item_id is 'รหัสสินค้าในรายการ (public.items) ถ้าสาขาเลือกจากรายการ · null = ถ่ายรูปสินค้าเอง';

alter table stock_request.bill_items drop constraint if exists bill_items_branch_source;
alter table stock_request.bill_items add constraint bill_items_branch_source check (
  source = 'hq' or (stock_on_hand is not null and (photo_path is not null or catalog_item_id is not null))
);

-- 2) ตะกร้า: ทุกบรรทัดต้องระบุชื่อพนักงานที่กด
create table if not exists stock_request.cart_lines (
  id                uuid primary key default gen_random_uuid(),
  branch_id         bigint not null,
  kind              text not null check (kind in ('catalog', 'photo')),
  catalog_item_id   uuid,
  product_name      text not null check (char_length(product_name) between 1 and 200),
  product_code      text not null check (char_length(product_code) between 1 and 100),
  quantity          integer not null check (quantity between 1 and 100000),
  staff_note        text check (staff_note is null or char_length(staff_note) <= 1000),
  photo_path        text,
  added_by_name     text not null check (char_length(added_by_name) between 1 and 100),
  created_at        timestamptz not null default now(),
  constraint cart_lines_kind_shape check (
    (kind = 'catalog' and catalog_item_id is not null and photo_path is null)
    or (kind = 'photo' and photo_path is not null and catalog_item_id is null)
  )
);

create index if not exists cart_lines_branch_idx on stock_request.cart_lines (branch_id, created_at);

alter table stock_request.cart_lines enable row level security;
revoke all on stock_request.cart_lines from public, anon, authenticated;
grant select, insert, update, delete on stock_request.cart_lines to service_role;

-- 3) ส่งตะกร้าเข้าบิล: ทำทั้งหมดในธุรกรรมเดียว (สำเร็จทั้งหมดหรือไม่เลย)
create or replace function stock_request.submit_branch_cart(p_branch_id bigint)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_name  text;
  v_bill         stock_request.bills;
  v_line         stock_request.cart_lines;
  v_count        integer := 0;
  v_total        integer;
  v_notification uuid;
  v_attempt      integer := 0;
begin
  v_branch_name := stock_request.require_branch(p_branch_id);

  if not exists (select 1 from stock_request.cart_lines where branch_id = p_branch_id) then
    perform stock_request.fail('SR_INVALID_INPUT', 'ตะกร้าว่างอยู่');
  end if;

  -- ตรวจรูปของรายการที่ถ่ายเองก่อนย้ายเข้าบิล
  for v_line in select * from stock_request.cart_lines where branch_id = p_branch_id loop
    if v_line.kind = 'photo' and not stock_request.valid_photo_path(p_branch_id, v_line.photo_path) then
      perform stock_request.fail('SR_INVALID_PHOTO', 'รูปภาพในตะกร้าไม่ถูกต้อง กรุณาถ่ายใหม่');
    end if;
  end loop;

  -- ล็อกบิลที่เปิดอยู่ ถ้าถูกตัดระหว่างรอ ให้ย้ายไปบิลใหม่
  loop
    v_attempt := v_attempt + 1;
    v_bill := stock_request.get_or_open_bill(p_branch_id);
    select * into v_bill from stock_request.bills where id = v_bill.id for update;
    exit when v_bill.status = 'pending';
    if v_attempt >= 3 then
      perform stock_request.fail('SR_BILL_BUSY', 'ระบบกำลังตัดบิล กรุณาลองใหม่อีกครั้ง');
    end if;
  end loop;

  for v_line in select * from stock_request.cart_lines where branch_id = p_branch_id order by created_at for update loop
    insert into stock_request.bill_items
      (bill_id, branch_id, product_name, product_code, stock_on_hand, staff_note, photo_path, catalog_item_id, reported_by_name, source)
    values
      (v_bill.id, p_branch_id, v_line.product_name, v_line.product_code, v_line.quantity, v_line.staff_note,
       v_line.photo_path, v_line.catalog_item_id, v_line.added_by_name, 'branch');
    v_count := v_count + 1;
  end loop;

  delete from stock_request.cart_lines where branch_id = p_branch_id;

  -- รายการใหม่ทำให้ HQ ต้องตรวจใหม่ก่อนตัดบิล
  update stock_request.bills set version = version + 1 where id = v_bill.id;

  select count(*) into v_total from stock_request.bill_items where bill_id = v_bill.id and not is_removed;

  insert into stock_request.notifications (audience, branch_id, bill_id, type, title, body)
  values ('hq', p_branch_id, v_bill.id, 'new_items', 'มีรายการเบิกใหม่',
          format('%s · บิล %s มี %s รายการรอตัดบิล', v_branch_name, v_bill.bill_no, v_total))
  on conflict (bill_id) where audience = 'hq' and type = 'new_items'
  do update set body = excluded.body, created_at = now()
  returning id into v_notification;

  delete from stock_request.notification_reads where notification_id = v_notification;

  return v_count;
end;
$$;

revoke execute on function stock_request.submit_branch_cart(bigint) from public, anon, authenticated;
grant execute on function stock_request.submit_branch_cart(bigint) to service_role;

notify pgrst, 'reload schema';
