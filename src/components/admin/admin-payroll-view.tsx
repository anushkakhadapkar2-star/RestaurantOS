"use client";

import * as React from "react";
import { Calendar, CheckCircle2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { PayrollEntryDTO } from "@/modules/payroll/service";
import { formatMoney } from "@/modules/tenancy/currency";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function AdminPayrollView({
  initialRecords,
  initialYear,
  initialMonth,
  canWrite,
  currency,
  countryCode,
}: {
  initialRecords: PayrollEntryDTO[];
  initialYear: number;
  initialMonth: number;
  canWrite: boolean;
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [records, setRecords] = React.useState<PayrollEntryDTO[]>(initialRecords);
  const [year, setYear] = React.useState(initialYear);
  const [month, setMonth] = React.useState(initialMonth);
  const [loading, setLoading] = React.useState(false);

  const [selected, setSelected] = React.useState<PayrollEntryDTO | null>(null);
  const [bonusMajor, setBonusMajor] = React.useState("0");
  const [extraDedMajor, setExtraDedMajor] = React.useState("0");
  const [status, setStatus] = React.useState<"draft" | "finalized" | "paid">("finalized");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const loadPeriod = React.useCallback(async (nextYear: number, nextMonth: number) => {
    setYear(nextYear);
    setMonth(nextMonth);
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/payroll?year=${nextYear}&month=${nextMonth}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setRecords(data.records ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!selected) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSelected(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  const openModal = (entry: PayrollEntryDTO) => {
    setSelected(entry);
    setBonusMajor((entry.bonusMinor / 100).toFixed(2).replace(/\.00$/, ""));
    setExtraDedMajor("0");
    setStatus(entry.status === "paid" ? "paid" : "finalized");
    setNotes(entry.id ? entry.notes ?? "" : "");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: selected.memberId,
          periodYear: year,
          periodMonth: month,
          bonusMinor: Math.round((Number(bonusMajor) || 0) * 100),
          extraDeductionMinor: Math.round((Number(extraDedMajor) || 0) * 100),
          status,
          notes: notes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: "Payroll save failed", description: json.error, tone: "error" });
        return;
      }
      toast({ title: `Saved payroll for ${selected.name}`, tone: "success" });
      setSelected(null);
      await loadPeriod(year, month);
    } finally {
      setSaving(false);
    }
  };

  const totalNet = records.reduce((s, r) => s + r.netSalaryMinor, 0);
  const totalBase = records.reduce((s, r) => s + r.baseSalaryMinor, 0);
  const totalDeductions = records.reduce((s, r) => s + r.deductionMinor, 0);
  const paidCount = records.filter((r) => r.status === "paid").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Staff Payroll · {MONTH_NAMES[month - 1]} {year}
          </h2>
          <p className="text-xs text-gray-500">
            Calculated live from HR base salary, working days, attendance, and unpaid leave deductions.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Calendar className="h-4 w-4 text-gray-500" aria-hidden="true" />
          <select
            aria-label="Select payroll month"
            value={month}
            onChange={(e) => loadPeriod(year, Number(e.target.value))}
            className="h-9 rounded-xl border border-gray-200 bg-white px-3 font-semibold"
          >
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
          <select
            aria-label="Select payroll year"
            value={year}
            onChange={(e) => loadPeriod(Number(e.target.value), month)}
            className="h-9 rounded-xl border border-gray-200 bg-white px-3 font-mono font-semibold"
          >
            {[2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-gray-500">Gross Base Salaries</p>
            <p className="mt-1 tabular-nums font-mono text-xl font-extrabold text-gray-900">
              {formatMoney(totalBase, currency, countryCode)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-gray-500">Total Deductions</p>
            <p className="mt-1 tabular-nums font-mono text-xl font-extrabold text-rose-700">
              -{formatMoney(totalDeductions, currency, countryCode)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-gray-500">Net Payable</p>
            <p className="mt-1 tabular-nums font-mono text-xl font-extrabold text-emerald-700">
              {formatMoney(totalNet, currency, countryCode)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-gray-500">Payouts Completed</p>
            <p className="mt-1 tabular-nums font-mono text-xl font-extrabold text-gray-900">
              {paidCount} / {records.length}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  <th className="px-5 py-3">Employee</th>
                  <th className="px-4 py-3 text-right">Present / Target</th>
                  <th className="px-4 py-3 text-right">Base Salary</th>
                  <th className="px-4 py-3 text-right">Bonus</th>
                  <th className="px-4 py-3 text-right">Deductions</th>
                  <th className="px-4 py-3 text-right">Net Salary</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className={cn("divide-y divide-gray-100", loading && "opacity-60")}>
                {records.map((r) => (
                  <tr key={r.memberId} className="hover:bg-gray-50">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-gray-900">{r.name}</p>
                      <p className="text-[11px] text-gray-500">
                        <span className="font-mono">{r.employeeCode}</span> · {r.designation}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums font-mono text-gray-700">
                      {r.presentDays} / {r.workingDays}d
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums font-mono text-gray-900">
                      {formatMoney(r.baseSalaryMinor, currency, countryCode)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums font-mono text-emerald-700">
                      +{formatMoney(r.bonusMinor, currency, countryCode)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums font-mono text-rose-700">
                      -{formatMoney(r.deductionMinor, currency, countryCode)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums font-mono font-extrabold text-gray-900">
                      {formatMoney(r.netSalaryMinor, currency, countryCode)}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge
                        variant={
                          r.status === "paid"
                            ? "success"
                            : r.status === "finalized"
                              ? "info"
                              : "neutral"
                        }
                        className="capitalize"
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openModal(r)}
                          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          {r.id ? "Adjust / Pay" : "Finalize"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Payroll for ${selected.name}`}
          onClick={() => setSelected(null)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">
                Payroll · {selected.name}
              </h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="rounded-xl bg-gray-50 p-3 space-y-1 text-gray-700">
              <p>
                Base Salary:{" "}
                <strong className="font-mono">
                  {formatMoney(selected.baseSalaryMinor, currency, countryCode)}
                </strong>
              </p>
              <p>
                Absences: {selected.absentDays}d · Unpaid Leave: {selected.unpaidLeaveDays}d · Half Days:{" "}
                {selected.halfDays}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Bonus ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={bonusMajor}
                  onChange={(e) => setBonusMajor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">
                  Extra Deduction ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={extraDedMajor}
                  onChange={(e) => setExtraDedMajor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-gray-700">Payroll Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "draft" | "finalized" | "paid")}
                className="h-10 w-full rounded-xl border border-gray-200 px-3 font-semibold"
              >
                <option value="draft">Draft</option>
                <option value="finalized">Finalized (Approved)</option>
                <option value="paid">Paid (Disbursed)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-gray-700">Notes</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Bank transfer / performance bonus note"
                className="h-10 w-full rounded-xl border border-gray-200 px-3"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="h-9 rounded-xl border border-gray-200 px-4 font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#d92323] px-5 font-bold text-white cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? "Saving..." : "Save Payroll"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
