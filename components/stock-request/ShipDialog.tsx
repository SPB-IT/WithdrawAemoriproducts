'use client';

import { useEffect, useState } from 'react';
import { errorMessage } from '@/lib/stock-request/client';
import { ConfirmDialog, InlineError, inputClass } from './ui';

// ยืนยันจัดส่ง — หลังแพ็คของเสร็จ ต้องระบุชื่อผู้ส่งทุกครั้ง (บัญชีผู้ดูแลเป็นบัญชีรวม) ระบบไม่จำชื่อไว้
// ใช้ร่วมกันในหน้าบิล หน้าเช็คของ และรายการบิลรอเช็คของ · onShip เรียก API เอง
export default function ShipDialog({
  open,
  billNo,
  summary,
  onClose,
  onShip,
}: {
  open: boolean;
  billNo: string;
  summary: string;
  onClose: () => void;
  onShip: (shipperName: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setError(null);
      setName('');
    }, 0);
    return () => clearTimeout(timer);
  }, [open]);

  const confirm = async () => {
    const shipper = name.trim();
    if (!shipper) return setError('กรุณาระบุชื่อผู้ส่ง');
    setBusy(true);
    setError(null);
    try {
      await onShip(shipper);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      title="ยืนยันจัดส่ง"
      confirmLabel="🚚 ยืนยันจัดส่ง"
      busy={busy}
      onCancel={onClose}
      onConfirm={confirm}
      message={`บิล ${billNo} · ${summary} — สาขาจะได้รับแจ้งเตือนให้เช็คของเมื่อได้รับ`}
    >
      <div className="space-y-2">
        <input value={name} onChange={(event) => setName(event.target.value)} className={inputClass} maxLength={100} placeholder="ชื่อผู้ส่ง (บังคับ)" />
        <InlineError message={error} />
      </div>
    </ConfirmDialog>
  );
}
