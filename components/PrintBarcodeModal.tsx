"use client"

import React, { useState, useMemo } from "react"
import QRCode from "qrcode"
import {
  X,
  Printer,
  Search,
  CheckSquare,
  Square,
  Check,
  MapPin,
  Filter,
  Globe,
  Link2,
  ExternalLink,
} from "lucide-react"
import {
  FixAssetItem,
  InventoryItem,
  getInventoryPemilik,
  getFixAssetPemilik,
  PRODUCTION_DOMAIN,
  buildScanQrUrl,
  User,
  getDivisiCompanyImage,
  extractItemDivisi,
  getCachedDivisiImages,
  fetchDivisiImages,
} from "@/lib/api"

/**
 * Generates a full, complete ISO/IEC 18004 QR Code matrix using the standard QRCode engine.
 * Automatically adapts to any string length (Version 1 to 40) with Level M error correction
 * and standard quiet-zone margin so that scanners and camera apps can read the complete data without truncation.
 */
function generateQrMatrix(text: string): { matrix: boolean[][]; size: number } {
  try {
    const cleanText = (text || "-").trim() || "-"
    const qr = QRCode.create(cleanText, { errorCorrectionLevel: "M" })
    const rawSize = qr.modules.size
    const margin = 1
    const fullSize = rawSize + margin * 2
    const rows: boolean[][] = []
    for (let r = 0; r < fullSize; r++) {
      const row: boolean[] = []
      for (let c = 0; c < fullSize; c++) {
        if (
          r < margin ||
          r >= rawSize + margin ||
          c < margin ||
          c >= rawSize + margin
        ) {
          row.push(false)
        } else {
          row.push(Boolean(qr.modules.get(r - margin, c - margin)))
        }
      }
      rows.push(row)
    }
    return { matrix: rows, size: fullSize }
  } catch (err) {
    console.error("Failed to generate QR Code matrix:", err)
    return { matrix: [], size: 21 }
  }
}

export const QrCodeSvg: React.FC<{ value: string; className?: string }> = ({
  value,
  className = "w-28 h-28",
}) => {
  const { matrix, size } = useMemo(
    () => generateQrMatrix(value || "-"),
    [value]
  )

  if (!matrix.length) return null

  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width={size} height={size} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((cell, c) =>
          cell ? (
            <rect
              key={`${r}-${c}`}
              x={c}
              y={r}
              width={1}
              height={1}
              fill="#000000"
            />
          ) : null
        )
      )}
    </svg>
  )
}

interface PrintBarcodeModalProps {
  type: "fixAsset" | "inventory"
  fixAssets: FixAssetItem[]
  inventory: InventoryItem[]
  initialSelectedIds?: number[]
  currentUser?: User | null
  activeDivisi?: string
  onClose: () => void
}

