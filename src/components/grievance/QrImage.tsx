import { QrCode } from "lucide-react";
import { cn } from "@/lib/utils";

interface QrImageProps {
  /** The URL/text to encode. */
  value: string;
  /** Rendered size in px (square). */
  size?: number;
  className?: string;
  /** Use print-friendly colors (black on white) — for the poster view. */
  printMode?: boolean;
}

/**
 * Single place that renders the QR image for a grievance intake link.
 *
 * PLACEHOLDER: no QR library is installed yet. Once `qrcode` (or similar) is
 * added, replace the body of this component with the real rendering, e.g. an
 * <img src={await QRCode.toDataURL(value)} /> or an inline SVG. Callers only
 * pass `value` / `size`, so nothing else needs to change.
 */
export default function QrImage({ value, size = 180, className, printMode }: QrImageProps) {
  return (
    <div
      role="img"
      aria-label="QR code (placeholder)"
      data-qr-value={value}
      style={{ width: size, height: size }}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-center",
        printMode ? "border-black/40 text-black/70 bg-white" : "border-muted-foreground/40 text-muted-foreground bg-secondary/30",
        className,
      )}
    >
      <QrCode className="h-10 w-10 opacity-60" />
      <span className="text-[11px] leading-snug">QR image จะแสดงเมื่อติดตั้งไลบรารี qrcode</span>
    </div>
  );
}
