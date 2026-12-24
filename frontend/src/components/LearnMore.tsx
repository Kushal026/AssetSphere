import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';

export function LearnMore({
  title,
  summary,
  detail,
}: {
  title: string;
  summary: string;
  detail: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-md border border-[#E5D7C3] bg-[#FBF5EC] px-3.5 py-2.5 text-xs text-[#533416]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Info className="h-3.5 w-3.5 text-[#CE7F20] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-semibold text-[#533416]">{title}: </span>
            <span className="text-[#6E5943]">{summary}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 font-semibold text-[#533416] hover:text-[#CE7F20] shrink-0"
        >
          {expanded ? (
            <>
              Hide <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              Details <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>
      {expanded && (
        <div className="mt-2 pl-5.5 border-t border-zinc-200/80 pt-2 text-zinc-600 leading-relaxed">
          {detail}
        </div>
      )}
    </div>
  );
}
