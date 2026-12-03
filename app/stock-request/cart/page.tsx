'use client';

import BranchShell from '@/components/stock-request/BranchShell';
import OpenBillItems from '@/components/stock-request/OpenBillItems';

// หน้านี้คือบิลปัจจุบันของสาขา (รายการเข้าบิลทันทีที่เลือก · แก้ไข/ลบได้จนกว่าสำนักงานใหญ่จะตัดบิล)
export default function CurrentBillPage() {
  return (
    <BranchShell>
      <OpenBillItems />
    </BranchShell>
  );
}
