"use client";

import * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface OrdersChannelPoint {
  label: string;
  dineIn: number;
  delivery: number;
  takeaway: number;
}

export function OrdersChart({
  data,
  periodLabel,
}: {
  data: OrdersChannelPoint[];
  periodLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  const width = 520;
  const height = 220;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 32;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const totals = data.map((d) => d.dineIn + d.delivery + d.takeaway);
  const maxTotal = Math.max(...totals, 1);
  const niceMax = Math.ceil((maxTotal * 1.15) / 4) * 4;

  const channelTotals = data.reduce(
    (acc, d) => ({
      dineIn: acc.dineIn + d.dineIn,
      delivery: acc.delivery + d.delivery,
      takeaway: acc.takeaway + d.takeaway,
    }),
    { dineIn: 0, delivery: 0, takeaway: 0 }
  );

  const slotWidth = innerW / Math.max(data.length, 1);
  const barWidth = Math.min(30, slotWidth * 0.54);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <Card className="flex flex-col border-gray-200 shadow-2xs">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-base font-bold text-gray-900">Order Channels</CardTitle>
          <CardDescription>{periodLabel}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-gray-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#161618]" />
            Dine-in ({channelTotals.dineIn})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#d92323]" />
            Delivery ({channelTotals.delivery})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ffbc0d]" />
            Takeaway ({channelTotals.takeaway})
          </span>
        </div>
      </CardHeader>

      <CardContent className="pt-2">
        <div className="relative w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[220px] w-full min-w-[320px]"
            role="img"
            aria-label={`Orders by channel for ${periodLabel}`}
          >
            {ticks.map((ratio) => {
              const y = padTop + innerH - ratio * innerH;
              const val = Math.round(niceMax * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#f3f4f6"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-gray-400 font-mono text-[10px]"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {data.map((d, idx) => {
              const xCenter = padLeft + slotWidth * (idx + 0.5);
              const xLeft = xCenter - barWidth / 2;

              const dineH = (d.dineIn / niceMax) * innerH;
              const delivH = (d.delivery / niceMax) * innerH;
              const takeH = (d.takeaway / niceMax) * innerH;

              const baseY = padTop + innerH;
              const dineY = baseY - dineH;
              const delivY = dineY - delivH;
              const takeY = delivY - takeH;

              const isHovered = hoveredIdx === idx;

              return (
                <g key={d.label}>
                  {isHovered && (
                    <rect
                      x={xLeft - 4}
                      y={padTop}
                      width={barWidth + 8}
                      height={innerH}
                      rx="4"
                      fill="#f9fafb"
                    />
                  )}
                  <rect
                    x={xLeft}
                    y={dineY}
                    width={barWidth}
                    height={Math.max(dineH, 0)}
                    rx="2"
                    fill="#161618"
                  />
                  <rect
                    x={xLeft}
                    y={delivY}
                    width={barWidth}
                    height={Math.max(delivH, 0)}
                    fill="#d92323"
                  />
                  <rect
                    x={xLeft}
                    y={takeY}
                    width={barWidth}
                    height={Math.max(takeH, 0)}
                    rx="2"
                    fill="#ffbc0d"
                  />
                  <text
                    x={xCenter}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-gray-400 text-[10px]"
                  >
                    {d.label}
                  </text>
                  <rect
                    x={padLeft + slotWidth * idx}
                    y={padTop}
                    width={slotWidth}
                    height={innerH + 20}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-1 flex min-h-4 items-center justify-between text-[11px] text-gray-500">
          <span>
            {hovered
              ? `${hovered.label}: ${hovered.dineIn} dine-in · ${hovered.delivery} delivery · ${hovered.takeaway} takeaway`
              : "Hover bars to inspect channel totals"}
          </span>
          <span className="tabular-nums font-bold text-gray-900">
            {channelTotals.dineIn + channelTotals.delivery + channelTotals.takeaway} orders
          </span>
        </div>

        <table className="sr-only">
          <caption>Orders by channel</caption>
          <thead>
            <tr>
              <th>Window</th>
              <th>Dine-in</th>
              <th>Delivery</th>
              <th>Takeaway</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td>{row.dineIn}</td>
                <td>{row.delivery}</td>
                <td>{row.takeaway}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
