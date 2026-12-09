import QRCode from "qrcode";

// สร้างรูปการ์ดรหัสติดตาม (PNG) ในเครื่องของผู้ร้องเรียนเท่านั้น — ไม่ส่งข้อมูลออกไปที่ใด
// ไม่ใส่ชื่อบริษัท/ช่องทาง/เนื้อหาเรื่อง เพื่อให้รูปบอกข้อมูลน้อยที่สุดหากมีคนอื่นเห็น

export interface CodeImageText {
  title: string;
  refLabel: string;
  codeLabel: string;
  trackAt: string;
  secret: string;
}

const W = 1080;
const H = 1350;
const PAD = 80;
const FONT = "'Sarabun', 'Inter', 'Noto Sans Thai', sans-serif";
const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  // ภาษาไทยไม่มีช่องว่างระหว่างคำ → ตัดตามตัวอักษรเมื่อคำยาวเกิน
  const lines: string[] = [];
  let line = "";
  for (const ch of Array.from(text)) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      const sp = line.lastIndexOf(" ");
      if (sp > 0) {
        lines.push(line.slice(0, sp));
        line = line.slice(sp + 1) + ch;
      } else {
        lines.push(line);
        line = ch;
      }
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildCodeImage(
  refNo: string,
  trackingCode: string,
  trackUrl: string,
  text: CodeImageText,
): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#111827";
  ctx.textBaseline = "top";
  ctx.textAlign = "center";

  let y = PAD;
  ctx.font = `700 52px ${FONT}`;
  for (const l of wrap(ctx, text.title, W - PAD * 2)) {
    ctx.fillText(l, W / 2, y);
    y += 68;
  }
  y += 30;

  const box = (label: string, value: string, valueSize: number) => {
    const h = valueSize + 110;
    ctx.fillStyle = "#f3f4f6";
    ctx.beginPath();
    ctx.roundRect(PAD, y, W - PAD * 2, h, 24);
    ctx.fill();
    ctx.fillStyle = "#4b5563";
    ctx.font = `600 34px ${FONT}`;
    ctx.fillText(label, W / 2, y + 24);
    ctx.fillStyle = "#111827";
    ctx.font = `700 ${valueSize}px ${MONO}`;
    ctx.fillText(value, W / 2, y + 76);
    y += h + 28;
  };
  box(text.refLabel, refNo, 60);
  box(text.codeLabel, trackingCode, 84);

  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, trackUrl, { width: 300, margin: 2, errorCorrectionLevel: "M" });
  ctx.drawImage(qr, (W - 300) / 2, y + 6);
  y += 320;

  ctx.fillStyle = "#374151";
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(text.trackAt, W / 2, y);
  y += 48;
  ctx.font = `400 28px ${MONO}`;
  ctx.fillText(trackUrl, W / 2, y);
  y += 64;

  ctx.fillStyle = "#b45309";
  ctx.font = `600 32px ${FONT}`;
  for (const l of wrap(ctx, text.secret, W - PAD * 2)) {
    ctx.fillText(l, W / 2, y);
    y += 44;
  }

  // ตัดพื้นที่ว่างด้านล่าง
  const out = document.createElement("canvas");
  out.width = W;
  out.height = Math.min(H, Math.ceil(y + PAD - 12));
  out.getContext("2d")!.drawImage(canvas, 0, 0);

  return await new Promise<Blob>((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"),
  );
}

/** มือถือ: เปิด share sheet (iOS มี "บันทึกรูปภาพ") / คอมพิวเตอร์: ดาวน์โหลดไฟล์ */
export async function saveImage(blob: Blob, filename: string): Promise<"saved" | "cancelled"> {
  const file = new File([blob], filename, { type: "image/png" });
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "saved";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return "cancelled";
      // แชร์ไม่ได้ → ตกไปดาวน์โหลด
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}

/** เบราว์เซอร์ในแอป (LINE, Facebook, Messenger, Instagram, WeChat, Android WebView) มักดาวน์โหลด/แชร์ไฟล์ไม่ได้ */
export function isInAppBrowser(ua: string = navigator.userAgent): boolean {
  return /\bLine\/|FBAN|FBAV|FB_IAB|Instagram|MicroMessenger|KAKAOTALK|; wv\)/i.test(ua);
}
