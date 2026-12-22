"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (opts: { title: string; description?: string; tone?: ToastTone }) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);

  const toast = React.useCallback(
    ({
      title,
      description,
      tone = "info",
    }: {
      title: string;
      description?: string;
      tone?: ToastTone;
    }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const dismissMs = tone === "error" ? 5500 : 3600;
      setItems((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, dismissMs);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={cn(
              "animate-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border bg-white/95 p-3.5 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.16)] backdrop-blur-md",
              item.tone === "success" && "border-emerald-200",
              item.tone === "error" && "border-rose-200",
              item.tone === "info" && "border-gray-200"
            )}
          >
            {item.tone === "success" && (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            )}
            {item.tone === "error" && (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            )}
            {item.tone === "info" && (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-gray-900">{item.title}</p>
              {item.description && (
                <p className="mt-0.5 text-xs text-gray-500">{item.description}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
              className="pressable rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    return {
      toast: () => {},
    };
  }
  return ctx;
}
