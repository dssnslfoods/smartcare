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
    </div>
  );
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
