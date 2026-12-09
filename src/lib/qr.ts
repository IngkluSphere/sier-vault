import "server-only";
import QRCode from "qrcode";

/**
 * Membuat QR Code PNG (data URL) untuk label arsip.
 * Isi QR adalah URL halaman scan, sehingga dapat dibuka kamera ponsel biasa.
 */
export async function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 360,
    color: { dark: "#0a1f44", light: "#ffffff" },
  });
}
