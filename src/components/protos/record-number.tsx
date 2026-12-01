import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
export function RecordNumber({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span
      className="inline-flex max-w-full items-center gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="record-number" tabIndex={0}>
              {value === "—" ? value : `${value.slice(0, 8)}…`}
            </span>
          </TooltipTrigger>
          <TooltipContent>{value}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      {value !== "—" && (
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0"
          aria-label="Copy record number"
          title={copied ? "Copied" : "Copy record number"}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
        </Button>
      )}
    </span>
  );
}
