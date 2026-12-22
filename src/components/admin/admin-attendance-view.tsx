"use client";

import * as React from "react";
import { Calendar, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { AttendanceStatus, MonthlyAttendanceOverviewDTO } from "@/modules/attendance/service";

const ATT_STATUS_META: Record<
  AttendanceStatus,
  { label: string; short: string; variant: "success" | "danger" | "warning" | "info" | "neutral" }
> = {
  present: { label: "Present", short: "P", variant: "success" },
  absent: { label: "Absent", short: "A", variant: "danger" },
  half_day: { label: "Half Day", short: "H", variant: "warning" },
  paid_leave: { label: "Paid Leave", short: "PL", variant: "info" },
  unpaid_leave: { label: "Unpaid Leave", short: "UL", variant: "warning" },
  weekly_off: { label: "Weekly Off", short: "WO", variant: "neutral" },
  holiday: { label: "Holiday", short: "HL", variant: "info" },
};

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

export function AdminAttendanceView({
  initialData,
  defaultDateYmd,
  canWriteAttendance,
  canManageHolidays,
}: {
  initialData: MonthlyAttendanceOverviewDTO;
  defaultDateYmd: string;
  canWriteAttendance: boolean;
  canManageHolidays: boolean;
}) {
  const { toast } = useToast();
  const [data, setData] = React.useState<MonthlyAttendanceOverviewDTO>(initialData);
  const [year, setYear] = React.useState(initialData.year);
  const [month, setMonth] = React.useState(initialData.month);
  const [tab, setTab] = React.useState<"attendance" | "holidays" | "leaves">("attendance");
  const [loading, setLoading] = React.useState(false);

  // Mark attendance modal
  const [attModalMember, setAttModalMember] = React.useState<{
    memberId: string;
    name: string;
  } | null>(null);
  const [attDate, setAttDate] = React.useState(defaultDateYmd);
  const [attStatus, setAttStatus] = React.useState<AttendanceStatus>("present");
  const [checkIn, setCheckIn] = React.useState("09:30");
  const [checkOut, setCheckOut] = React.useState("18:30");
  const [attNotes, setAttNotes] = React.useState("");

  // Holiday form
  const [holDate, setHolDate] = React.useState(defaultDateYmd);
  const [holName, setHolName] = React.useState("");
  const [holPaid, setHolPaid] = React.useState(true);

  // Leave form
  const [leaveMemberId, setLeaveMemberId] = React.useState(
    initialData.staffSummary[0]?.memberId ?? ""
  );
  const [leaveStart, setLeaveStart] = React.useState(defaultDateYmd);
  const [leaveEnd, setLeaveEnd] = React.useState(defaultDateYmd);
  const [leavePaid, setLeavePaid] = React.useState(true);
  const [leaveReason, setLeaveReason] = React.useState("");

  const loadMonth = React.useCallback(async (nextYear: number, nextMonth: number) => {
    setYear(nextYear);
    setMonth(nextMonth);
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/attendance?year=${nextYear}&month=${nextMonth}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!attModalMember) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setAttModalMember(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [attModalMember]);

  const handleMarkAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attModalMember) return;
    const res = await fetch("/api/v1/admin/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        memberId: attModalMember.memberId,
        attendanceDate: attDate,
        status: attStatus,
        checkInTime: checkIn || null,
        checkOutTime: checkOut || null,
        notes: attNotes.trim() || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: "Attendance save failed", description: json.error, tone: "error" });
      return;
    }
    toast({ title: `Marked ${attModalMember.name} as ${attStatus.replaceAll("_", " ")}`, tone: "success" });
    setAttModalMember(null);
    await loadMonth(year, month);
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/admin/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        holidayDate: holDate,
        name: holName.trim(),
        isPaid: holPaid,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: "Could not add holiday", description: json.error, tone: "error" });
      return;
    }
    setHolName("");
    toast({ title: `Added holiday: ${json.holiday.name}`, tone: "success" });
    await loadMonth(year, month);
  };

  const handleDeleteHoliday = async (id: string) => {
    const res = await fetch(`/api/v1/admin/holidays/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Holiday removed", tone: "info" });
      await loadMonth(year, month);
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/admin/leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        memberId: leaveMemberId,
        startDate: leaveStart,
        endDate: leaveEnd,
        isPaid: leavePaid,
        reason: leaveReason.trim(),
        status: "approved",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: "Leave save failed", description: json.error, tone: "error" });
      return;
    }
    setLeaveReason("");
    toast({ title: "Leave recorded and synced to attendance", tone: "success" });
    await loadMonth(year, month);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "attendance" as const, label: "Monthly Attendance" },
            { id: "holidays" as const, label: `Holidays (${data.holidays.length})` },
            { id: "leaves" as const, label: `Leaves (${data.leaves.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer",
                tab === t.id
                  ? "bg-[#d92323] text-white"
                  : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Calendar className="h-4 w-4 text-gray-500" aria-hidden="true" />
          <select
            aria-label="Select month"
            value={month}
            onChange={(e) => loadMonth(year, Number(e.target.value))}
            className="h-9 rounded-xl border border-gray-200 bg-white px-3 font-semibold"
          >
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
          <select
            aria-label="Select year"
            value={year}
            onChange={(e) => loadMonth(Number(e.target.value), month)}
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

      {tab === "attendance" && (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="px-5 py-3">Staff Member</th>
                    <th className="px-4 py-3 text-right">Present</th>
                    <th className="px-4 py-3 text-right">Half</th>
                    <th className="px-4 py-3 text-right">Absent</th>
                    <th className="px-4 py-3 text-right">Paid Leave</th>
                    <th className="px-4 py-3 text-right">Unpaid</th>
                    <th className="px-4 py-3 text-right">Holidays</th>
                    <th className="px-4 py-3 text-right">Rate</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className={cn("divide-y divide-gray-100", loading && "opacity-60")}>
                  {data.staffSummary.map((s) => (
                    <tr key={s.memberId} className="hover:bg-gray-50">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-gray-900">{s.name}</p>
                        <p className="text-[11px] text-gray-500">
                          <span className="font-mono">{s.employeeCode}</span> · {s.designation}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono font-bold text-emerald-700">
                        {s.presentDays}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-amber-700">
                        {s.halfDays}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-rose-700">
                        {s.absentDays}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-gray-700">
                        {s.paidLeaveDays}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-gray-700">
                        {s.unpaidLeaveDays}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-gray-700">
                        {s.holidayDays}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Badge variant={s.attendancePercentage >= 85 ? "success" : "warning"}>
                          {s.attendancePercentage}%
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {canWriteAttendance && (
                          <button
                            type="button"
                            onClick={() =>
                              setAttModalMember({ memberId: s.memberId, name: s.name })
                            }
                            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                          >
                            Mark Date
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
      )}

      {tab === "holidays" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardContent className="p-0">
              {data.holidays.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-500">
                  No holidays scheduled for {MONTH_NAMES[month - 1]} {year}.
                </div>
              ) : (
                <ul className="divide-y divide-gray-100 text-xs">
                  {data.holidays.map((h) => (
                    <li key={h.id} className="flex items-center justify-between px-5 py-3.5">
                      <div>
                        <p className="font-bold text-gray-900">{h.name}</p>
                        <p className="font-mono text-[11px] text-gray-500">{h.date}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={h.isPaid ? "success" : "neutral"}>
                          {h.isPaid ? "Paid Holiday" : "Unpaid"}
                        </Badge>
                        {canManageHolidays && (
                          <button
                            type="button"
                            onClick={() => handleDeleteHoliday(h.id)}
                            aria-label={`Delete holiday ${h.name}`}
                            className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {canManageHolidays && (
            <Card className="lg:col-span-5">
              <CardContent className="p-5 text-xs">
                <form onSubmit={handleCreateHoliday} className="space-y-4">
                  <h3 className="text-sm font-extrabold text-gray-900">Add Restaurant Holiday</h3>
                  <div>
                    <label className="mb-1 block font-bold text-gray-700">Holiday Name *</label>
                    <input
                      required
                      value={holName}
                      onChange={(e) => setHolName(e.target.value)}
                      placeholder="e.g. Diwali Closure"
                      className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-gray-700">Date *</label>
                    <input
                      required
                      type="date"
                      value={holDate}
                      onChange={(e) => setHolDate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-gray-200 px-3"
                    />
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 font-semibold text-gray-700">
                    <input
                      type="checkbox"
                      checked={holPaid}
                      onChange={(e) => setHolPaid(e.target.checked)}
                      className="accent-[#d92323]"
                    />
                    Paid holiday (included in payroll)
                  </label>
                  <button
                    type="submit"
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#d92323] font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add Holiday
                  </button>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "leaves" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardContent className="p-0">
              {data.leaves.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-500">
                  No leave records logged yet.
                </div>
              ) : (
                <ul className="divide-y divide-gray-100 text-xs">
                  {data.leaves.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                      <div>
                        <p className="font-bold text-gray-900">{l.staffName}</p>
                        <p className="text-gray-600">{l.reason}</p>
                        <p className="font-mono text-[11px] text-gray-400">
                          {l.startDate} → {l.endDate}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={l.isPaid ? "info" : "warning"}>
                          {l.isPaid ? "Paid" : "Unpaid"}
                        </Badge>
                        <Badge variant={l.status === "approved" ? "success" : "neutral"} className="capitalize">
                          {l.status}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {canManageHolidays && (
            <Card className="lg:col-span-5">
              <CardContent className="p-5 text-xs">
                <form onSubmit={handleCreateLeave} className="space-y-4">
                  <h3 className="text-sm font-extrabold text-gray-900">Record Approved Leave</h3>
                  <div>
                    <label className="mb-1 block font-bold text-gray-700">Staff Member *</label>
                    <select
                      value={leaveMemberId}
                      onChange={(e) => setLeaveMemberId(e.target.value)}
                      className="h-10 w-full rounded-xl border border-gray-200 px-3 font-semibold"
                    >
                      {data.staffSummary.map((s) => (
                        <option key={s.memberId} value={s.memberId}>
                          {s.name} ({s.employeeCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block font-bold text-gray-700">From *</label>
                      <input
                        required
                        type="date"
                        value={leaveStart}
                        onChange={(e) => setLeaveStart(e.target.value)}
                        className="h-10 w-full rounded-xl border border-gray-200 px-3"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-gray-700">To *</label>
                      <input
                        required
                        type="date"
                        value={leaveEnd}
                        onChange={(e) => setLeaveEnd(e.target.value)}
                        className="h-10 w-full rounded-xl border border-gray-200 px-3"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-gray-700">Reason *</label>
                    <input
                      required
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      placeholder="Family function / medical leave"
                      className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                    />
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 font-semibold text-gray-700">
                    <input
                      type="checkbox"
                      checked={leavePaid}
                      onChange={(e) => setLeavePaid(e.target.checked)}
                      className="accent-[#d92323]"
                    />
                    Paid leave (no salary deduction)
                  </label>
                  <button
                    type="submit"
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#d92323] font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                  >
                    Save &amp; Sync Attendance
                  </button>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Mark Attendance Modal */}
      {attModalMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Mark attendance for ${attModalMember.name}`}
          onClick={() => setAttModalMember(null)}
        >
          <form
            onSubmit={handleMarkAttendance}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">
                Mark Attendance · {attModalMember.name}
              </h2>
              <button
                type="button"
                onClick={() => setAttModalMember(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Date *</label>
                <input
                  required
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Status *</label>
                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-semibold"
                >
                  {Object.entries(ATT_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Check In</label>
                <input
                  type="time"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Check Out</label>
                <input
                  type="time"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-gray-700">Notes</label>
              <input
                value={attNotes}
                onChange={(e) => setAttNotes(e.target.value)}
                placeholder="Shift notes..."
                className="h-10 w-full rounded-xl border border-gray-200 px-3"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAttModalMember(null)}
                className="h-9 rounded-xl border border-gray-200 px-4 font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-xl bg-[#d92323] px-5 font-bold text-white cursor-pointer"
              >
                Save Attendance
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
