-- =====================================================================
-- Stock Request: สาขาเลือกสินค้าจากรายการแล้วเข้าบิลทันที (ไม่ต้องมีขั้นตอนส่งจากตะกร้า)
-- ถ้าพนักงานคนเดิมเลือกสินค้าเดิมซ้ำในบิลเดิม จะรวมเป็นบรรทัดเดียวและเพิ่มจำนวน
-- รันใน SQL Editor ได้ (idempotent) · ไม่แตะตารางของระบบเบิกสินค้า (public)
-- =====================================================================

create or replace function stock_request.add_branch_catalog_item(
  p_branch_id        bigint,
  p_catalog_item_id  uuid,
  p_product_name     text,
  p_product_code     text,
  p_quantity         integer,
  p_staff_name       text
)
returns stock_request.bill_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_name  text;
  v_bill         stock_request.bills;
  v_item         stock_request.bill_items;
  v_name         text := stock_request.clean_text(p_product_name, 200);
  v_code         text := stock_request.clean_text(p_product_code, 100);
  v_staff        text := stock_request.clean_text(p_staff_name, 100);
  v_count        integer;
  v_notification uuid;
  v_attempt      integer := 0;
begin
  v_branch_name := stock_request.require_branch(p_branch_id);

  if p_catalog_item_id is null then
    perform stock_request.fail('SR_INVALID_INPUT', 'ไม่พบรหัสสินค้า');
  end if;
  if v_name is null or v_code is null then
    perform stock_request.fail('SR_INVALID_INPUT', 'ข้อมูลสินค้าไม่ครบ');
  end if;
  if p_quantity is null or p_quantity < 1 then
    perform stock_request.fail('SR_INVALID_INPUT', 'จำนวนต้องอย่างน้อย 1');
  end if;
  if v_staff is null then
    perform stock_request.fail('SR_INVALID_INPUT', 'กรุณาระบุชื่อพนักงาน');
  end if;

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

  -- รายการเดิมของคนนี้ที่สินค้าเดียวกัน → เพิ่มจำนวน
  select * into v_item
  from stock_request.bill_items
  where bill_id = v_bill.id and catalog_item_id = p_catalog_item_id and reported_by_name = v_staff and not is_removed
  order by created_at
  limit 1
  for update;

  if found then
    update stock_request.bill_items
       set stock_on_hand = least(100000, coalesce(stock_on_hand, 0) + p_quantity), updated_at = now()
     where id = v_item.id
    returning * into v_item;
  else
    insert into stock_request.bill_items
      (bill_id, branch_id, product_name, product_code, stock_on_hand, photo_path, catalog_item_id, reported_by_name, source)
    values
      (v_bill.id, p_branch_id, v_name, v_code, p_quantity, null, p_catalog_item_id, v_staff, 'branch')
    returning * into v_item;
  end if;

  update stock_request.bills set version = version + 1 where id = v_bill.id;

  select count(*) into v_count from stock_request.bill_items where bill_id = v_bill.id and not is_removed;

  insert into stock_request.notifications (audience, branch_id, bill_id, type, title, body)
  values ('hq', p_branch_id, v_bill.id, 'new_items', 'มีรายการเบิกใหม่',
          format('%s · บิล %s มี %s รายการรอตัดบิล', v_branch_name, v_bill.bill_no, v_count))
  on conflict (bill_id) where audience = 'hq' and type = 'new_items'
  do update set body = excluded.body, created_at = now()
  returning id into v_notification;

  delete from stock_request.notification_reads where notification_id = v_notification;

  return v_item;
end;
$$;

revoke execute on function stock_request.add_branch_catalog_item(bigint, uuid, text, text, integer, text) from public, anon, authenticated;
grant execute on function stock_request.add_branch_catalog_item(bigint, uuid, text, text, integer, text) to service_role;

notify pgrst, 'reload schema';
