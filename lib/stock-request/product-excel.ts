import * as XLSX from 'xlsx';

// คอลัมน์ของฟอร์มนำเข้า/ส่งออกสินค้า (ชื่อหัวคอลัมน์ตรงกับฟอร์มที่ดาวน์โหลดได้)
export const PRODUCT_HEADERS = ['รหัสสินค้า', 'ชื่อสินค้า', 'หมวดหมู่', 'หน่วย', 'จำนวน', 'ราคาขาย'] as const;

export interface ImportRow {
  rowNumber: number; // แถวในไฟล์ (เพื่อให้ผู้ใช้หาเจอ)
  code: string;
  name: string;
  category: string;
  unit: string;
  qty: number | null;
  price: number | null;
  warnings: string[];
}

/** หน่วยเริ่มต้นของสินค้า (ไฟล์ที่ไม่มีคอลัมน์หน่วย ใช้ค่านี้) */
export const DEFAULT_UNIT = 'ชิ้น';

export interface ExportProduct {
  product_code: string;
  name: string;
  category: string | null;
  unit?: string | null;
  stock_quantity: number | null;
  price: number | null;
}

const normalize = (value: unknown) => String(value ?? '').replace(/\s+/g, '').toLowerCase();

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  // รองรับรูปแบบ "19-" หรือ "฿19.00"
  const cleaned = String(value).replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/** อ่านไฟล์ Excel: หาแถวหัวคอลัมน์เอง (รองรับทั้งฟอร์มของเราและไฟล์จากจีน) */
/** ชื่อชีตทั้งหมดในไฟล์ (ใช้ให้ผู้ใช้เลือก) */
export function readSheetNames(buffer: ArrayBuffer): string[] {
  return XLSX.read(buffer, { type: 'array' }).SheetNames;
}

/** อ่านสินค้าจากชีตที่เลือก (ถ้าไม่ระบุ ใช้ชีตแรก) */
export function parseImportWorkbook(buffer: ArrayBuffer, sheetName?: string): { rows: ImportRow[]; error?: string } {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const name = sheetName && workbook.SheetNames.includes(sheetName) ? sheetName : workbook.SheetNames[0];
  const sheet = workbook.Sheets[name];
  if (!sheet) return { rows: [], error: 'ไม่พบชีตในไฟล์' };
  const table = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true });

  const headerIndex = table.findIndex((row) => row.some((cell) => normalize(cell) === 'รหัสสินค้า'));
  if (headerIndex < 0) return { rows: [], error: 'ไม่พบคอลัมน์ “รหัสสินค้า” ในไฟล์' };

  const header = table[headerIndex].map(normalize);
  const find = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const col = {
    code: find('รหัสสินค้า'),
    name: find('ชื่อสินค้า', 'รายการ'),
    category: find('หมวดหมู่'),
    unit: find('หน่วย'),
    qty: find('จำนวน', 'am'),
    price: find('ราคาขาย', 'ราคาขายam'),
  };
  if (col.name < 0) return { rows: [], error: 'ไม่พบคอลัมน์ “ชื่อสินค้า” หรือ “รายการ”' };

  const rows: ImportRow[] = [];
  for (let i = headerIndex + 1; i < table.length; i++) {
    const row = table[i];
    const code = String(row[col.code] ?? '').trim();
    const name = String(row[col.name] ?? '').trim();
    if (!code && !name) continue; // แถวว่าง

    const warnings: string[] = [];
    if (!code) warnings.push('ไม่มีรหัสสินค้า');
    if (!name) warnings.push('ไม่มีชื่อสินค้า');
    const price = col.price >= 0 ? toNumberOrNull(row[col.price]) : null;
    const qty = col.qty >= 0 ? toNumberOrNull(row[col.qty]) : null;
    if (col.price >= 0 && String(row[col.price] ?? '').trim() !== '' && price === null) warnings.push('ราคาไม่ถูกต้อง');

    rows.push({
      rowNumber: i + 1,
      code,
      name,
      category: col.category >= 0 ? String(row[col.category] ?? '').trim() : '',
      unit: col.unit >= 0 && String(row[col.unit] ?? '').trim() ? String(row[col.unit]).trim() : DEFAULT_UNIT,
      qty: qty === null ? null : Math.max(0, Math.floor(qty)),
      price,
      warnings,
    });
  }
  if (rows.length === 0) return { rows, error: 'ไม่พบข้อมูลสินค้าใต้หัวคอลัมน์' };
  return { rows };
}

