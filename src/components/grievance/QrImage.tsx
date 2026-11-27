import { useEffect, useState } from "react";
import QRCode from "qrcode";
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
 * Renders an SVG (as an <img> data URL) so it stays sharp when printed on a poster.
 * The QR is always dark-on-white with a quiet zone, regardless of theme, so phones can scan it.
 */
export default function QrImage({ value, size = 180, className, printMode }: QrImageProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    QRCode.toString(value, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then((svg) => {
        if (!cancelled) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label="QR code"
        style={{ width: size, height: size }}
        className={cn(
          "flex items-center justify-center rounded-xl border-2 border-dashed",
          printMode ? "border-black/40 text-black/60 bg-white" : "border-muted-foreground/40 text-muted-foreground bg-secondary/30",
          className,
        )}
      >
        <QrCode className={cn("h-10 w-10 opacity-60", !failed && "animate-pulse")} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="QR code"
      width={size}
      height={size}
      style={{ width: size, height: size, imageRendering: "pixelated" }}
      className={cn("rounded-lg bg-white", !printMode && "p-1", className)}
    />
  );
}
