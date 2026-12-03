'use client';

import { Field, inputClass } from './ui';

// ชื่อพนักงานกรอกเองทุกครั้งที่ลงรายการ/แก้ไข/ลบ/ยืนยันรับ — ระบบไม่จำชื่อเดิมไว้
export default function StaffNameField({
  value,
  onChange,
  label = 'ชื่อผู้ลงรายการ',
  placeholder = 'ชื่อ - นามสกุล',
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
}) {
  return (
    <Field label={label} required>
      <input value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} maxLength={100} placeholder={placeholder} autoComplete="name" />
    </Field>
  );
}
