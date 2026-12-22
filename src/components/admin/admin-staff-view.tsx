"use client";

import * as React from "react";
import { Edit3, UserPlus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { isTopLevelAdminRole, type StaffRole } from "@/modules/rbac/guards";
import type { AdminStaffMemberDTO } from "@/modules/staff/service";
import { formatMoney } from "@/modules/tenancy/currency";

const ROLE_LABELS: Record<StaffRole, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  staff: "Staff / Desk",
  kitchen: "Kitchen",
  cashier: "Cashier",
  delivery_partner: "Delivery Partner",
};

export function AdminStaffView({
  initialStaff,
  actorRole,
  currency = "INR",
  countryCode = "IN",
}: {
  initialStaff: AdminStaffMemberDTO[];
  actorRole: StaffRole;
  currency?: string;
  countryCode?: string;
}) {
  const { toast } = useToast();
  const [staff, setStaff] = React.useState<AdminStaffMemberDTO[]>(initialStaff);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingMember, setEditingMember] = React.useState<AdminStaffMemberDTO | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<StaffRole>("kitchen");
  const [employeeCode, setEmployeeCode] = React.useState("");
  const [designation, setDesignation] = React.useState("");
  const [monthlySalaryMajor, setMonthlySalaryMajor] = React.useState("25000");
  const [workingDaysPerMonth, setWorkingDaysPerMonth] = React.useState("26");
  const [employmentStatus, setEmploymentStatus] = React.useState<
    "active" | "on_leave" | "inactive" | "terminated"
  >("active");

  const reload = async () => {
    const res = await fetch("/api/v1/admin/staff", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setStaff(data.staff ?? []);
    }
  };

  React.useEffect(() => {
    if (!modalOpen && !editingMember) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setModalOpen(false);
        setEditingMember(null);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, editingMember]);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          password,
          role,
          employeeCode: employeeCode.trim() || undefined,
          designation: designation.trim() || undefined,
          monthlySalaryMinor: Math.round((Number(monthlySalaryMajor) || 0) * 100),
          workingDaysPerMonth: Number(workingDaysPerMonth) || 26,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Could not add staff", description: data.error, tone: "error" });
        return;
      }
      await reload();
      setModalOpen(false);
      setName("");
      setEmail("");
      setPhone("");
      setPassword("");
      setEmployeeCode("");
      setDesignation("");
      toast({ title: `Added ${data.member.name}`, tone: "success" });
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (m: AdminStaffMemberDTO) => {
    setEditingMember(m);
    setName(m.name);
    setPhone(m.phone ?? "");
    setRole(m.role);
    setDesignation(m.hrProfile?.designation ?? "");
    setMonthlySalaryMajor(
      m.hrProfile ? String(Math.round(m.hrProfile.monthlySalaryMinor / 100)) : "0"
    );
    setWorkingDaysPerMonth(String(m.hrProfile?.workingDaysPerMonth ?? 26));
    setEmploymentStatus(
      (m.hrProfile?.employmentStatus as "active" | "on_leave" | "inactive" | "terminated") ??
        "active"
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/admin/staff/${editingMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
          role,
          designation: designation.trim() || undefined,
          monthlySalaryMinor: Math.round((Number(monthlySalaryMajor) || 0) * 100),
          workingDaysPerMonth: Number(workingDaysPerMonth) || 26,
          employmentStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Update blocked", description: data.error, tone: "error" });
        return;
      }
      setStaff((prev) => prev.map((m) => (m.id === editingMember.id ? data.member : m)));
      setEditingMember(null);
      toast({ title: `Updated ${data.member.name}`, tone: "success" });
    } finally {
      setSaving(false);
    }
  };

  const updateMember = async (
    memberId: string,
    patch: { role?: StaffRole; isActive?: boolean }
  ) => {
    const res = await fetch(`/api/v1/admin/staff/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Update blocked", description: data.error, tone: "error" });
      return;
    }
    setStaff((prev) => prev.map((m) => (m.id === memberId ? data.member : m)));
    toast({ title: `Updated ${data.member.name}`, tone: "success" });
  };

  const isTopAdmin = isTopLevelAdminRole(actorRole);
  const canManage = isTopAdmin || actorRole === "manager";
  const assignableRoles: StaffRole[] = isTopAdmin
    ? ["owner", "admin", "manager", "staff", "kitchen", "cashier", "delivery_partner"]
    : ["staff", "kitchen", "cashier", "delivery_partner"];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Team, HR Profiles &amp; RBAC ({staff.length})
          </h2>
          <p className="text-xs text-gray-500">
            Manage operational roles, delivery partners, designations, and monthly payroll bases.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setName("");
              setEmail("");
              setPhone("");
              setPassword("");
              setRole("kitchen");
              setEmployeeCode("");
              setDesignation("");
              setMonthlySalaryMajor("25000");
              setWorkingDaysPerMonth("26");
              setModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Staff Member
          </button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  <th className="px-5 py-3">Staff &amp; HR ID</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3 text-right">Monthly Salary</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {staff.map((m) => (
                  <tr key={m.id} className="hover:bg-gray-50">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-gray-900">{m.name}</p>
                      <p className="text-[11px] text-gray-500">
                        <span className="font-mono">{m.hrProfile?.employeeCode ?? "—"}</span>
                        {m.hrProfile?.designation ? ` · ${m.hrProfile.designation}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-gray-600">
                      <p>{m.email}</p>
                      {m.phone && <p className="text-[11px] text-gray-400">{m.phone}</p>}
                    </td>
                    <td className="px-4 py-3.5">
                      {canManage && (isTopAdmin || !isTopLevelAdminRole(m.role) && m.role !== "manager") ? (
                        <select
                          value={m.role}
                          onChange={(e) =>
                            updateMember(m.id, { role: e.target.value as StaffRole })
                          }
                          aria-label={`Role for ${m.name}`}
                          className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-xs font-semibold"
                        >
                          {assignableRoles.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge variant="neutral">{ROLE_LABELS[m.role] ?? m.role}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums font-mono font-bold text-gray-900">
                      {m.hrProfile
                        ? formatMoney(m.hrProfile.monthlySalaryMinor, currency, countryCode)
                        : "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={m.isActive ? "success" : "neutral"}>
                        {m.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canManage && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            aria-label={`Edit HR profile for ${m.name}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 px-2.5 text-[11px] font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" aria-hidden="true" />
                            HR
                          </button>
                          <button
                            type="button"
                            onClick={() => updateMember(m.id, { isActive: !m.isActive })}
                            className="h-8 rounded-lg border border-gray-200 px-3 text-[11px] font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
                          >
                            {m.isActive ? "Deactivate" : "Reactivate"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add staff member"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleAddStaff}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">Add Staff Member</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Full Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Employee Code</label>
                <input
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  placeholder="EMP-006"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Email *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Role *</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as StaffRole)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-semibold"
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Temp Password *</label>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Designation</label>
                <input
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Line Chef"
                  className="h-9 w-full rounded-xl border border-gray-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Salary ({currency})</label>
                <input
                  type="number"
                  min="0"
                  value={monthlySalaryMajor}
                  onChange={(e) => setMonthlySalaryMajor(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Work Days/Mo</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={workingDaysPerMonth}
                  onChange={(e) => setWorkingDaysPerMonth(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 rounded-xl border border-gray-200 px-4 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 rounded-xl bg-[#d92323] px-5 font-bold text-white cursor-pointer"
              >
                {saving ? "Adding..." : "Create Staff Account"}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit HR profile for ${editingMember.name}`}
          onClick={() => setEditingMember(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">
                Edit HR Profile · {editingMember.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Designation</label>
                <input
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Employment Status</label>
                <select
                  value={employmentStatus}
                  onChange={(e) =>
                    setEmploymentStatus(
                      e.target.value as "active" | "on_leave" | "inactive" | "terminated"
                    )
                  }
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-semibold"
                >
                  <option value="active">Active</option>
                  <option value="on_leave">On Leave</option>
                  <option value="inactive">Inactive</option>
                  <option value="terminated">Terminated</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">
                  Monthly Salary ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={monthlySalaryMajor}
                  onChange={(e) => setMonthlySalaryMajor(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Work Days / Month</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={workingDaysPerMonth}
                  onChange={(e) => setWorkingDaysPerMonth(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="h-9 rounded-xl border border-gray-200 px-4 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 rounded-xl bg-[#d92323] px-5 font-bold text-white cursor-pointer"
              >
                {saving ? "Saving..." : "Save Profile"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
