'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import CameraCapture from './CameraCapture';
import { Field, InlineError, Modal, Spinner, inputClass, primaryButton, secondaryButton } from './ui';
import { apiFetch, errorMessage, uploadPhoto } from '@/lib/stock-request/client';

// ถ่ายรูปสินค้าที่ไม่มีในรายการ → ใส่ตะกร้า (ชื่อพนักงานที่กดมาจากหน้าเลือกสินค้า)
export default function AddPhotoItemModal({
  open,
  staffName,
  onClose,
  onAdded,
}: {
  open: boolean;
  staffName: string;
  onClose: () => void;
  onAdded: (name: string) => void;
}) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [productName, setProductName] = useState('');
  const [productCode, setProductCode] = useState('');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entryKey, setEntryKey] = useState(0);
  const uploadedRef = useRef<{ blob: Blob; path: string } | null>(null);

  const reset = () => {
    uploadedRef.current = null;
    setPhoto(null);
    setProductName('');
    setProductCode('');
    setQuantity('');
    setNote('');
    setError(null);
    setEntryKey((key) => key + 1);
  };

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(reset, 0);
    return () => clearTimeout(timer);
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const qty = Number(quantity);
    if (!photo) return setError('กรุณาถ่ายรูปสินค้า');
    if (!productName.trim()) return setError('กรุณากรอกชื่อสินค้า');
    if (!productCode.trim()) return setError('กรุณากรอกรหัสสินค้า');
    if (quantity.trim() === '' || !Number.isInteger(qty) || qty < 1) return setError('กรอกจำนวนที่ต้องการ (อย่างน้อย 1)');
    if (!staffName.trim()) return setError('กรุณาเลือกชื่อผู้ลงรายการก่อน');

    setSaving(true);
    setError(null);
    try {
      let photoPath = uploadedRef.current?.blob === photo ? uploadedRef.current.path : null;
      if (!photoPath) {
        photoPath = await uploadPhoto('/api/stock-request/branch/upload-url', photo);
        uploadedRef.current = { blob: photo, path: photoPath };
      }
      // ถ่ายรูปเอง → เข้าบิลที่เปิดอยู่ทันที
      await apiFetch('/api/stock-request/branch/items', {
        method: 'POST',
        json: {
          itemId: crypto.randomUUID(),
          productName: productName.trim(),
          productCode: productCode.trim(),
          stockOnHand: qty,
          staffNote: note.trim() || null,
          photoPath,
          staffName: staffName.trim(),
        },
      });
      navigator.vibrate?.(60);
      onAdded(productName.trim());
      reset();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="ถ่ายรูปสินค้าที่ไม่มีในรายการ"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} disabled={saving} className={secondaryButton}>
            ปิด
          </button>
          <button type="submit" form="add-photo-form" disabled={saving} className={primaryButton}>
            {saving && <Spinner className="h-4 w-4" />}
            {saving ? 'กำลังบันทึก...' : 'เพิ่มเข้าบิล'}
          </button>
        </div>
      }
    >
      <form id="add-photo-form" onSubmit={submit} className="space-y-4" noValidate>
        <CameraCapture key={entryKey} value={photo} onChange={setPhoto} />
        <Field label="ชื่อสินค้า" required>
          <input value={productName} onChange={(event) => setProductName(event.target.value)} className={inputClass} maxLength={200} placeholder="เช่น ถุงหิ้วแอมโมริ (S)" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="รหัสสินค้า" required>
            <input value={productCode} onChange={(event) => setProductCode(event.target.value)} className={inputClass} maxLength={100} placeholder="เช่น SP-3396" autoCapitalize="characters" />
          </Field>
          <Field label="จำนวนที่ต้องการ" required>
            <input value={quantity} onChange={(event) => setQuantity(event.target.value.replace(/[^0-9]/g, ''))} className={inputClass} inputMode="numeric" placeholder="เช่น 5" />
          </Field>
        </div>
        <Field label="หมายเหตุ (ไม่บังคับ)">
          <textarea value={note} onChange={(event) => setNote(event.target.value)} className={`${inputClass} min-h-20`} maxLength={1000} />
        </Field>
        <p className="text-xs font-semibold text-slate-500">ลงโดย: {staffName || '— ยังไม่ได้เลือกชื่อ'}</p>
        <InlineError message={error} />
      </form>
    </Modal>
  );
}