export const PrintBarcodeModal: React.FC<PrintBarcodeModalProps> = ({
  type,
  fixAssets,
  inventory,
  initialSelectedIds,
  currentUser,
  activeDivisi,
  onClose,
}) => {
  const isFix = type === "fixAsset"
  const items = isFix ? fixAssets : inventory
  const hasInitialSelection = Boolean(
    initialSelectedIds && initialSelectedIds.length > 0
  )

  // If user checked specific items in the table, use those; otherwise select all by default
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() =>
    hasInitialSelection
      ? new Set(initialSelectedIds)
      : new Set(items.map((it) => it.id))
  )

  // When opened with table selection, adjust view to show only the selected items
  const [showOnlySelected, setShowOnlySelected] =
    useState<boolean>(hasInitialSelection)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedLocation, setSelectedLocation] = useState("SEMUA")

  const [, setDivisiImages] = useState<Record<string, string>>(() =>
    getCachedDivisiImages()
  )

  React.useEffect(() => {
    setDivisiImages(getCachedDivisiImages())
    fetchDivisiImages().then((imgs) => {
      if (imgs && typeof imgs === "object") {
        setDivisiImages((prev) => ({ ...prev, ...imgs }))
      }
    })

    const handleUpdate = () => {
      setDivisiImages(getCachedDivisiImages())
    }
    window.addEventListener("dpsa_divisi_images_updated", handleUpdate)
    return () =>
      window.removeEventListener("dpsa_divisi_images_updated", handleUpdate)
  }, [])

  // Domain selection for QR Code scan link
  const currentOrigin =
    typeof window !== "undefined" && window.location.origin
      ? window.location.origin
      : "http://localhost:3000"
  const [domainMode, setDomainMode] = useState<
    "current" | "production" | "custom" | "codeOnly"
  >(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("dpsa_barcode_domain_mode")
      if (
        saved === "current" ||
        saved === "production" ||
        saved === "custom" ||
        saved === "codeOnly"
      )
        return saved as any
    }
    return "production"
  })
  const [customDomainInput, setCustomDomainInput] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("dpsa_barcode_custom_domain") || ""
    }
    return ""
  })

  const effectiveBaseDomain =
    domainMode === "production"
      ? PRODUCTION_DOMAIN
      : domainMode === "custom" && customDomainInput.trim()
        ? customDomainInput.trim()
        : currentOrigin

  const handleDomainModeChange = (
    mode: "current" | "production" | "custom" | "codeOnly"
  ) => {
    setDomainMode(mode)
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("dpsa_barcode_domain_mode", mode)
      } catch {}
    }
  }

  const getQrValueForItem = (itemCode: string) => {
    if (domainMode === "codeOnly") {
      return itemCode
    }
    return buildScanQrUrl(itemCode, effectiveBaseDomain)
  }

  const handleCustomDomainChange = (val: string) => {
    setCustomDomainInput(val)
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("dpsa_barcode_custom_domain", val)
      } catch {}
    }
  }

  const getItemCode = (it: FixAssetItem | InventoryItem) =>
    isFix
      ? (it as FixAssetItem).kodeAktiva
      : (it as InventoryItem).kodeBarang || (it as InventoryItem).kodeBarcode

  const getItemName = (it: FixAssetItem | InventoryItem) =>
    isFix
      ? (it as FixAssetItem).namaAktivaTetap
      : (it as InventoryItem).namaBarang

  const getItemLoc = (it: FixAssetItem | InventoryItem) => {
    if (isFix) return (it as FixAssetItem).lokasi || "-"
    const inv = it as InventoryItem
    if (inv.ruangan && inv.ruangan !== "-") return inv.ruangan
    return inv.keterangan || "-"
  }

  const locations = useMemo(() => {
    const set = new Set<string>()
    items.forEach((it) => {
      const loc = getItemLoc(it).trim()
      if (loc && loc !== "-") set.add(loc)
    })
    return ["SEMUA", ...Array.from(set)]
  }, [items, isFix])

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (showOnlySelected && !selectedIds.has(it.id)) {
        return false
      }

      const code = (getItemCode(it) || "").toLowerCase()
      const name = (getItemName(it) || "").toLowerCase()
      const loc = getItemLoc(it)

      if (selectedLocation !== "SEMUA" && loc !== selectedLocation) {
        return false
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        return (
          code.includes(q) || name.includes(q) || loc.toLowerCase().includes(q)
        )
      }

      return true
    })
  }, [
    items,
    searchTerm,
    selectedLocation,
    isFix,
    showOnlySelected,
    selectedIds,
  ])

  const toggleItem = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      filteredItems.forEach((it) => next.add(it.id))
      return next
    })
  }

  const handleClearSelection = () => {
    setSelectedIds(new Set())
    setShowOnlySelected(false)
  }

  const selectedCount = items.filter((it) => selectedIds.has(it.id)).length
  const allFilteredSelected =
    filteredItems.length > 0 &&
    filteredItems.every((it) => selectedIds.has(it.id))

  const handlePrint = () => {
    if (selectedCount === 0) return
    window.print()
  }

  return (
    <div className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="print-modal-root flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Cetak QR Code / Barcode {isFix ? "Fix Asset" : "Inventory"}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {showOnlySelected ? (
                <>
                  Menampilkan{" "}
                  <strong className="text-emerald-700">{selectedCount}</strong>{" "}
                  barcode hasil seleksi dari tabel (siap cetak)
                </>
              ) : (
                <>
                  Klik pada kartu di bawah untuk memilih QR Code yang ingin
                  dicetak ({" "}
                  <strong className="text-slate-900">{selectedCount}</strong>{" "}
                  dari{" "}
                  <strong className="text-slate-900">{items.length}</strong>{" "}
                  dipilih )
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedCount === 0}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${
                isFix
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              <Printer className="h-4 w-4" />
              <span>Cetak Terpilih ({selectedCount})</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Filter & Selection Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {/* Search Input */}
            <div className="relative max-w-xs min-w-[200px] flex-1">
              <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Cari kode atau nama barang..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 focus:outline-none"
              />
            </div>

            {/* Room / Location Filter */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs transition-all focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/20 hover:border-slate-300">
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              <span className="text-slate-500">Lokasi:</span>
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="select-compact cursor-pointer bg-transparent font-bold text-slate-800 focus:outline-none"
              >
                {locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            {/* QR Code Format / Domain Target Selector */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs transition-all hover:border-slate-300">
              <Globe className="h-3.5 w-3.5 text-blue-600" />
              <span className="font-medium text-slate-500">Format Scan:</span>
              <select
                value={domainMode}
                onChange={(e) => handleDomainModeChange(e.target.value as any)}
                className="select-compact cursor-pointer bg-transparent font-bold text-slate-800 focus:outline-none"
                title="Pilih format isi barcode saat discan"
              >
                <option value="production">
                  URL Web Produksi (Kamera HP langsung buka detail)
                </option>
                <option value="codeOnly">
                  Hanya Kode Barang (Cocok untuk Barcode Scanner Gun)
                </option>
                <option value="current">
                  URL Web Lokal ({currentOrigin.replace(/^https?:\/\//, "")})
                </option>
                <option value="custom">URL Kustom Domain...</option>
              </select>
            </div>

            {domainMode === "custom" && (
              <input
                type="text"
                placeholder="https://assetinventory.dharmaputrainterior.co.id"
                value={customDomainInput}
                onChange={(e) => handleCustomDomainChange(e.target.value)}
                className="w-56 rounded-xl border border-blue-300 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 focus:outline-none"
              />
            )}

            {/* Toggle Show Only Selected vs Show All */}
            <button
              type="button"
              onClick={() => setShowOnlySelected((prev) => !prev)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                showOnlySelected
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              <span>
                {showOnlySelected
                  ? `Tampilkan Semua Barang (${items.length})`
                  : `Hanya yang Diseleksi (${selectedCount})`}
              </span>
            </button>
          </div>

          {/* Select All / Clear Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowOnlySelected(false)
                handleSelectAllFiltered()
              }}
              disabled={allFilteredSelected && !showOnlySelected}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:pointer-events-none disabled:opacity-40"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>Pilih Semua</span>
            </button>

            <button
              type="button"
              onClick={handleClearSelection}
              disabled={selectedCount === 0}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200 disabled:pointer-events-none disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5" />
              <span>Batal Pilih Semua</span>
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div
          id="printable-barcode-area"
          className="flex-1 overflow-y-auto bg-slate-100 p-6 print:bg-white print:p-0"
        >
          {filteredItems.length === 0 ? (
            <div className="no-print py-12 text-center text-xs text-slate-400">
              Tidak ada data barcode yang ditampilkan. Klik{" "}
              <strong>Tampilkan Semua Barang</strong> untuk memilih barang.
            </div>
          ) : (
            <div className="flex flex-wrap gap-4 justify-start print-barcode-grid">
              {items.map((it) => {
                const isSelected = selectedIds.has(it.id)
                const isVisibleInFilter = filteredItems.some(
                  (f) => f.id === it.id
                )
                const code = getItemCode(it)

                // Hide on screen if filtered out; hide on print if NOT selected
                if (!isVisibleInFilter && !isSelected) return null

                // Determine owner / allocation theme & display title from actual pemilik (supports PT / CV / custom names)
                const rawOwnerName = isFix
                  ? getFixAssetPemilik(it as FixAssetItem)
                  : getInventoryPemilik(it as InventoryItem)
                const ownerLabel = (rawOwnerName || "DPSA").trim()
                const ownerUpper = ownerLabel.toUpperCase()
                const isBoyke =
                  ownerUpper.includes("BOYKE") || ownerUpper.includes("YBD")
                const isDpm = ownerUpper.includes("DPM")
                const isDpsa =
                  ownerUpper.includes("DPSA") ||
                  ownerUpper.includes("DHARMA PUTRA")

                const cardThemeClass = isBoyke
                  ? "bg-[#ffebd2] border-[#f5bb82]"
                  : isDpm
                    ? "bg-[#ffe4ef] border-[#f4a6c8]"
                    : isDpsa
                      ? "bg-[#dff0ff] border-[#93c5fd]"
                      : "bg-[#ede9fe] border-[#c4b5fd]"

                const displayOwnerTitle = ownerLabel || "DPSA"
                const isLongOwnerTitle = displayOwnerTitle.length > 18
                const ownerTitleSizeClass =
                  displayOwnerTitle.length > 24
                    ? "text-[7px] leading-[1.1] line-clamp-2"
                    : displayOwnerTitle.length > 18
                      ? "text-[8px] leading-[1.1] line-clamp-2"
                      : displayOwnerTitle.length > 10
                        ? "text-[9.5px] leading-tight truncate"
                        : "text-[11px] leading-none truncate"

                const qrSizeClass = isLongOwnerTitle
                  ? "w-[24.5mm] h-[24.5mm] block"
                  : "w-[26mm] h-[26mm] block"

                const codeTextSizeClass =
                  code.length > 34
                    ? "text-[6.5px] leading-tight break-all"
                    : code.length > 26
                    ? "text-[7.2px] leading-tight whitespace-nowrap"
                    : "text-[8px] leading-tight whitespace-nowrap";

                return (
                  <div
                    key={it.id}
                    onClick={() => toggleItem(it.id)}
                    className={`relative ${cardThemeClass} w-[5cm] h-[5cm] shrink-0 box-border px-[2.5mm] pt-[2.5mm] pb-[2mm] rounded-[14px] border-2 transition-all flex flex-col items-center justify-between text-center cursor-pointer select-none overflow-hidden print-label-card print-barcode-card-5cm ${
                      !isVisibleInFilter ? "hidden" : ""
                    } ${
                      isSelected
                        ? "ring-2 ring-slate-900/15 shadow-sm print:ring-0 print:shadow-none"
                        : "opacity-45 hover:opacity-80 no-print"
                    }`}
                  >
                    {/* Top-Left Logo (Shown for DPSA / DPM cards just like reference image) */}
                    {!isBoyke &&
                      (() => {
                        const itemDiv = extractItemDivisi(it as any)
                        const userDiv =
                          currentUser?.divisi &&
                          currentUser.divisi.toUpperCase() !== "ALL" &&
                          currentUser.divisi.toUpperCase() !== "SEMUA"
                            ? currentUser.divisi
                            : activeDivisi &&
                                activeDivisi.toUpperCase() !== "ALL" &&
                                activeDivisi.toUpperCase() !== "SEMUA"
                              ? activeDivisi
                              : itemDiv
                        const logoSrc =
                          getDivisiCompanyImage(userDiv) ||
                          getDivisiCompanyImage(itemDiv) ||
                          "/logo-dpsa.png"

                      return (
                        <div className="absolute top-[2.5mm] left-[2.5mm]">
                          <img
                            src={logoSrc}
                            alt="Logo"
                            className="w-[5.5mm] h-[5.5mm] object-contain"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = "/logo-dpsa.png";
                            }}
                          />
                        </div>
                      );
                    })()}

                    {/* Selection Indicator Badge (Hidden when printing) */}
                    <div className="absolute top-[2.5mm] right-[2.5mm] no-print">
                      <div
                        className={`w-[18px] h-[18px] rounded-md flex items-center justify-center border transition-colors ${
                          isSelected
                            ? isFix
                              ? "border-blue-600 bg-blue-600 text-white"
                              : "border-emerald-600 bg-emerald-600 text-white"
                            : "border-slate-300 bg-white/80 text-transparent"
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                    </div>

                    {/* Top Header: Owner Title & Category Subtitle */}
                    <div className="w-full px-[6.5mm] flex flex-col items-center justify-center shrink-0">
                      <h5
                        className={`font-extrabold text-slate-800 tracking-wide uppercase max-w-full ${ownerTitleSizeClass}`}
                      >
                        {displayOwnerTitle}
                      </h5>
                      <span className="text-[8.5px] font-medium text-slate-600 leading-tight mt-[0.5mm]">
                        {isFix ? "Fix Asset" : "Inventory"}
                      </span>
                    </div>

                    {/* Real QR Code inside White Rounded Card */}
                    <div className="p-[1.8mm] bg-white rounded-[10px] shadow-xs flex items-center justify-center shrink-0">
                      <QrCodeSvg value={getQrValueForItem(code)} className={qrSizeClass} />
                    </div>

                    {/* Bottom Asset Code */}
                    <div className="w-full flex flex-col items-center justify-center shrink-0">
                      <span className={`font-mono font-bold text-slate-800 tracking-tight max-w-full ${codeTextSizeClass}`}>
                        {code}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="no-print flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <span className="text-xs text-slate-500">
            Menampilkan <strong>{filteredItems.length}</strong> kartu di layar •{" "}
            <strong>{selectedCount}</strong> siap dicetak •{" "}
            <strong className="text-slate-700">Ukuran 5 × 5 cm (4 kolom)</strong>
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedCount === 0}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition-all disabled:pointer-events-none disabled:opacity-40 ${
                isFix
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Cetak ({selectedCount})</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
