import type { BillItemDetail } from './types';

const UNCATEGORIZED = 'ยังไม่จัดหมวด';

/**
 * เรียงรายการในบิลให้สินค้าหมวดเดียวกันอยู่ติดกัน (ตามชื่อหมวด) แล้วเรียงตามชื่อสินค้าในหมวด
 * ไม่ใช้ลำดับที่สาขาส่งหรือบันทึกมา · รายการที่ไม่มีหมวดไปไว้ท้ายสุด
 */
export function sortBillItems<T extends BillItemDetail>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const catA = a.category || UNCATEGORIZED;
    const catB = b.category || UNCATEGORIZED;
    if (catA !== catB) {
      if (catA === UNCATEGORIZED) return 1;
      if (catB === UNCATEGORIZED) return -1;
      return catA.localeCompare(catB, 'th');
    }
    return a.product_name.localeCompare(b.product_name, 'th');
  });
}
