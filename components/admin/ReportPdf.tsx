// รายงาน PDF ของหน้ารายงานหลังบ้าน — แยกไฟล์เพื่อให้โหลดเฉพาะตอนกดพิมพ์ (ไม่ถ่วงการเปิดหน้ารายงาน)
import { Document, Font, Page, Text, View, StyleSheet, Image as PDFImage, pdf } from '@react-pdf/renderer';
import type { ComponentProps } from 'react';

export interface ReportItemSummary {
  name: string;
  unit: string;
  totalQuantity: number;
  totalCost: number;
  branch_name: string;
}

export interface BranchSummary {
  branchName: string;
  totalOrders: number;
  totalBudget: number;
  itemDetails: ReportItemSummary[];
}

Font.register({
  family: 'THSarabunNew',
  fonts: [
    { src: '/fonts/THSarabunNew.ttf' },
    { src: '/fonts/THSarabunNew-Bold.ttf', fontWeight: 'bold' },
  ],
});

const styles = StyleSheet.create({
  page: { padding: 40, fontFamily: 'THSarabunNew' },
  logo: { width: 80, height: 80, alignSelf: 'center', marginBottom: 10 },
  companyName: { fontSize: 20, textAlign: 'center', marginBottom: 5, fontWeight: 'bold' },
  address: { fontSize: 14, textAlign: 'center', marginBottom: 20 },
  subHeader: { fontSize: 18, textAlign: 'center', marginBottom: 5, fontWeight: 'bold' },
  subHeader2: { fontSize: 14, textAlign: 'center', marginBottom: 20 },
  dateTextLeft: { fontSize: 16, textAlign: 'left', marginBottom: 15, paddingLeft: 5 },
  table: { display: 'flex', flexDirection: 'column', width: '100%', borderTop: '1px solid #000', borderLeft: '1px solid #000', marginBottom: 20 },
  tableHeader: { flexDirection: 'row', backgroundColor: '#F8BBD0', fontWeight: 'bold' },
  row: { flexDirection: 'row' },
  cell: { padding: 5, fontSize: 14, borderRight: '1px solid #000', borderBottom: '1px solid #000' },
  footerRow: { flexDirection: 'row', backgroundColor: '#F48FB1' },
  signatureContainer: { marginTop: 30 },
  sigRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 20 },
  sigBox: { width: '45%', textAlign: 'center', fontSize: 12 },
});

