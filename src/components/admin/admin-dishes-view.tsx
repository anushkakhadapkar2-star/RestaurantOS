"use client";

import * as React from "react";
import { Edit3, FolderPlus, Plus, Search, Sparkles, Trash2, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { DishImage } from "@/components/ui/dish-image";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { PublicCategoryDTO, PublicDishDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";

interface DishFormState {
  id?: string;
  name: string;
  categoryId: string;
  description: string;
  priceMajor: string;
  discountedPriceMajor: string;
  costPriceMajor: string;
  prepMinutes: string;
  spiceLevel: string;
  imageKey: string;
  isVeg: boolean;
  isFeatured: boolean;
  isAvailable: boolean;
  trackInventory: boolean;
  stockQuantity: string;
}

const PRESET_IMAGES = [
  { label: "Paneer Tikka", src: "/images/paneer-tikka.jpg" },
  { label: "Butter Chicken", src: "/images/butter-chicken.jpg" },
  { label: "Dum Biryani", src: "/images/dum-biryani.jpg" },
  { label: "Garlic Naan", src: "/images/garlic-naan.jpg" },
  { label: "Mango Lassi", src: "/images/mango-lassi.jpg" },
  { label: "Gulab Jamun", src: "/images/gulab-jamun.jpg" },
];

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  const intPart = cleaned.slice(0, dotIdx);
  const decPart = cleaned.slice(dotIdx + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${decPart}`;
}

function sanitizeIntegerInput(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function AdminDishesView({
  initialDishes,
  initialCategories,
  currency,
  countryCode,
}: {
  initialDishes: PublicDishDTO[];
  initialCategories: PublicCategoryDTO[];
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [dishes, setDishes] = React.useState<PublicDishDTO[]>(initialDishes);
  const [categories, setCategories] = React.useState<PublicCategoryDTO[]>(initialCategories);
  const [search, setSearch] = React.useState("");
  const [catFilter, setCatFilter] = React.useState("all");

  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [catModalOpen, setCatModalOpen] = React.useState(false);
  const [catSearch, setCatSearch] = React.useState("");
  const [addCatFormOpen, setAddCatFormOpen] = React.useState(false);
  const [newCatName, setNewCatName] = React.useState("");
  const [inlineCatOpen, setInlineCatOpen] = React.useState(false);
  const [inlineCatName, setInlineCatName] = React.useState("");
  const [catBusyId, setCatBusyId] = React.useState<string | null>(null);
  const [deletingDishId, setDeletingDishId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [aiWriting, setAiWriting] = React.useState(false);

  const handleAiWriteDescription = async () => {
    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) {
      toast({
        title: "Enter dish name first",
        description: "Type at least 2 characters so AI can write a matching description.",
        tone: "error",
      });
      return;
    }
    setAiWriting(true);
    try {
      const cat = categories.find((c) => c.id === form.categoryId);
      const res = await fetch("/api/v1/admin/ai/dish-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          categoryName: cat?.name,
          isVeg: form.isVeg,
          spiceLevel: form.spiceLevel,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: "AI description unavailable",
          description: data.error || "Could not generate description.",
          tone: "error",
        });
        return;
      }
      if (data.description) {
        setForm((prev) => ({ ...prev, description: data.description }));
        toast({ title: "AI description added", tone: "success" });
      }
    } catch {
      toast({ title: "Network error while generating description", tone: "error" });
    } finally {
      setAiWriting(false);
    }
  };
  const [uploading, setUploading] = React.useState(false);

  const [form, setForm] = React.useState<DishFormState>({
    name: "",
    categoryId: initialCategories[0]?.id ?? "",
    description: "",
    priceMajor: "299",
    discountedPriceMajor: "",
    costPriceMajor: "",
    prepMinutes: "15",
    spiceLevel: "2",
    imageKey: "/images/butter-chicken.jpg",
    isVeg: true,
    isFeatured: false,
    isAvailable: true,
    trackInventory: true,
    stockQuantity: "25",
  });

  React.useEffect(() => {
    if (!drawerOpen && !catModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setCatModalOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, catModalOpen]);

  const refreshDishes = React.useCallback(async () => {
    const res = await fetch("/api/v1/admin/dishes", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setDishes(data.dishes ?? []);
      setCategories(data.categories ?? []);
    }
  }, []);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return dishes.filter((d) => {
      if (catFilter !== "all" && d.categoryId !== catFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.categoryName.toLowerCase().includes(q)
      );
    });
  }, [dishes, catFilter, search]);

  const openCreate = (presetCategoryId?: string) => {
    const fallbackCategoryId =
      presetCategoryId ?? (catFilter !== "all" ? catFilter : categories[0]?.id ?? "");
    setInlineCatOpen(false);
    setInlineCatName("");
    setForm({
      name: "",
      categoryId: fallbackCategoryId,
      description: "",
      priceMajor: "",
      discountedPriceMajor: "",
      costPriceMajor: "",
      prepMinutes: "15",
      spiceLevel: "2",
      imageKey: "/images/butter-chicken.jpg",
      isVeg: true,
      isFeatured: false,
      isAvailable: true,
      trackInventory: true,
      stockQuantity: "25",
    });
    setDrawerOpen(true);
  };

  const openEdit = (dish: PublicDishDTO) => {
    setForm({
      id: dish.id,
      name: dish.name,
      categoryId: dish.categoryId,
      description: dish.description ?? "",
      priceMajor: (dish.priceMinor / 100).toFixed(2).replace(/\.00$/, ""),
      discountedPriceMajor:
        dish.discountedPriceMinor !== null
          ? (dish.discountedPriceMinor / 100).toFixed(2).replace(/\.00$/, "")
          : "",
      costPriceMajor:
        dish.costPriceMinor !== null
          ? (dish.costPriceMinor / 100).toFixed(2).replace(/\.00$/, "")
          : "",
      prepMinutes: String(dish.prepMinutes),
      spiceLevel: String(dish.spiceLevel),
      imageKey: dish.imageKey || dish.imageSrc,
      isVeg: dish.dietaryTags.includes("vegetarian"),
      isFeatured: dish.isFeatured,
      isAvailable: dish.isAvailable,
      trackInventory: dish.trackInventory,
      stockQuantity: String(dish.stockQuantity ?? 20),
    });
    setDrawerOpen(true);
  };

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/admin/uploads", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Image upload failed", description: data.error, tone: "error" });
        return;
      }
      setForm((prev) => ({ ...prev, imageKey: data.url }));
      toast({ title: "Image uploaded", tone: "success" });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.priceMajor.trim()) {
      toast({ title: "Enter dish price", tone: "error" });
      return;
    }
    const priceMinor = Math.round(Number(form.priceMajor) * 100);
    if (!Number.isFinite(priceMinor) || priceMinor < 0) {
      toast({ title: "Enter a valid price", tone: "error" });
      return;
    }

    setSaving(true);
    try {
      const discountedPriceMinor = form.discountedPriceMajor.trim()
        ? Math.round(Number(form.discountedPriceMajor) * 100)
        : null;
      const costPriceMinor = form.costPriceMajor.trim()
        ? Math.round(Number(form.costPriceMajor) * 100)
        : null;

      const payload = {
        name: form.name.trim(),
        categoryId: form.categoryId,
        description: form.description.trim() || null,
        priceMinor,
        discountedPriceMinor,
        costPriceMinor,
        prepMinutes: Number(form.prepMinutes) || 15,
        spiceLevel: Number(form.spiceLevel) || 0,
        imageKey: form.imageKey.trim() || null,
        dietaryTags: form.isVeg ? ["vegetarian"] : [],
        isFeatured: form.isFeatured,
        isAvailable: form.isAvailable,
        trackInventory: form.trackInventory,
        stockQuantity: form.trackInventory ? Number(form.stockQuantity) || 0 : undefined,
      };

      const res = await fetch(
        form.id ? `/api/v1/admin/dishes/${form.id}` : "/api/v1/admin/dishes",
        {
          method: form.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Could not save dish", description: data.error, tone: "error" });
        return;
      }

      await refreshDishes();
      setDrawerOpen(false);
      toast({
        title: form.id ? `Updated ${form.name}` : `Created ${form.name}`,
        tone: "success",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (dish: PublicDishDTO) => {
    const res = await fetch(`/api/v1/admin/dishes/${dish.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: !dish.isAvailable }),
    });
    if (res.ok) {
      await refreshDishes();
      toast({
        title: `${dish.name} marked ${!dish.isAvailable ? "Available" : "Unavailable"}`,
        tone: "info",
      });
    }
  };

  const handleDeleteDish = async (dish: PublicDishDTO) => {
    setDeletingDishId(dish.id);
    try {
      const res = await fetch(`/api/v1/admin/dishes/${dish.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({
          title: "Cannot remove dish",
          description: (data as { error?: string }).error,
          tone: "error",
        });
        return;
      }
      await refreshDishes();
      toast({ title: `Removed ${dish.name}`, tone: "info" });
    } finally {
      setDeletingDishId(null);
    }
  };

  const createCategoryByName = async (name: string): Promise<PublicCategoryDTO | null> => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    setCatBusyId("create");
    try {
      const res = await fetch("/api/v1/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Category failed", description: data.error, tone: "error" });
        return null;
      }
      await refreshDishes();
      toast({ title: `Category "${data.category.name}" created`, tone: "success" });
      return data.category as PublicCategoryDTO;
    } finally {
      setCatBusyId(null);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await createCategoryByName(newCatName);
    if (!created) return;
    setNewCatName("");
    setCatSearch("");
    setAddCatFormOpen(false);
  };

  const handleCreateCategoryInline = async () => {
    const created = await createCategoryByName(inlineCatName);
    if (!created) return;
    setForm((prev) => ({ ...prev, categoryId: created.id }));
    setInlineCatName("");
    setInlineCatOpen(false);
  };

  const handleToggleCategoryActive = async (cat: PublicCategoryDTO) => {
    setCatBusyId(cat.id);
    try {
      const res = await fetch(`/api/v1/admin/categories/${cat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Update failed", description: data.error, tone: "error" });
        return;
      }
      await refreshDishes();
      toast({
        title: `${cat.name} ${!cat.isActive ? "shown on storefront" : "hidden from storefront"}`,
        tone: "info",
      });
    } finally {
      setCatBusyId(null);
    }
  };

  const handleDeleteCategory = async (cat: PublicCategoryDTO) => {
    setCatBusyId(cat.id);
    try {
      const res = await fetch(`/api/v1/admin/categories/${cat.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Cannot remove category", description: data.error, tone: "error" });
        return;
      }
      if (catFilter === cat.id) {
        setCatFilter("all");
      }
      await refreshDishes();
      const removedDishes = Number(data.category?.deletedDishCount ?? 0);
      toast({
        title:
          removedDishes > 0
            ? `Removed "${cat.name}" and ${removedDishes} ${removedDishes === 1 ? "dish" : "dishes"}`
            : `Removed category "${cat.name}"`,
        tone: "info",
      });
    } finally {
      setCatBusyId(null);
    }
  };

  const filteredCategories = React.useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) => c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q)
    );
  }, [categories, catSearch]);

  const dishCountByCategory = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const dish of dishes) {
      map.set(dish.categoryId, (map.get(dish.categoryId) ?? 0) + 1);
    }
    return map;
  }, [dishes]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes..."
              className="h-9 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-xs focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
          </div>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter by category"
            className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700"
          >
            <option value="all">All Categories ({dishes.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCatSearch("");
              setAddCatFormOpen(false);
              setNewCatName("");
              setCatModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-800 hover:bg-gray-50 cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Manage Categories
          </button>
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Dish
          </button>
        </div>
      </div>

      {/* Dishes Grid */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-gray-500">
            No dishes found. Click &ldquo;Add Dish&rdquo; to create your first menu item.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((dish) => {
            const isVeg = dish.dietaryTags.includes("vegetarian");
            return (
              <Card key={dish.id} className="overflow-hidden border-gray-200">
                <div className="relative aspect-[4/3] w-full bg-gray-100">
                  <DishImage
                    src={dish.imageSrc}
                    alt={dish.name}
                    sizes="(max-width: 640px) 100vw, 25vw"
                    className={cn("object-cover", !dish.inStock && "opacity-50 grayscale")}
                  />
                  {dish.isFeatured && (
                    <span className="absolute left-3 top-3 rounded-full bg-[#ffbc0d] px-2.5 py-0.5 text-[10px] font-extrabold text-gray-950">
                      Featured
                    </span>
                  )}
                  <span
                    className={cn(
                      "absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded border bg-white",
                      isVeg ? "border-emerald-600" : "border-[#d92323]"
                    )}
                  >
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        isVeg ? "bg-emerald-600" : "bg-[#d92323]"
                      )}
                    />
                  </span>
                </div>

                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-gray-900">{dish.name}</h3>
                      <p className="text-xs text-gray-500">{dish.categoryName}</p>
                    </div>
                    <div className="text-right">
                      <span className="tabular-nums font-mono text-sm font-extrabold text-gray-900">
                        {formatMoney(dish.effectivePriceMinor, currency, countryCode)}
                      </span>
                      {dish.discountedPriceMinor !== null && dish.discountedPriceMinor < dish.priceMinor && (
                        <span className="block tabular-nums font-mono text-[11px] text-gray-400 line-through">
                          {formatMoney(dish.priceMinor, currency, countryCode)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500">
                      {dish.trackInventory
                        ? `Stock: ${dish.stockQuantity ?? 0}`
                        : "Untracked stock"}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleAvailability(dish)}
                      className="cursor-pointer"
                    >
                      <Badge variant={dish.inStock ? "success" : "danger"}>
                        {dish.inStock ? "Available" : "Unavailable"}
                      </Badge>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 border-t border-gray-100 pt-3">
                    <button
                      type="button"
                      onClick={() => openEdit(dish)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={deletingDishId === dish.id}
                      onClick={() => handleDeleteDish(dish)}
                      aria-label={`Delete ${dish.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Slide-over Dish Create/Edit Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-label={form.id ? "Edit Dish" : "Add Dish"}
          onClick={() => setDrawerOpen(false)}
        >
          <form
            onSubmit={handleSaveDish}
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h2 className="text-base font-extrabold text-gray-900">
                {form.id ? "Edit Dish" : "Add New Dish"}
              </h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close dish form"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-6 text-xs">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Dish Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Chicken Tikka Masala"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block font-bold text-gray-700">Category *</label>
                    <button
                      type="button"
                      onClick={() => setInlineCatOpen((v) => !v)}
                      className="text-[11px] font-bold text-[#d92323] hover:underline cursor-pointer"
                    >
                      {inlineCatOpen ? "Cancel" : "+ New Category"}
                    </button>
                  </div>
                  <select
                    required
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="h-10 w-full rounded-xl border border-gray-200 px-3 text-xs font-semibold"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {inlineCatOpen && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        value={inlineCatName}
                        onChange={(e) => setInlineCatName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleCreateCategoryInline();
                          }
                        }}
                        placeholder="Category name..."
                        aria-label="Inline new category name"
                        className="h-8 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-xs focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                      />
                      <button
                        type="button"
                        disabled={catBusyId === "create" || !inlineCatName.trim()}
                        onClick={handleCreateCategoryInline}
                        className="h-8 shrink-0 rounded-lg bg-[#d92323] px-2.5 text-[11px] font-bold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="mb-1 block font-bold text-gray-700">
                    Price ({currency}) *
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 299"
                    value={form.priceMajor}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        priceMajor: sanitizeDecimalInput(e.target.value),
                      }))
                    }
                    className="h-10 w-full rounded-xl border border-gray-200 bg-white px-3 font-mono text-sm text-gray-900 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-gray-700">
                    Offer Price ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.discountedPriceMajor}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        discountedPriceMajor: sanitizeDecimalInput(e.target.value),
                      }))
                    }
                    placeholder="Optional discount price"
                    className="h-9 w-full rounded-xl border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-gray-700">
                    Cost Price ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.costPriceMajor}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        costPriceMajor: sanitizeDecimalInput(e.target.value),
                      }))
                    }
                    placeholder="For profit analytics"
                    className="h-9 w-full rounded-xl border border-gray-200 bg-white px-3 font-mono text-xs text-gray-900 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block font-bold text-gray-700">Description</label>
                  <button
                    type="button"
                    disabled={aiWriting}
                    onClick={handleAiWriteDescription}
                    className="pressable inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {aiWriting ? "Writing..." : "AI Write"}
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Rich tomato gravy with charred tikka..."
                  className="w-full rounded-xl border border-gray-200 p-3 text-xs"
                />
              </div>

              {/* Dish Image Upload + Presets */}
              <div className="space-y-2 rounded-2xl border border-gray-200 bg-gray-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-gray-700">Dish Image</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-gray-800">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {uploading ? "Uploading..." : "Upload Photo"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFileUpload(f);
                      }}
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-white">
                    <DishImage
                      src={form.imageKey || "/images/butter-chicken.jpg"}
                      alt="Preview"
                      sizes="80px"
                      className="object-cover"
                    />
                  </div>
                  <input
                    value={form.imageKey}
                    onChange={(e) => setForm({ ...form, imageKey: e.target.value })}
                    placeholder="/images/butter-chicken.jpg"
                    className="h-9 flex-1 rounded-xl border border-gray-200 bg-white px-3 text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {PRESET_IMAGES.map((p) => (
                    <button
                      key={p.src}
                      type="button"
                      onClick={() => setForm({ ...form, imageKey: p.src })}
                      className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-[10px] font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-gray-700">Prep (mins)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.prepMinutes}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        prepMinutes: sanitizeIntegerInput(e.target.value),
                      }))
                    }
                    className="h-9 w-full rounded-xl border border-gray-200 bg-white px-3 text-gray-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-gray-700">Spice (0-5)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.spiceLevel}
                    onChange={(e) => {
                      const digits = sanitizeIntegerInput(e.target.value);
                      const clamped = digits ? String(Math.min(5, Number(digits.slice(-1)))) : "";
                      setForm((prev) => ({ ...prev, spiceLevel: clamped }));
                    }}
                    className="h-9 w-full rounded-xl border border-gray-200 bg-white px-3 text-gray-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-gray-700">Stock Qty</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!form.trackInventory}
                    value={form.stockQuantity}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        stockQuantity: sanitizeIntegerInput(e.target.value),
                      }))
                    }
                    className="h-9 w-full rounded-xl border border-gray-200 bg-white px-3 text-gray-900 disabled:bg-gray-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                {[
                  { key: "isVeg" as const, label: "Pure Vegetarian" },
                  { key: "isFeatured" as const, label: "Featured / Bestseller" },
                  { key: "isAvailable" as const, label: "Available to Order" },
                  { key: "trackInventory" as const, label: "Track Stock Inventory" },
                ].map((chk) => (
                  <label
                    key={chk.key}
                    className="flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 p-3 font-semibold text-gray-800"
                  >
                    <input
                      type="checkbox"
                      checked={form[chk.key]}
                      onChange={(e) => setForm({ ...form, [chk.key]: e.target.checked })}
                      className="accent-[#d92323]"
                    />
                    {chk.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-gray-200 bg-gray-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="h-10 rounded-xl border border-gray-200 bg-white px-4 text-xs font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-xl bg-[#d92323] px-5 text-xs font-bold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Saving..." : form.id ? "Save Changes" : "Create Dish"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Menu Categories Modal */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Manage Menu Categories"
          onClick={() => setCatModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-base font-extrabold text-gray-900">Manage Menu Categories</h2>
                <p className="text-xs text-gray-500">
                  Add, hide, or remove categories from the menu dropdown.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                aria-label="Close category manager"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50 px-6 py-3.5">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="Search categories..."
                  aria-label="Search categories"
                  className="h-9 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-8 text-xs focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                />
                {catSearch && (
                  <button
                    type="button"
                    onClick={() => setCatSearch("")}
                    aria-label="Clear category search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-expanded={addCatFormOpen}
                onClick={() => {
                  setAddCatFormOpen((v) => !v);
                }}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors cursor-pointer",
                  addCatFormOpen
                    ? "border border-gray-300 bg-white text-gray-800 hover:bg-gray-100"
                    : "bg-[#d92323] text-white hover:bg-[#b91c1c]"
                )}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Category
              </button>
            </div>

            {addCatFormOpen && (
              <form
                onSubmit={handleCreateCategory}
                className="border-b border-gray-200 bg-red-50/40 px-6 py-3.5 space-y-2"
              >
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  Add New Category
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    required
                    autoFocus
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Enter category name (e.g. Street Chaats)"
                    aria-label="New category name"
                    className="h-9 min-w-[180px] flex-1 rounded-xl border border-gray-200 bg-white px-3 text-xs focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                  />
                  <button
                    type="submit"
                    disabled={catBusyId === "create"}
                    className="inline-flex h-9 shrink-0 items-center rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
                  >
                    {catBusyId === "create" ? "Creating..." : "Create"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddCatFormOpen(false);
                      setNewCatName("");
                    }}
                    className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="overscroll-contain flex-1 divide-y divide-gray-100 overflow-y-auto px-6 py-2">
              {categories.length === 0 ? (
                <p className="py-8 text-center text-xs text-gray-500">
                  No categories yet. Click Add Category to create one.
                </p>
              ) : filteredCategories.length === 0 ? (
                <div className="py-8 text-center space-y-2.5">
                  <p className="text-xs font-semibold text-gray-700">
                    No categories matching &ldquo;{catSearch}&rdquo;
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCatSearch("")}
                      className="h-8 rounded-lg border border-gray-200 bg-white px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                      Clear search
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewCatName(catSearch.trim());
                        setAddCatFormOpen(true);
                      }}
                      className="h-8 rounded-lg bg-[#d92323] px-3 text-xs font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                    >
                      Add &ldquo;{catSearch.trim()}&rdquo;
                    </button>
                  </div>
                </div>
              ) : (
                filteredCategories.map((cat) => {
                  const dishCount = dishCountByCategory.get(cat.id) ?? 0;
                  const busy = catBusyId === cat.id;

                  return (
                    <div
                      key={cat.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-gray-900">
                            {cat.name}
                          </span>
                          {!cat.isActive && <Badge variant="neutral">Hidden</Badge>}
                        </div>
                        <p className="tabular-nums text-[11px] text-gray-500">
                          {dishCount} {dishCount === 1 ? "dish" : "dishes"}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setCatModalOpen(false);
                            openCreate(cat.id);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-[11px] font-bold text-gray-800 transition-colors hover:border-[#d92323]/40 hover:bg-red-50 hover:text-[#d92323] cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Add Dish
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleCategoryActive(cat)}
                          className={cn(
                            "h-8 rounded-lg border px-2.5 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50",
                            cat.isActive
                              ? "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          )}
                        >
                          {cat.isActive ? "Hide" : "Show"}
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteCategory(cat)}
                          aria-label={`Remove category ${cat.name}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 px-2.5 text-[11px] font-bold text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {busy ? "Removing..." : "Remove"}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end border-t border-gray-200 bg-gray-50 px-6 py-3">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="h-9 rounded-xl border border-gray-200 bg-white px-4 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
