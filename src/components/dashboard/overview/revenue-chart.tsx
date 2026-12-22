"use client";

import * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/modules/tenancy/currency";

export interface RevenueSeriesPoint {
  label: string;
  revenueMinor: number;
  ordersCount: number;
}

export function RevenueChart({
  data,
  currency,
  countryCode,
  periodLabel,
}: {
  data: RevenueSeriesPoint[];
  currency: string;
  countryCode: string;
  periodLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  const width = 640;
  const height = 220;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 32;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxRev = Math.max(...data.map((d) => d.revenueMinor), 1);
  const niceMax = Math.ceil((maxRev * 1.15) / 100000) * 100000;

  const points = data.map((d, idx) => {
    const x =
      data.length === 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (data.length - 1)) * innerW;
    const y = padTop + innerH - (d.revenueMinor / niceMax) * innerH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
      : "";

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hoveredPoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const totalPeriodMinor = data.reduce((sum, d) => sum + d.revenueMinor, 0);
  const totalPeriodOrders = data.reduce((sum, d) => sum + d.ordersCount, 0);

  const formatCompactAxis = (minor: number): string => {
    const major = minor / 100;
    if (major >= 100000) return `₹${Number((major / 100000).toFixed(2))}L`;
    if (major >= 1000) return `₹${Number((major / 1000).toFixed(2))}k`;
    return `₹${Math.round(major)}`;
  };

  return (
    <Card className="flex flex-col border-gray-200 shadow-2xs">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
        <div>
          <CardTitle className="text-base font-bold text-gray-900">Sales Trend</CardTitle>
          <CardDescription>{periodLabel}</CardDescription>
        </div>
        <div className="text-right">
          <p className="tabular-nums text-sm font-bold text-[#d92323]">
            {formatMoney(
              hoveredPoint ? hoveredPoint.revenueMinor : totalPeriodMinor,
              currency,
              countryCode
            )}
          </p>
          <p className="text-[11px] text-gray-500">
            {hoveredPoint
              ? `${hoveredPoint.label} · ${hoveredPoint.ordersCount} orders`
              : `${periodLabel} total · ${totalPeriodOrders} orders`}
          </p>
        </div>
      </CardHeader>

      <CardContent className="pt-2">
        <div className="relative w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[220px] w-full min-w-[340px]"
            role="img"
            aria-label={`Sales trend for ${periodLabel}`}
          >
            <defs>
              <linearGradient id="revQsrRedFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d92323" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#d92323" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {ticks.map((ratio) => {
              const y = padTop + innerH - ratio * innerH;
              const val = niceMax * ratio;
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
                    {formatCompactAxis(val)}
                  </text>
                </g>
              );
            })}

            {areaPath && <path d={areaPath} fill="url(#revQsrRedFill)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#d92323"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {points.map((pt, idx) => {
              const isHovered = hoveredIdx === idx;
              return (
                <g key={pt.label}>
                  <line
                    x1={pt.x}
                    y1={padTop}
                    x2={pt.x}
                    y2={padTop + innerH}
                    stroke={isHovered ? "#fecaca" : "transparent"}
                    strokeDasharray="3 3"
                    strokeWidth="1.5"
                  />
                  <text
                    x={pt.x}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-gray-400 text-[10px]"
                  >
                    {pt.label}
                  </text>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 5 : 3.25}
                    fill={isHovered ? "#d92323" : "#ffffff"}
                    stroke="#d92323"
                    strokeWidth="2"
                  />
                  <rect
                    x={pt.x - innerW / Math.max(points.length * 2, 2)}
                    y={padTop}
                    width={innerW / Math.max(points.length, 1)}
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

        <table className="sr-only">
          <caption>Sales trend data points</caption>
          <thead>
            <tr>
              <th>Period</th>
              <th>Revenue</th>
              <th>Orders</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td>{formatMoney(row.revenueMinor, currency, countryCode)}</td>
                <td>{row.ordersCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
