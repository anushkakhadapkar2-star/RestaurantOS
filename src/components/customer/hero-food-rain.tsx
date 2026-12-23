"use client";

import * as React from "react";

interface FoodDrop {
  kind: "burger" | "fries";
  left: string;
  size: number;
  duration: string;
  delay: string;
  driftX: string;
  rotStart: string;
  rotEnd: string;
  opacity: number;
}

const FOOD_DROPS: FoodDrop[] = [
  { kind: "burger", left: "4%", size: 32, duration: "9.5s", delay: "0s", driftX: "18px", rotStart: "-14deg", rotEnd: "24deg", opacity: 0.34 },
  { kind: "fries", left: "11%", size: 28, duration: "11s", delay: "-3.2s", driftX: "-14px", rotStart: "10deg", rotEnd: "-22deg", opacity: 0.3 },
  { kind: "burger", left: "19%", size: 26, duration: "8.8s", delay: "-5.1s", driftX: "22px", rotStart: "-8deg", rotEnd: "30deg", opacity: 0.24 },
  { kind: "fries", left: "27%", size: 34, duration: "10.2s", delay: "-1.4s", driftX: "-18px", rotStart: "14deg", rotEnd: "-18deg", opacity: 0.32 },
  { kind: "burger", left: "35%", size: 30, duration: "11.5s", delay: "-6.4s", driftX: "16px", rotStart: "-18deg", rotEnd: "20deg", opacity: 0.26 },
  { kind: "fries", left: "43%", size: 24, duration: "9s", delay: "-2.7s", driftX: "12px", rotStart: "6deg", rotEnd: "-28deg", opacity: 0.28 },
  { kind: "burger", left: "51%", size: 36, duration: "10.8s", delay: "-4.5s", driftX: "-20px", rotStart: "-12deg", rotEnd: "26deg", opacity: 0.34 },
  { kind: "fries", left: "59%", size: 30, duration: "8.6s", delay: "-0.8s", driftX: "20px", rotStart: "12deg", rotEnd: "-20deg", opacity: 0.3 },
  { kind: "burger", left: "67%", size: 26, duration: "11.2s", delay: "-7.2s", driftX: "-16px", rotStart: "-16deg", rotEnd: "22deg", opacity: 0.24 },
  { kind: "fries", left: "75%", size: 34, duration: "9.8s", delay: "-2.1s", driftX: "14px", rotStart: "8deg", rotEnd: "-26deg", opacity: 0.32 },
  { kind: "burger", left: "83%", size: 30, duration: "10.4s", delay: "-5.8s", driftX: "-22px", rotStart: "-10deg", rotEnd: "28deg", opacity: 0.34 },
  { kind: "fries", left: "91%", size: 28, duration: "9.2s", delay: "-3.9s", driftX: "-12px", rotStart: "16deg", rotEnd: "-16deg", opacity: 0.28 },
  { kind: "burger", left: "15%", size: 24, duration: "12s", delay: "-8.3s", driftX: "10px", rotStart: "-6deg", rotEnd: "18deg", opacity: 0.22 },
  { kind: "fries", left: "47%", size: 26, duration: "12.4s", delay: "-9.1s", driftX: "-10px", rotStart: "12deg", rotEnd: "-24deg", opacity: 0.22 },
  { kind: "burger", left: "71%", size: 32, duration: "9.6s", delay: "-6.9s", driftX: "16px", rotStart: "-14deg", rotEnd: "22deg", opacity: 0.26 },
  { kind: "fries", left: "95%", size: 24, duration: "10.6s", delay: "-1.9s", driftX: "-14px", rotStart: "10deg", rotEnd: "-20deg", opacity: 0.24 },
];

function MiniBurger({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      {/* Top bun */}
      <path d="M7 18C7 11.5 12.8 8 20 8C27.2 8 33 11.5 33 18H7Z" fill="#F5A623" />
      <circle cx="15" cy="12.5" r="1" fill="#FFE8A3" />
      <circle cx="20.5" cy="11" r="1" fill="#FFE8A3" />
      <circle cx="25.5" cy="13" r="1" fill="#FFE8A3" />
      {/* Lettuce */}
      <path d="M6 20C8.5 18 11 22 14 20C17 18 20 22 23 20C26 18 29 22 34 20" stroke="#22C55E" strokeWidth="2.6" strokeLinecap="round" />
      {/* Cheese */}
      <path d="M7 22.5H33L30 26L25 23.5H7Z" fill="#FFBC0D" />
      {/* Patty */}
      <rect x="6" y="23.5" width="28" height="4.5" rx="2.2" fill="#7C3A1D" />
      {/* Bottom bun */}
      <path d="M7 29.5H33C33 32 30.8 33.5 28 33.5H12C9.2 33.5 7 32 7 29.5Z" fill="#E6951C" />
    </svg>
  );
}

function MiniFries({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      {/* Fries sticks */}
      <rect x="11" y="7" width="3.4" height="16" rx="1.4" transform="rotate(-12 11 7)" fill="#FFBC0D" />
      <rect x="16" y="5" width="3.4" height="17" rx="1.4" transform="rotate(-3 16 5)" fill="#FFD54F" />
      <rect x="21" y="6" width="3.4" height="17" rx="1.4" transform="rotate(5 21 6)" fill="#FFBC0D" />
      <rect x="26" y="8" width="3.4" height="15" rx="1.4" transform="rotate(14 26 8)" fill="#F59E0B" />
      {/* Carton */}
      <path d="M8.5 18.5C12.5 20.8 27.5 20.8 31.5 18.5L28.5 34H11.5L8.5 18.5Z" fill="#D92323" />
      <path d="M12 22.5H28L26.8 30H13.2L12 22.5Z" fill="#B91C1C" opacity="0.45" />
      {/* Golden arch dot */}
      <circle cx="20" cy="26.5" r="2.2" fill="#FFBC0D" />
    </svg>
  );
}

export function HeroFoodRain() {
  const layerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const parent = layerRef.current?.parentElement;
    if (!parent) return;

    const onMove = (e: MouseEvent) => {
      const rect = parent.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
      const ny = (e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
      layerRef.current?.style.setProperty("--mx", `${(nx * -26).toFixed(1)}px`);
      layerRef.current?.style.setProperty("--my", `${(ny * -14).toFixed(1)}px`);
    };

    const onLeave = () => {
      layerRef.current?.style.setProperty("--mx", "0px");
      layerRef.current?.style.setProperty("--my", "0px");
    };

    parent.addEventListener("mousemove", onMove, { passive: true });
    parent.addEventListener("mouseleave", onLeave, { passive: true });
    return () => {
      parent.removeEventListener("mousemove", onMove);
      parent.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none transition-transform duration-300 ease-out"
      style={{
        transform: "translate3d(var(--mx, 0px), var(--my, 0px), 0)",
      }}
    >
      {FOOD_DROPS.map((drop, i) => (
        <span
          key={i}
          className="hero-food-item"
          style={
            {
              left: drop.left,
              animationDuration: drop.duration,
              animationDelay: drop.delay,
              "--drift-x": drop.driftX,
              "--rot-start": drop.rotStart,
              "--rot-end": drop.rotEnd,
              "--item-opacity": String(drop.opacity),
            } as React.CSSProperties
          }
        >
          {drop.kind === "burger" ? (
            <MiniBurger size={drop.size} />
          ) : (
            <MiniFries size={drop.size} />
          )}
        </span>
      ))}
    </div>
  );
}