function sheetFile(rows: (string | number | null)[][], fileName: string, sheetName: string) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [{ wch: 16 }, { wch: 40 }, { wch: 20 }, { wch: 12 }, { wch: 12 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName);
  XLSX.writeFile(book, fileName);
}

/**
 * ฟอร์มเปล่า: ชีต "สินค้า" มีแค่หัวคอลัมน์ (ไม่มีแถวตัวอย่าง เพื่อไม่ให้นำเข้าข้อมูลปลอมโดยไม่ตั้งใจ)
 * ชีต "วิธีกรอก" อธิบายกติกาการกรอก
 */
export function downloadTemplate() {
  const products = XLSX.utils.aoa_to_sheet([[...PRODUCT_HEADERS]]);
  products['!cols'] = [{ wch: 16 }, { wch: 40 }, { wch: 20 }, { wch: 10 }, { wch: 12 }, { wch: 12 }];
  const guide = XLSX.utils.aoa_to_sheet([
    ['วิธีกรอกฟอร์มนำเข้าสินค้า'],
    [''],
    ['1. กรอกข้อมูลที่ชีต "สินค้า" เริ่มจากแถวที่ 2 (แถวแรกเป็นหัวคอลัมน์ ห้ามเปลี่ยนชื่อหัว)'],
    ['2. รหัสสินค้า: ต้องไม่ซ้ำกัน และใช้ตั้งชื่อไฟล์รูปได้ เช่น SP-0001.jpg'],
    ['3. ชื่อสินค้า: กรอกให้ครบ'],
    ['4. หมวดหมู่: ไม่บังคับ ถ้าเว้นว่างจะอยู่ในหมวด "ไม่ระบุหมวด"'],
    ['   หน่วย: ไม่บังคับ เช่น ชิ้น กล่อง แพ็ค ถ้าเว้นว่างจะเป็น "ชิ้น"'],
    ['5. จำนวน: จำนวนคงเหลือ เป็นจำนวนเต็ม (ไม่ติดลบ)'],
    ['6. ราคาขาย: เป็นตัวเลข หน่วยเป็นบาท'],
    ['7. ถ้าต้องการทดลอง ให้วางข้อมูลตัวอย่างในชีต "สินค้า" แล้วลบออกก่อนนำเข้าจริง'],
  ]);
  guide['!cols'] = [{ wch: 90 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, products, 'สินค้า');
  XLSX.utils.book_append_sheet(book, guide, 'วิธีกรอก');
  XLSX.writeFile(book, 'ฟอร์มนำเข้าสินค้า.xlsx');
}

/** ส่งออกสินค้าปัจจุบันในรูปแบบเดียวกับฟอร์ม */
/** ส่งออกเป็นหลายชีต: แต่ละกลุ่มเป็นหนึ่งชีต (กลุ่มเดียว = ชีตเดียว) */
export function downloadProductSheets(groups: { name: string; products: ExportProduct[] }[], fileLabel = 'สินค้า') {
  const book = XLSX.utils.book_new();
  const used = new Set<string>();
  groups.forEach((group, index) => {
    const rows: (string | number | null)[][] = [
      [...PRODUCT_HEADERS],
      ...group.products.map((p) => [p.product_code, p.name, p.category ?? '', p.unit || DEFAULT_UNIT, p.stock_quantity ?? '', p.price ?? '']),
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [{ wch: 16 }, { wch: 40 }, { wch: 20 }, { wch: 12 }, { wch: 12 }];
    // ชื่อชีต: ห้ามมี []:*?/\ และยาวไม่เกิน 31 ตัว · ซ้ำให้ต่อเลข
    const base = group.name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 28) || `ชีต${index + 1}`;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base.slice(0, 28)} ${n}`;
    used.add(name);
    XLSX.utils.book_append_sheet(book, sheet, name);
  });
  XLSX.writeFile(book, `${fileLabel} ${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** ส่งออกทั้งหมดเป็นชีตเดียว */
export function downloadProducts(products: ExportProduct[]) {
  downloadProductSheets([{ name: 'สินค้า', products }], 'สินค้าแจ้งใกล้หมด');
}

/** ชื่อไฟล์รูป: CODE.jpg = รูปหลัก · CODE_2.jpg = รูปที่ 2 ... */
export function parseImageName(fileName: string): { code: string; index: number } | null {
  const base = fileName.replace(/\.(jpe?g|png|webp)$/i, '').trim();
  if (!base || base === fileName.trim()) return null;
  const match = base.match(/^(.*?)(?:_(\d+))?$/);
  const code = (match?.[1] ?? base).trim();
  if (!code) return null;
  const index = match?.[2] ? Number(match[2]) : 1;
  return { code, index: index >= 1 ? index : 1 };
}
