import "server-only";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

/**
 * Membakar watermark ke setiap halaman PDF (bukan overlay UI).
 * Dipakai saat mengunduh dokumen RAHASIA agar identitas pembuka ikut
 * tercetak di file yang keluar dari sistem.
 */
export async function stampPdfWatermark(data: Buffer, label: string): Promise<Buffer> {
  const pdf = await PDFDocument.load(data, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const color = rgb(0.75, 0.11, 0.11);

  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    const size = Math.min(26, Math.max(11, width / 26));
    const textWidth = font.widthOfTextAtSize(label, size);
    const stepX = textWidth + 70;
    const stepY = Math.max(90, size * 5);

    for (let y = -height; y < height * 2; y += stepY) {
      for (let x = -width; x < width * 2; x += stepX) {
        page.drawText(label, {
          x,
          y,
          size,
          font,
          color,
          opacity: 0.13,
          rotate: degrees(35),
        });
      }
    }

    // Footer kecil: siapa yang mengunduh dan kapan.
    const footer = label;
    const footerSize = 6.5;
    page.drawText(footer, {
      x: 14,
      y: 10,
      size: footerSize,
      font,
      color,
      opacity: 0.55,
    });
  }

  return Buffer.from(await pdf.save());
}
