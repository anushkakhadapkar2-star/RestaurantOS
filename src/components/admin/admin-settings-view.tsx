"use client";

import * as React from "react";
import { Check, Copy, CreditCard, Save, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import type { PublicStorefrontDTO } from "@/modules/catalog/service";
import type { AdminPaymentGatewayDTO } from "@/modules/payments/service";

export function AdminSettingsView({
  initialData,
  initialPaymentGateway,
  canWriteGeneral,
}: {
  initialData: PublicStorefrontDTO;
  initialPaymentGateway: AdminPaymentGatewayDTO;
  canWriteGeneral: boolean;
}) {
  const { toast } = useToast();
  const { restaurant, settings } = initialData;

  const [name, setName] = React.useState(restaurant.name);
  const [phone, setPhone] = React.useState(restaurant.phone ?? "");
  const [addressLine1, setAddressLine1] = React.useState(restaurant.addressLine1 ?? "");
  const [city, setCity] = React.useState(restaurant.city ?? "");
  const [description, setDescription] = React.useState(restaurant.description ?? "");

  const [acceptingOrders, setAcceptingOrders] = React.useState(settings.acceptingOrders);
  const [kitchenBusyMode, setKitchenBusyMode] = React.useState(settings.kitchenBusyMode);
  const [autoAcceptOrders, setAutoAcceptOrders] = React.useState(settings.autoAcceptOrders);
  const [allowGuestCheckout, setAllowGuestCheckout] = React.useState(settings.allowGuestCheckout);
  const [taxPct, setTaxPct] = React.useState(String(settings.taxRateBps / 100));
  const [deliveryFeeMajor, setDeliveryFeeMajor] = React.useState(
    String(settings.deliveryFeeMinor / 100)
  );
  const [minDeliveryMajor, setMinDeliveryMajor] = React.useState(
    String(settings.minDeliveryOrderMinor / 100)
  );
  const [prepMinutes, setPrepMinutes] = React.useState(String(settings.estimatedPrepMinutes));
  const [saving, setSaving] = React.useState(false);

  const [gateway, setGateway] = React.useState<AdminPaymentGatewayDTO>(initialPaymentGateway);
  const [gwEnabled, setGwEnabled] = React.useState(initialPaymentGateway.isEnabled);
  const [gwKeyId, setGwKeyId] = React.useState(initialPaymentGateway.keyIdPublic ?? "");
  const [gwKeySecret, setGwKeySecret] = React.useState("");
  const [gwWebhookSecret, setGwWebhookSecret] = React.useState("");
  const [savingGateway, setSavingGateway] = React.useState(false);
  const [copiedWebhook, setCopiedWebhook] = React.useState(false);

  const handleSaveGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGateway(true);
    try {
      const res = await fetch("/api/v1/admin/settings/payments", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isEnabled: gwEnabled,
          keyIdPublic: gwKeyId.trim() || null,
          apiSecret: gwKeySecret.trim() || undefined,
          webhookSecret: gwWebhookSecret.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Gateway save failed", description: data.error, tone: "error" });
        return;
      }
      setGateway(data.gateway);
      setGwEnabled(data.gateway.isEnabled);
      setGwKeyId(data.gateway.keyIdPublic ?? "");
      setGwKeySecret("");
      setGwWebhookSecret("");
      toast({
        title: data.gateway.isEnabled
          ? `Online & Credit Card payments enabled (${data.gateway.mode.toUpperCase()})`
          : "Online payment gateway disabled",
        tone: "success",
      });
    } finally {
      setSavingGateway(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant: {
            name: name.trim(),
            phone: phone.trim() || null,
            addressLine1: addressLine1.trim() || null,
            city: city.trim() || null,
            description: description.trim() || null,
          },
          settings: {
            acceptingOrders,
            kitchenBusyMode,
            autoAcceptOrders,
            allowGuestCheckout,
            taxRateBps: Math.round((Number(taxPct) || 0) * 100),
            deliveryFeeMinor: Math.round((Number(deliveryFeeMajor) || 0) * 100),
            minDeliveryOrderMinor: Math.round((Number(minDeliveryMajor) || 0) * 100),
            estimatedPrepMinutes: Number(prepMinutes) || 20,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Save failed", description: data.error, tone: "error" });
        return;
      }
      toast({ title: "Settings updated", tone: "success" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
    <form onSubmit={handleSave} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Restaurant Identity</CardTitle>
            <CardDescription>Displayed across the customer website and receipts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-bold text-gray-700">Restaurant Name</label>
              <input
                disabled={!canWriteGeneral}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm disabled:bg-gray-50"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Phone</label>
                <input
                  disabled={!canWriteGeneral}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm disabled:bg-gray-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">City</label>
                <input
                  disabled={!canWriteGeneral}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm disabled:bg-gray-50"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-gray-700">Address</label>
              <input
                disabled={!canWriteGeneral}
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-gray-700">Description</label>
              <textarea
                rows={3}
                disabled={!canWriteGeneral}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-gray-200 p-3 text-xs disabled:bg-gray-50"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Operations, Taxes &amp; Delivery Rules</CardTitle>
            <CardDescription>
              Regional currency: {restaurant.currency} · Timezone: {restaurant.timezone}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">GST / Tax (%)</label>
                <input
                  type="number"
                  step="0.5"
                  disabled={!canWriteGeneral}
                  value={taxPct}
                  onChange={(e) => setTaxPct(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm disabled:bg-gray-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Prep Time (mins)</label>
                <input
                  type="number"
                  min="5"
                  disabled={!canWriteGeneral}
                  value={prepMinutes}
                  onChange={(e) => setPrepMinutes(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm disabled:bg-gray-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">
                  Delivery Fee ({restaurant.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={!canWriteGeneral}
                  value={deliveryFeeMajor}
                  onChange={(e) => setDeliveryFeeMajor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm disabled:bg-gray-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">
                  Min Delivery ({restaurant.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={!canWriteGeneral}
                  value={minDeliveryMajor}
                  onChange={(e) => setMinDeliveryMajor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm disabled:bg-gray-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-2">
              {[
                {
                  checked: acceptingOrders,
                  setter: setAcceptingOrders,
                  label: "Accepting Customer Orders",
                },
                {
                  checked: kitchenBusyMode,
                  setter: setKitchenBusyMode,
                  label: "Kitchen Busy Mode (+ETA)",
                },
                {
                  checked: autoAcceptOrders,
                  setter: setAutoAcceptOrders,
                  label: "Auto-Confirm Incoming Orders",
                },
                {
                  checked: allowGuestCheckout,
                  setter: setAllowGuestCheckout,
                  label: "Allow Guest Checkout",
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 p-3 font-semibold text-gray-800"
                >
                  <input
                    type="checkbox"
                    disabled={!canWriteGeneral}
                    checked={item.checked}
                    onChange={(e) => item.setter(e.target.checked)}
                    className="accent-[#d92323]"
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {canWriteGeneral && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#d92323] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#b91c1c] cursor-pointer"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving Settings..." : "Save Settings"}
          </button>
        </div>
      )}
    </form>

    <form onSubmit={handleSaveGateway}>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <CreditCard className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <CardTitle>Online Mode &amp; Credit Card Gateway (Razorpay)</CardTitle>
                <CardDescription>
                  Accept real Credit Cards, Debit Cards, UPI, and NetBanking via Razorpay Checkout. Secrets are encrypted at rest with AES-256-GCM.
                </CardDescription>
              </div>
            </div>
            <Badge
              variant={
                gateway.mode === "live"
                  ? "success"
                  : gateway.mode === "test"
                    ? "info"
                    : "neutral"
              }
            >
              {gateway.mode === "live"
                ? "Live Mode Active"
                : gateway.mode === "test"
                  ? "Test Mode Active"
                  : "Not Configured"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
            <div>
              <p className="text-sm font-bold text-gray-900">
                Enable Online Mode &amp; Credit Card Checkout
              </p>
              <p className="text-[11px] text-gray-500">
                Activates Credit/Debit Card, UPI, and NetBanking on the customer checkout page.
              </p>
            </div>
            <input
              type="checkbox"
              disabled={!canWriteGeneral}
              checked={gwEnabled}
              onChange={(e) => setGwEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#d92323]"
            />
          </label>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block font-bold text-gray-700">
                Razorpay Key ID {gwEnabled ? "*" : ""}
              </label>
              <input
                disabled={!canWriteGeneral}
                spellCheck={false}
                autoComplete="off"
                value={gwKeyId}
                onChange={(e) => setGwKeyId(e.target.value)}
                placeholder="rzp_test_... or rzp_live_..."
                className="h-10 w-full rounded-xl border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30 disabled:bg-gray-50"
              />
            </div>

            <div>
              <label className="mb-1 block font-bold text-gray-700">
                Razorpay Key Secret {gwEnabled && !gateway.hasApiSecret ? "*" : ""}
              </label>
              <input
                type="password"
                disabled={!canWriteGeneral}
                autoComplete="new-password"
                value={gwKeySecret}
                onChange={(e) => setGwKeySecret(e.target.value)}
                placeholder={
                  gateway.hasApiSecret
                    ? "Saved encrypted (leave blank to keep)"
                    : "Enter Razorpay Key Secret"
                }
                className="h-10 w-full rounded-xl border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30 disabled:bg-gray-50"
              />
            </div>

            <div>
              <label className="mb-1 block font-bold text-gray-700">
                Webhook Secret (Optional)
              </label>
              <input
                type="password"
                disabled={!canWriteGeneral}
                autoComplete="new-password"
                value={gwWebhookSecret}
                onChange={(e) => setGwWebhookSecret(e.target.value)}
                placeholder={
                  gateway.hasWebhookSecret
                    ? "Saved encrypted (leave blank to keep)"
                    : "Razorpay webhook signing secret"
                }
                className="h-10 w-full rounded-xl border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30 disabled:bg-gray-50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-bold text-gray-700">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Razorpay Webhook Endpoint
              </p>
              <p className="truncate font-mono text-[11px] text-gray-500">
                /api/v1/webhooks/payments/razorpay/{restaurant.id}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const path = `/api/v1/webhooks/payments/razorpay/${restaurant.id}`;
                const full =
                  typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
                navigator.clipboard?.writeText(full).catch(() => {});
                setCopiedWebhook(true);
                setTimeout(() => setCopiedWebhook(false), 2000);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-[11px] font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
            >
              {copiedWebhook ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy URL
                </>
              )}
            </button>
          </div>

          {canWriteGeneral && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingGateway}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-gray-900 px-5 text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {savingGateway ? "Saving Gateway..." : "Save Gateway Settings"}
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </form>
    </div>
  );
}
