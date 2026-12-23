import React from 'react';
import { Loader2 } from 'lucide-react';

export default function GlobalLoading() {
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 p-6 bg-[#FBF9F4]">
      <Loader2 className="h-8 w-8 animate-spin text-[#14532D]" />
      <p className="text-xs font-semibold text-[#4B5E52]">Loading NammaPete...</p>
    </div>
  );
}
