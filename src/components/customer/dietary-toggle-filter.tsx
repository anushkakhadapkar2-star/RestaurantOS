"use client";

import * as React from "react";
import {
  isDishVeg,
  matchesDietaryFilter,
  type DietaryFilter,
} from "@/lib/dietary";
import { cn } from "@/lib/utils";

export { isDishVeg, matchesDietaryFilter, type DietaryFilter };

/**
 * Renders the Indian standard dietary symbol (emerald dot for Veg, chili-red triangle for Non-Veg)
 * so dietary type is distinguishable by both shape and color.
 */
export function DietaryMark({
  isVeg,
  size = "md",
  className,
}: {
  isVeg: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const boxSize = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded border bg-white",
        boxSize,
        isVeg ? "border-emerald-600" : "border-[#d92323]",
        className
      )}
    >
      {isVeg ? (
        <span
          className={cn(
            "rounded-full bg-emerald-600",
            size === "sm" ? "h-2 w-2" : "h-2.5 w-2.5"
          )}
        />
      ) : (
        <svg
          viewBox="0 0 10 10"
          className={cn("text-[#d92323]", size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3")}
          aria-hidden="true"
        >
          <polygon points="5,1.5 9,8.5 1,8.5" fill="currentColor" />
        </svg>
      )}
    </span>
  );
}

/**
 * Toggle-switch pair for filtering between All, Veg Only, and Non-Veg Only dishes.
 */
export function DietaryToggleFilter({
  value,
  onChange,
  vegCount,
  nonVegCount,
  className,
}: {
  value: DietaryFilter;
  onChange: (next: DietaryFilter) => void;
  vegCount?: number;
  nonVegCount?: number;
  className?: string;
}) {
  const isVegActive = value === "veg";
  const isNonVegActive = value === "non_veg";

  return (
    <div
      role="group"
      aria-label="Veg and Non-Veg filter"
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      <button
        type="button"
        role="switch"
        aria-checked={isVegActive}
        aria-label="Veg dishes toggle"
        onClick={() => onChange(isVegActive ? "all" : "veg")}
        className={cn(
          "inline-flex h-10 touch-manipulation items-center gap-2 rounded-full border px-3 text-xs font-bold transition-[background-color,border-color,color,box-shadow] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d92323]",
          isVegActive
            ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-xs"
            : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50"
        )}
      >
        <DietaryMark isVeg size="sm" />
        <span>Veg</span>
        {vegCount !== undefined && (
          <span
            className={cn(
              "tabular-nums text-[11px] font-semibold",
              isVegActive ? "text-emerald-700" : "text-gray-400"
            )}
          >
            ({vegCount})
          </span>
        )}
        <span
          aria-hidden="true"
          className={cn(
            "ml-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors",
            isVegActive ? "bg-emerald-600" : "bg-gray-200"
          )}
        >
          <span
            className={cn(
              "block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-150",
              isVegActive ? "translate-x-4" : "translate-x-0"
            )}
          />
        </span>
      </button>

      <button
        type="button"
        role="switch"
        aria-checked={isNonVegActive}
        aria-label="Non-Veg dishes toggle"
        onClick={() => onChange(isNonVegActive ? "all" : "non_veg")}
        className={cn(
          "inline-flex h-10 touch-manipulation items-center gap-2 rounded-full border px-3 text-xs font-bold transition-[background-color,border-color,color,box-shadow] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d92323]",
          isNonVegActive
            ? "border-[#d92323] bg-red-50 text-[#991b1b] shadow-xs"
            : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50"
        )}
      >
        <DietaryMark isVeg={false} size="sm" />
        <span>Non-Veg</span>
        {nonVegCount !== undefined && (
          <span
            className={cn(
              "tabular-nums text-[11px] font-semibold",
              isNonVegActive ? "text-[#b91c1c]" : "text-gray-400"
            )}
          >
            ({nonVegCount})
          </span>
        )}
        <span
          aria-hidden="true"
          className={cn(
            "ml-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors",
            isNonVegActive ? "bg-[#d92323]" : "bg-gray-200"
          )}
        >
          <span
            className={cn(
              "block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-150",
              isNonVegActive ? "translate-x-4" : "translate-x-0"
            )}
          />
        </span>
      </button>

      {value !== "all" && (
        <button
          type="button"
          onClick={() => onChange("all")}
          className="inline-flex h-10 touch-manipulation items-center rounded-full border border-gray-200 bg-white px-3 text-xs font-bold text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d92323]"
        >
          All
        </button>
      )}
    </div>
  );
}