export const ReportPDF = ({
  data,
  title,
  type,
  dateFrom,
  dateTo,
}: {
  data: any;
  title: string;
  type: string;
  dateFrom: string;
  dateTo: string;
}) => {
  const formatDateTH = (dateStr: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
  };
  const dateLabel =
    dateFrom && dateTo
      ? `ช่วงวันที่: ${formatDateTH(dateFrom)} ถึง ${formatDateTH(dateTo)}`
      : dateFrom
      ? `ตั้งแต่วันที่: ${formatDateTH(dateFrom)}`
      : dateTo
      ? `ถึงวันที่: ${formatDateTH(dateTo)}`
      : `วันที่รายงาน: ${new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })} (ข้อมูลสะสมทั้งหมด)`;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <PDFImage style={styles.logo} src="/logo.png" />
        <Text style={styles.subHeader}>ใบเบิกวัสดุอุปกรณ์และสินค้า (Supply Use) ประจำวัน</Text>
        <Text style={styles.subHeader2}>สรุปรายละเอียดการใช้วัสดุสิ้นเปลืองและการเบิกจ่ายสินค้า (Aemori) รวมทั้งหมด</Text>
        <Text style={styles.dateTextLeft}>{dateLabel}</Text>

        <View style={styles.table}>
          <View style={styles.tableHeader}>
            {type === 'items' ? (
              <>
                <Text style={[styles.cell, { width: '10%', textAlign: 'center' }]}>ลำดับ</Text>
                <Text style={[styles.cell, { width: '15%', textAlign: 'center' }]}>ชื่อสาขา</Text>
                <Text style={[styles.cell, { width: '35%', textAlign: 'center' }]}>รายการ</Text>
                <Text style={[styles.cell, { width: '10%', textAlign: 'center' }]}>จำนวน</Text>
                <Text style={[styles.cell, { width: '15%', textAlign: 'center' }]}>หน่วย</Text>
                <Text style={[styles.cell, { width: '15%', textAlign: 'center' }]}>ราคา(บาท)</Text>
              </>
            ) : (
              <>
                <Text style={[styles.cell, { width: '10%', textAlign: 'center' }]}>ลำดับ</Text>
                <Text style={[styles.cell, { width: '50%', textAlign: 'center' }]}>ชื่อสาขา</Text>
                <Text style={[styles.cell, { width: '20%', textAlign: 'center' }]}>จำนวนใบเบิก</Text>
                <Text style={[styles.cell, { width: '20%', textAlign: 'center' }]}>งบประมาณรวม (บาท)</Text>
              </>
            )}
          </View>

          {/* PDF always uses full data — not sliced */}
          {type === 'items'
            ? data.itemsList.map((item: any, index: number) => (
                <View key={index} style={styles.row} wrap={false}>
                  <Text style={[styles.cell, { width: '10%', textAlign: 'center' }]}>{index + 1}</Text>
                  <Text style={[styles.cell, { width: '15%' }]}>{item.branch_name}</Text>
                  <Text style={[styles.cell, { width: '35%' }]}>{item.name}</Text>
                  <Text style={[styles.cell, { width: '10%', textAlign: 'center' }]}>{item.totalQuantity}</Text>
                  <Text style={[styles.cell, { width: '15%', textAlign: 'center' }]}>{item.unit}</Text>
                  <Text style={[styles.cell, { width: '15%', textAlign: 'right' }]}>
                    {item.totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                  </Text>
                </View>
              ))
            : data.branchSummaries.map((b: any, index: number) => (
                <View key={index} style={styles.row} wrap={false}>
                  <Text style={[styles.cell, { width: '10%', textAlign: 'center' }]}>{index + 1}</Text>
                  <Text style={[styles.cell, { width: '50%' }]}>{b.branchName}</Text>
                  <Text style={[styles.cell, { width: '20%', textAlign: 'center' }]}>{b.totalOrders}</Text>
                  <Text style={[styles.cell, { width: '20%', textAlign: 'right' }]}>
                    {b.totalBudget.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                  </Text>
                </View>
              ))}

          {/* รายการที่ถูกปฏิเสธ (items mode) */}
          {type === 'items' && data.rejectedItems && data.rejectedItems.length > 0 &&
            data.rejectedItems.map((item: any, index: number) => (
              <View key={`rej-${index}`} style={[styles.row, { backgroundColor: '#FFF5F5' }]} wrap={false}>
                <Text style={[styles.cell, { width: '10%', textAlign: 'center', color: '#CC0000' }]}>—</Text>
                <Text style={[styles.cell, { width: '15%', color: '#CC0000' }]}>{item.branch_name}</Text>
                <Text style={[styles.cell, { width: '35%', color: '#CC0000' }]}>
                  {item.name}{'\n'}
                  <Text style={{ fontSize: 11, color: '#999' }}>⛔ ยกเลิก: {item.rejection_reason}</Text>
                </Text>
                <Text style={[styles.cell, { width: '10%', textAlign: 'center', color: '#CC0000' }]}>ยกเลิก</Text>
                <Text style={[styles.cell, { width: '15%', textAlign: 'center', color: '#CC0000' }]}>{item.unit}</Text>
                <Text style={[styles.cell, { width: '15%', textAlign: 'right', color: '#CC0000' }]}>—</Text>
              </View>
            ))
          }

          <View style={styles.footerRow} wrap={false}>
            <Text style={[styles.cell, { width: type === 'items' ? '85%' : '80%', textAlign: 'right', paddingRight: 10, fontWeight: 'bold' }]}>
              รวมยอดสุทธิทั้งสิ้น
            </Text>
            <Text style={[styles.cell, { width: type === 'items' ? '15%' : '20%', fontWeight: 'bold', textAlign: 'right' }]}>
              {data.totalBudget.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
            </Text>
          </View>
        </View>

        <View style={styles.signatureContainer}>
          <View style={styles.sigRow}>
            <View style={styles.sigBox}>
              <Text>ผู้ขอเบิก...................................</Text>
              <Text style={{ marginTop: 5 }}>(...........................................)</Text>
              <Text style={{ marginTop: 5 }}>วันที่........./........./..........</Text>
            </View>
            <View style={styles.sigBox}>
              <Text>ผู้จัดทำ....................................</Text>
              <Text style={{ marginTop: 5 }}>(...........................................)</Text>
              <Text style={{ marginTop: 5 }}>วันที่........./........./..........</Text>
            </View>
          </View>
          <View style={styles.sigRow}>
            <View style={styles.sigBox}>
              <Text>ผู้ตรวจสอบ................................</Text>
              <Text style={{ marginTop: 5 }}>(...........................................)</Text>
              <Text style={{ marginTop: 5 }}>วันที่........./........./..........</Text>
            </View>
            <View style={styles.sigBox}>
              <Text>ผู้อนุมัติ....................................</Text>
              <Text style={{ marginTop: 5 }}>(...........................................)</Text>
              <Text style={{ marginTop: 5 }}>วันที่........./........./..........</Text>
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
};

export function buildReportPdfBlob(props: ComponentProps<typeof ReportPDF>) {
  return pdf(<ReportPDF {...props} />).toBlob();
}
