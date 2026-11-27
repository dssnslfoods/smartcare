import { useState } from "react";
import { Check, ChevronsUpDown, X, AlertTriangle, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";

export interface PickerUser {
  user_id: string;
  full_name: string | null;
  department?: string | null;
  company_name?: string | null;
}

export interface PickerSelected {
  user_id: string;
  full_name: string | null;
  /** false = known inactive (cannot be saved) */
  is_active: boolean;
  /** undefined = unknown (not yet a recipient) */
  line_linked?: boolean;
}

interface Props {
  users: PickerUser[];
  selected: PickerSelected[];
  /** user_ids that can't be picked here (e.g. already in the other list) */
  disabledIds?: Set<string>;
  disabledHint?: string;
  placeholder: string;
  onToggle: (user: PickerUser) => void;
  onRemove: (userId: string) => void;
}

export function LineIcon({ linked }: { linked: boolean | undefined }) {
  if (linked === undefined) return null;
  return (
    <MessageCircle
      className={cn("h-3.5 w-3.5 shrink-0", linked ? "text-emerald-500" : "text-muted-foreground/50")}
      aria-label={linked ? "เชื่อมต่อ LINE แล้ว" : "ยังไม่เชื่อมต่อ LINE"}
    >
      <title>{linked ? "เชื่อมต่อ LINE แล้ว" : "ยังไม่เชื่อมต่อ LINE"}</title>
    </MessageCircle>
  );
}

export default function RecipientPicker({ users, selected, disabledIds, disabledHint, placeholder, onToggle, onRemove }: Props) {
  const [open, setOpen] = useState(false);
  const selectedIds = new Set(selected.map(s => s.user_id));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5 min-h-[28px]">
        {selected.length === 0 && <span className="text-xs text-muted-foreground">ยังไม่ได้เลือก</span>}
        {selected.map(s => (
          <span
            key={s.user_id}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
              s.is_active ? "border-white/10 bg-secondary/60" : "border-destructive/30 bg-destructive/10 text-destructive",
            )}
          >
            {!s.is_active && <AlertTriangle className="h-3 w-3" />}
            {s.full_name || "(ไม่มีชื่อ)"}
            {!s.is_active && <span className="text-[10px]">(ไม่ใช้งาน)</span>}
            <LineIcon linked={s.line_linked} />
            <button type="button" onClick={() => onRemove(s.user_id)} className="ml-0.5 rounded-full hover:text-destructive" aria-label="นำออก">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="w-full justify-between font-normal">
            <span className="text-muted-foreground">{placeholder}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[280px] p-0" align="start">
          <Command>
            <CommandInput placeholder="ค้นหาชื่อ / แผนก..." />
            <CommandList>
              <CommandEmpty>ไม่พบผู้ใช้</CommandEmpty>
              <CommandGroup>
                {users.map(u => {
                  const disabled = disabledIds?.has(u.user_id) ?? false;
                  const isSel = selectedIds.has(u.user_id);
                  return (
                    <CommandItem
                      key={u.user_id}
                      value={`${u.full_name ?? ""} ${u.department ?? ""} ${u.company_name ?? ""} ${u.user_id}`}
                      disabled={disabled}
                      onSelect={() => onToggle(u)}
                      className="gap-2"
                    >
                      <Check className={cn("h-3.5 w-3.5", isSel ? "opacity-100" : "opacity-0")} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm">{u.full_name || "(ไม่มีชื่อ)"}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {[u.department, u.company_name].filter(Boolean).join(" · ") || "-"}
                          {disabled && disabledHint ? ` · ${disabledHint}` : ""}
                        </div>
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
