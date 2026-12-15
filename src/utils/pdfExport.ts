import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';

export async function exportInvoiceElementToPDF(
  element: HTMLElement,
  invoiceCode: string,
  paperMode: 'a5' | 'thermal80'
): Promise<{ ok: boolean; blob?: Blob; fileName: string; error?: string }> {
  try {
    const canvas = await html2canvas(element, {
      scale: 2.2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });

    const imgData = canvas.toDataURL('image/png');
    const fileName = `${invoiceCode || 'HoaDon_DienMay'}.pdf`;

    if (paperMode === 'thermal80') {
      const pdfWidthMm = 80;
      const pdfHeightMm = Math.max(120, (canvas.height * pdfWidthMm) / canvas.width);
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [pdfWidthMm, pdfHeightMm],
      });
      doc.addImage(imgData, 'PNG', 0, 0, pdfWidthMm, pdfHeightMm);
      const blob = doc.output('blob');
      doc.save(fileName);
      return { ok: true, blob, fileName };
    }

    // Standard A5/A4 portrait invoice
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 10;
    const renderWidth = pageWidth - margin * 2;
    const renderHeight = (canvas.height * renderWidth) / canvas.width;

    if (renderHeight <= pageHeight - margin * 2) {
      doc.addImage(imgData, 'PNG', margin, margin, renderWidth, renderHeight);
    } else {
      const ratio = (pageHeight - margin * 2) / renderHeight;
      const scaledW = renderWidth * ratio;
      const xOffset = (pageWidth - scaledW) / 2;
      doc.addImage(imgData, 'PNG', xOffset, margin, scaledW, pageHeight - margin * 2);
    }

    const blob = doc.output('blob');
    doc.save(fileName);
    return { ok: true, blob, fileName };
  } catch (err: unknown) {
    const e = err as { message?: string };
    return {
      ok: false,
      fileName: `${invoiceCode}.pdf`,
      error: e?.message || 'Không thể tạo file PDF.',
    };
  }
}

export async function sharePDFOnMobile(blob: Blob, fileName: string, title: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share) return false;
  try {
    const file = new File([blob], fileName, { type: 'application/pdf' });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return false;
    }
    await navigator.share({
      title,
      text: `Hóa đơn & Phiếu bảo hành ${fileName}`,
      files: [file],
    });
    return true;
  } catch {
    return false;
  }
}
