import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import QrImage from "@/components/grievance/QrImage";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyName: string;
  url: string;
}

function Poster({ companyName, url }: { companyName: string; url: string }) {
  const trackUrl = trackUrlFor(url);
  return (
    <div className="mx-auto flex max-w-[560px] flex-col items-center gap-5 bg-white p-8 text-center text-black">
      <div className="text-base font-semibold text-black/70">{companyName}</div>
      <div>
        <div className="text-3xl font-bold leading-tight">ช่องทางร้องเรียนถึงผู้บริหาร</div>
        <div className="mt-1 text-xl font-semibold text-black/70">Direct channel to management</div>
      </div>
      <QrImage value={url} size={260} printMode />
      <div className="break-all rounded-lg border border-black/20 px-3 py-2 font-mono text-sm">{url}</div>
      <ul className="space-y-1 text-sm text-black/80">
        <li>ใช้อินเทอร์เน็ตมือถือส่วนตัวเพื่อความเป็นส่วนตัว</li>
        <li className="text-black/60">Use your personal mobile data for privacy</li>
      </ul>
      <div className="flex w-full items-center gap-4 border-t border-dashed border-black/30 pt-5 text-left">
        <QrImage value={trackUrl} size={110} printMode />
        <div className="min-w-0 space-y-1">
          <div className="text-base font-bold">ติดตามเรื่องที่ส่งแล้ว</div>
          <div className="text-sm text-black/70">Track a submitted report</div>
          <div className="text-xs text-black/70">ใช้รหัสติดตาม 12 ตัวที่ได้รับหลังส่งเรื่อง · Use your 12-character tracking code</div>
          <div className="break-all font-mono text-xs">{trackUrl}</div>
        </div>
      </div>
    </div>
  );
}

function trackUrlFor(url: string): string {
  try {
    return new URL("/g/track", url).toString();
  } catch {
    return `${window.location.origin}/g/track`;
  }
}

// While the poster dialog is open, a print-only copy is portaled to <body> and
// everything else is removed from the printed page.
const PRINT_CSS = `
#grv-poster-print { display: none; }
@media print {
  body > *:not(#grv-poster-print) { display: none !important; }
  #grv-poster-print { display: block !important; position: absolute; inset: 0; background: white; }
  #grv-poster-print, #grv-poster-print * { visibility: visible !important; }
}`;

export default function PosterPrint({ open, onOpenChange, companyName, url }: Props) {
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[640px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>ตัวอย่างโปสเตอร์</DialogTitle>
          </DialogHeader>
          <div className="rounded-xl overflow-hidden border border-white/10">
            <Poster companyName={companyName} url={url} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>ปิด</Button>
            <Button className="gap-1.5" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />พิมพ์
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {open && createPortal(
        <div id="grv-poster-print">
          <style>{PRINT_CSS}</style>
          <Poster companyName={companyName} url={url} />
        </div>,
        document.body,
      )}
    </>
  );
}
