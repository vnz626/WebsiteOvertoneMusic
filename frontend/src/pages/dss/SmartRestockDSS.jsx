import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  RefreshCw,
  Search,
  FileUp,
  Layers,
  ShoppingCart,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { formatDateTime, formatRupiah } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Modal from "../../components/ui/Modal";
import AhpImportModal from "./AhpImportModal";
import AhpRaterMatrixModal from "./AhpRaterMatrixModal";
import AhpAggregateModal from "./AhpAggregateModal";
import PageHeader from "../../components/ui/PageHeader";

export default function SmartRestockDSS() {
  const { role } = useAuth();
  const isManagerOrAdmin = ["super_admin", "manager", "admin"].includes(role);

  const [criteria, setCriteria] = useState([]);
  const [ahpMetrics, setAhpMetrics] = useState(null);
  const [restockParams, setRestockParams] = useState({
    lookback_days: 90,
    lead_time_days: 14,
    safety_stock_days: 7,
  });
  const [matrixDraft, setMatrixDraft] = useState({});
  const [aggregateOpen, setAggregateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [raters, setRaters] = useState([]);
  const [raterMatrix, setRaterMatrix] = useState(null);
  const [showRaterDetail, setShowRaterDetail] = useState(false);

  const [activeSession, setActiveSession] = useState(null);
  const [results, setResults] = useState([]);
  const [auditData, setAuditData] = useState(null);

  const [budgetInput, setBudgetInput] = useState(150000000);
  const [calculating, setCalculating] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [showAudit, setShowAudit] = useState(false);

  const [selectedVariantIds, setSelectedVariantIds] = useState([]);
  const [generatingPo, setGeneratingPo] = useState(false);
  const [poResultModal, setPoResultModal] = useState(null);

  const [loadingInit, setLoadingInit] = useState(true);
  const [sessionHistory, setSessionHistory] = useState([]);
  const [openingSessionId, setOpeningSessionId] = useState(null);

  useEffect(() => {
    loadInitialDssData();
  }, []);

  async function loadRaters() {
    if (!isManagerOrAdmin) return;
    try {
      const res = await api.get("/dss/ahp/raters");
      setRaters(res.data?.raters || []);
    } catch {
      setRaters([]);
    }
  }

  async function openRaterMatrix(rater) {
    try {
      const res = await api.get(`/dss/ahp/raters/${rater.id}/matrix`);
      setRaterMatrix(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal memuat matriks penilai");
    }
  }

  const raterColumns = [
    {
      key: "name",
      label: "Penilai",
      render: (r) => (
        <button
          type="button"
          onClick={() => openRaterMatrix(r)}
          className={`text-left font-semibold hover:text-accent hover:underline ${r.in_active_matrix ? "text-ink" : "text-ink-muted"}`}
          title="Lihat matriks penilai ini"
        >
          {r.name}
        </button>
      ),
    },
    { key: "role", label: "Peran", render: (r) => r.role_label || "-" },
    { key: "source", label: "Sumber", render: (r) => (r.source === "form" ? "Form internal" : "CSV") },
    {
      key: "cr",
      label: "CR",
      render: (r) => <span className="font-mono tabular-nums">{Number(r.cr).toFixed(4)}</span>,
    },
    {
      key: "status",
      label: "Status",
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {r.status === "draft" && <Badge tone="warning">Draft</Badge>}
          <Badge tone={r.is_consistent ? "success" : "danger"}>{r.is_consistent ? "Konsisten" : "Tidak konsisten"}</Badge>
          {!r.in_active_matrix && <span className="text-ink-muted">Tidak ikut gabungan</span>}
        </div>
      ),
    },
    {
      key: "view",
      label: "Matriks",
      render: (r) => (
        <button type="button" onClick={() => openRaterMatrix(r)} className="font-semibold text-accent hover:underline">
          Lihat matriks
        </button>
      ),
    },
  ];

  // Perbandingan bobot: baris = kriteria, kolom = penilai + gabungan (bobot aktif di dss__criteria)
  const comparisonRows = criteria.map((c) => ({ code: c.code, name: c.name, combined: Number(c.weight || 0) }));
  const activeRaters = raters.filter((r) => r.in_active_matrix);
  const comparisonColumns = [
    {
      key: "criterion",
      label: "Kriteria",
      render: (row) => (
        <span>
          <span className="font-mono font-bold text-ink">{row.code}</span>{" "}
          <span className="text-ink-secondary">{row.name}</span>
        </span>
      ),
    },
    ...activeRaters.map((r) => ({
      key: `rater-${r.id}`,
      label: r.name,
      render: (row) => (
        <span className={`font-mono tabular-nums ${r.in_active_matrix ? "text-ink" : "text-ink-muted"}`}>
          {((r.weights?.[row.code] || 0) * 100).toFixed(1)}%
        </span>
      ),
    })),
    {
      key: "combined",
      label: "Gabungan",
      render: (row) => <span className="font-mono font-bold tabular-nums text-accent">{(row.combined * 100).toFixed(1)}%</span>,
    },
  ];

  /** Setelah impor CSV disimpan: hanya memuat ulang daftar penilai (bobot aktif tidak berubah). */
  async function handleImportSaved() {
    await loadRaters();
  }

  /** Setelah bobot gabungan diterapkan: muat ulang bobot, daftar penilai, dan peringkat. */
  async function handleAggregateApplied() {
    const critRes = await api.get("/dss/config");
    setCriteria(critRes.data.criteria || []);
    setAhpMetrics(critRes.data.ahp_metrics || null);
    const draft = {};
    (critRes.data.matrix_grid || []).forEach((row) => {
      (row || []).forEach((cell) => {
        if (cell.row_code && cell.col_code) draft[`${cell.row_code}_${cell.col_code}`] = Number(cell.value || 1);
      });
    });
    setMatrixDraft(draft);
    await loadRaters();
    await runTopsisSimulation(budgetInput, false);
  }

  async function loadInitialDssData() {
    setLoadingInit(true);
    try {
      const [critRes, sessRes] = await Promise.all([
        api.get("/dss/config"),
        api.get("/dss/sessions"),
      ]);

      const critData = critRes.data;
      setCriteria(critData.criteria || []);
      setAhpMetrics(critData.ahp_metrics || null);
      if (critData.restock_params) setRestockParams(critData.restock_params);
      loadRaters();

      const initialDraft = {};
      (critData.matrix_grid || []).forEach((row) => {
        (row || []).forEach((cell) => {
          if (cell.row_code && cell.col_code) {
            initialDraft[`${cell.row_code}_${cell.col_code}`] = Number(cell.value || 1);
          }
        });
      });
      setMatrixDraft(initialDraft);

      const sessions = sessRes.data?.data || [];
      if (sessions.length > 0) {
        const detailRes = await api.get(`/dss/sessions/${sessions[0].id}`);
        const sess = detailRes.data.session;
        const resList = sess?.results || [];
        setActiveSession(sess);
        setBudgetInput(sess?.budget_limit || 150000000);
        setResults(resList);
        setAuditData(detailRes.data.audit || null);
        setSelectedVariantIds(
          resList
            .filter((r) => r.is_within_budget && r.recommended_restock_qty > 0)
            .map((r) => r.variant_id)
        );
      } else {
        await runTopsisSimulation(150000000, false);
      }
    } catch (err) {
      console.error("Failed loading DSS data:", err);
      toast.error("Gagal memuat data Smart Restock DSS");
    } finally {
      setLoadingInit(false);
    }
  }

  // Riwayat simulasi: dimuat ulang setiap kali sesi aktif berganti (simulasi baru / ubah matriks).
  useEffect(() => {
    api
      .get("/dss/sessions")
      .then((res) => setSessionHistory(res.data?.data || []))
      .catch(() => setSessionHistory([]));
  }, [activeSession?.id]);

  const latestSessionId = sessionHistory[0]?.id;
  const viewingOldSession = Boolean(activeSession && latestSessionId && activeSession.id !== latestSessionId);

  async function openSession(id) {
    setOpeningSessionId(id);
    try {
      const res = await api.get(`/dss/sessions/${id}`);
      const sess = res.data.session;
      const resList = sess?.results || [];
      setActiveSession(sess);
      setBudgetInput(sess?.budget_limit || 150000000);
      setResults(resList);
      setAuditData(res.data.audit || null);
      setSelectedVariantIds(
        resList.filter((r) => r.is_within_budget && r.recommended_restock_qty > 0).map((r) => r.variant_id)
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal membuka sesi simulasi");
    } finally {
      setOpeningSessionId(null);
    }
  }

  async function runTopsisSimulation(customBudget = budgetInput, showFeedback = true) {
    setCalculating(true);
    try {
      const res = await api.post("/dss/run-simulation", {
        budget_limit: Number(customBudget),
        title: "Simulasi Pengadaan Peralatan Kuartal Berjalan",
        notes: "Kalkulasi otomatis Hybrid AHP-TOPSIS",
      });

      const sess = res.data.session;
      const resList = sess?.results || [];
      setActiveSession(sess);
      setResults(resList);
      setAuditData(res.data.audit || null);
      setSelectedVariantIds(
        resList
          .filter((r) => r.is_within_budget && r.recommended_restock_qty > 0)
          .map((r) => r.variant_id)
      );

      if (showFeedback) {
        toast.success(`Simulasi diperbarui untuk plafon ${formatRupiah(customBudget)}`);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal menjalankan simulasi TOPSIS");
    } finally {
      setCalculating(false);
    }
  }

  async function handleGeneratePO() {
    if (!activeSession || selectedVariantIds.length === 0) return;
    setGeneratingPo(true);
    try {
      const res = await api.post(`/dss/sessions/${activeSession.id}/generate-po`, {
        variant_ids: selectedVariantIds,
      });
      const createdPos = res.data.data || [];
      const poNumbers = res.data.po_numbers || createdPos.map((p) => p.po_number);
      const totalCreated = res.data.total_po_created ?? poNumbers.length;
      setPoResultModal({
        total_po_created: totalCreated,
        po_numbers: poNumbers,
      });
      toast.success(`${totalCreated} Draft PO berhasil dibuat`);
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal menerbitkan Draft PO.");
    } finally {
      setGeneratingPo(false);
    }
  }

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return results.filter((item) => {
      if (!q) return true;
      return (
        (item.product_name || "").toLowerCase().includes(q) ||
        (item.sku_code || "").toLowerCase().includes(q) ||
        (item.brand_name || "").toLowerCase().includes(q)
      );
    });
  }, [results, searchQuery]);

  // Tabel 1: SKU yang disarankan restock (selalu tampil semua). Tabel 2: sisanya, dengan batas 20 baris.
  const recommendedRows = useMemo(
    () => filteredResults.filter((r) => r.recommended_restock_qty > 0),
    [filteredResults]
  );
  const otherRowsAll = useMemo(
    () => filteredResults.filter((r) => !(r.recommended_restock_qty > 0)),
    [filteredResults]
  );
  const otherRows = showAll ? otherRowsAll : otherRowsAll.slice(0, 20);
  const displayedResults = recommendedRows;

  const selectedSummary = useMemo(() => {
    const selectedItems = results.filter((r) => selectedVariantIds.includes(r.variant_id));
    const totalCost = selectedItems.reduce((acc, r) => acc + (r.estimated_po_cost || 0), 0);
    return { count: selectedItems.length, cost: totalCost };
  }, [results, selectedVariantIds]);

  function toggleVariantSelection(variantId) {
    setSelectedVariantIds((prev) =>
      prev.includes(variantId) ? prev.filter((id) => id !== variantId) : [...prev, variantId]
    );
  }

  const crValue = ahpMetrics?.consistency_ratio ?? 0;
  const isConsistent = ahpMetrics ? Boolean(ahpMetrics.is_consistent) : crValue <= 0.1;

  const columns = [
    {
      key: "select",
      header: (
        <input
          type="checkbox"
          aria-label="Pilih semua SKU masuk anggaran"
          checked={
            displayedResults.some((r) => r.recommended_restock_qty > 0) &&
            displayedResults
              .filter((r) => r.is_within_budget && r.recommended_restock_qty > 0)
              .every((r) => selectedVariantIds.includes(r.variant_id))
          }
          onChange={(e) => {
            if (e.target.checked) {
              setSelectedVariantIds(
                displayedResults
                  .filter((r) => r.is_within_budget && r.recommended_restock_qty > 0)
                  .map((r) => r.variant_id)
              );
            } else {
              setSelectedVariantIds([]);
            }
          }}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
      ),
      render: (r) => (
        <input
          type="checkbox"
          aria-label={`Pilih ${r.product_name}`}
          disabled={r.recommended_restock_qty <= 0}
          checked={selectedVariantIds.includes(r.variant_id)}
          onChange={() => toggleVariantSelection(r.variant_id)}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
      ),
    },
    {
      key: "rank",
      label: "Rank",
      render: (r) => <span className="font-mono font-bold text-ink">#{r.rank_number}</span>,
    },
    {
      key: "product",
      label: "Produk",
      render: (r) => (
        <div className="min-w-[200px]">
          <p className="font-semibold text-ink">{r.product_name}</p>
          <p className="font-mono text-xs text-ink-muted">
            {r.sku_code} · {r.brand_name}
          </p>
        </div>
      ),
    },
    {
      key: "stock",
      label: "Stok",
      align: "right",
      render: (r) => <span className="font-mono">{r.raw_c1_stock}</span>,
    },
    {
      key: "sales",
      label: "Terjual",
      align: "right",
      render: (r) => <span className="font-mono">{r.raw_c2_sales}</span>,
    },
    {
      key: "margin",
      label: "Margin",
      align: "right",
      render: (r) => (
        <span className="font-mono">{Number(r.raw_c3_margin || 0).toFixed(1)}%</span>
      ),
    },
    {
      key: "score",
      label: "Skor",
      render: (r) => {
        const pct = Math.min(100, Math.max(0, Math.round((Number(r.preference_score) || 0) * 100)));
        return (
          <div className="flex items-center gap-2 min-w-[110px]">
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-subtle">
              <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <span className="font-mono text-xs font-semibold text-ink tabular-nums">
              {Number(r.preference_score || 0).toFixed(3)}
            </span>
          </div>
        );
      },
    },
    {
      key: "restock",
      label: "Saran Restock",
      align: "right",
      render: (r) => {
        if (r.recommended_restock_qty > 0) {
          return (
            <div>
              <span className="font-mono font-semibold text-ink block">
                {r.recommended_restock_qty} unit
              </span>
              <span className="font-mono text-xs text-ink-muted">
                {formatRupiah(r.estimated_po_cost)}
              </span>
            </div>
          );
        }
        const noSales = Number(r.raw_c2_sales || 0) <= 0;
        const reasonText = noSales
          ? "Tidak disarankan: belum ada penjualan"
          : "Stok mencukupi proyeksi";
        const tooltipText = noSales
          ? `Skor TOPSIS (${Number(r.preference_score || 0).toFixed(3)}) dapat tinggi karena stok tipis/margin/permintaan, namun tidak ada penjualan dalam ${restockParams.lookback_days} hari terakhir sehingga saran restock = 0 dan dikecualikan dari Draft PO.`
          : `Stok saat ini (${r.raw_c1_stock} unit) sudah mencukupi kebutuhan ${restockParams.lead_time_days + restockParams.safety_stock_days} hari (lead time ${restockParams.lead_time_days} + safety stock ${restockParams.safety_stock_days} hari).`;
        return (
          <div title={tooltipText} className="cursor-help">
            <span className="font-mono font-semibold text-ink-muted block">0</span>
            <span className="text-xs text-ink-muted">{reasonText}</span>
          </div>
        );
      },
    },
  ];

  const otherColumns = columns.filter((c) => c.key !== "select");

  return (
    <div className="space-y-6 pb-6 text-ink">
      <PageHeader
        title="Smart Restock DSS"
        description="Perangkingan prioritas restock SKU dengan metode AHP-TOPSIS sesuai plafon anggaran."
        action={
          <Button
            variant="primary"
            disabled={selectedSummary.count === 0 || generatingPo || viewingOldSession}
            loading={generatingPo}
            onClick={handleGeneratePO}
          >
            <ShoppingCart size={15} aria-hidden="true" />
            <span>
              Buat Draft PO ({selectedSummary.count} SKU · {formatRupiah(selectedSummary.cost)})
            </span>
          </Button>
        }
      />

      {viewingOldSession && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3 text-xs text-ink-secondary">
          <span>
            Menampilkan sesi lama <strong className="font-mono text-ink">{activeSession.session_code}</strong>{" "}
            ({formatDateTime(activeSession.created_at)}). Draft PO hanya dapat dibuat dari simulasi terbaru.
          </span>
          <Button variant="secondary" onClick={() => openSession(latestSessionId)}>
            Kembali ke simulasi terbaru
          </Button>
        </div>
      )}

      {/* Bagian 1: Bobot Kriteria AHP */}
      <section className="rounded-md border border-line bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-sm font-bold text-ink">Bobot Kriteria AHP</h2>
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              CR = {crValue.toFixed(4)}
            </span>
            <Badge tone={isConsistent ? "success" : "danger"}>
              {isConsistent ? "Konsisten" : "Inkonsisten"}
            </Badge>
          </div>
          {isManagerOrAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <FileUp size={14} aria-hidden="true" />
                <span>Impor penilaian (CSV)</span>
              </Button>
              <Button variant="primary" onClick={() => setAggregateOpen(true)}>
                <Layers size={14} aria-hidden="true" />
                <span>Gabungkan penilaian</span>
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {criteria.map((c) => (
            <div
              key={c.code}
              className="rounded-sm border border-line bg-surface-muted/60 px-3 py-2.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-ink">{c.code}</span>
                <span className="font-mono font-bold text-accent tabular-nums">
                  {(Number(c.weight || 0) * 100).toFixed(1)}%
                </span>
              </div>
              <p className="mt-1 truncate text-ink-secondary">{c.name}</p>
            </div>
          ))}
        </div>

        {ahpMetrics?.active_weights ? (
          <p className="text-xs text-ink-secondary">
            <span className="font-semibold text-ink">Bobot aktif:</span> dinilai {ahpMetrics.active_weights.rater_count}{" "}
            penilai ({ahpMetrics.active_weights.source === "form" ? "form internal" : "CSV"}), diterapkan oleh{" "}
            {ahpMetrics.active_weights.applied_by_name || "-"} pada{" "}
            {ahpMetrics.active_weights.applied_at ? formatDateTime(ahpMetrics.active_weights.applied_at) : "-"}
          </p>
        ) : (
          <p className="text-xs text-ink-secondary">
            <span className="font-semibold text-ink">Bobot aktif:</span> nilai awal sistem (belum diterapkan dari
            penilaian).
          </p>
        )}
        {isManagerOrAdmin && activeRaters.length > 0 && (
          <div id="ahp-raters" className="space-y-3 text-xs">
            <button
              type="button"
              aria-expanded={showRaterDetail}
              aria-controls="ahp-raters-detail"
              onClick={() => setShowRaterDetail((v) => !v)}
              className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline"
            >
              <ChevronDown
                size={14}
                className={`transition-transform ${showRaterDetail ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
              <span>{showRaterDetail ? "Sembunyikan" : "Tampilkan"} detail penilai ({activeRaters.length})</span>
            </button>
            {showRaterDetail && (
              <div id="ahp-raters-detail" className="space-y-3">
                <h3 className="font-display text-sm font-bold text-ink">Penilai yang dipakai ({activeRaters.length})</h3>
                <DataTable columns={raterColumns} rows={activeRaters} rowKey={(r) => r.id} stickyFirstCol={false} />
                <h3 className="font-display text-sm font-bold text-ink">Perbandingan bobot per penilai</h3>
                <DataTable columns={comparisonColumns} rows={comparisonRows} rowKey={(r) => r.code} stickyFirstCol={false} />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Bagian 2: Hasil Perangkingan */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3 rounded-md border border-line bg-surface p-4">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label htmlFor="dss-budget" className="block text-xs font-semibold text-ink mb-1">
                Plafon Anggaran (IDR)
              </label>
              <input
                id="dss-budget"
                type="number"
                step={5000000}
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                className="ot-input w-48 font-mono text-xs tabular-nums"
              />
            </div>
            <Button
              variant="secondary"
              disabled={calculating}
              loading={calculating}
              onClick={() => runTopsisSimulation(budgetInput, true)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Hitung Ulang</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-64">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari produk atau SKU..."
                aria-label="Cari produk atau SKU"
                className="ot-input pl-9 text-xs"
              />
            </div>

          </div>
        </div>

        <p className="text-xs text-ink-muted">
          Parameter saran restock: histori penjualan{" "}
          <strong className="text-ink">{restockParams.lookback_days} hari</strong> · lead time{" "}
          <strong className="text-ink">{restockParams.lead_time_days} hari</strong> · safety stock{" "}
          <strong className="text-ink">{restockParams.safety_stock_days} hari</strong> (kebutuhan =
          ceil(rata-rata penjualan/hari &times; {restockParams.lead_time_days + restockParams.safety_stock_days}) &minus; stok).
        </p>

        <div className="space-y-2">
          <h3 className="text-xs font-bold text-ink">
            Direkomendasikan Restock ({recommendedRows.length} SKU)
          </h3>
          <DataTable
            columns={columns}
            rows={recommendedRows}
            rowKey={(r) => r.variant_id || r.id}
            loading={loadingInit || calculating}
            pageSize={25}
            emptyState={<p className="rounded-md border border-line bg-surface p-4 text-xs text-ink-muted">Tidak ada SKU yang perlu di-restock pada parameter saat ini.</p>}
            rowClassName={(r) => (!r.is_within_budget ? "opacity-50" : "")}
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-ink">
              Peringkat Lainnya: tidak perlu restock ({otherRowsAll.length} SKU)
            </h3>
            {otherRowsAll.length > 20 && (
              <Button variant="secondary" onClick={() => setShowAll((p) => !p)}>
                {showAll ? "Tampilkan 20 teratas" : `Tampilkan semua (${otherRowsAll.length})`}
              </Button>
            )}
          </div>
          <DataTable
            columns={otherColumns}
            rows={otherRows}
            rowKey={(r) => r.variant_id || r.id}
            loading={loadingInit || calculating}
            pageSize={showAll ? 25 : 20}
          />
        </div>
      </section>

      {/* Riwayat Simulasi */}
      <section className="rounded-md border border-line bg-surface p-4 space-y-3" aria-label="Riwayat simulasi">
        <div>
          <h2 className="font-display text-sm font-bold text-ink">Riwayat Simulasi</h2>
          <p className="text-xs text-ink-muted">Simulasi yang pernah dijalankan, terbaru di atas. Klik Lihat untuk membuka kembali hasilnya.</p>
        </div>
        {sessionHistory.length === 0 ? (
          <p className="text-xs text-ink-muted">Belum ada simulasi tersimpan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-line text-[11px] font-bold text-ink-muted">
                  <th className="py-2 pr-3">Kode Sesi</th>
                  <th className="py-2 pr-3">Waktu</th>
                  <th className="py-2 pr-3 text-right">Plafon</th>
                  <th className="py-2 pr-3 text-right">SKU masuk anggaran</th>
                  <th className="py-2 pr-3 text-right">Biaya PO</th>
                  <th className="py-2 pr-3 text-right">CR</th>
                  <th className="py-2 pr-3">Dijalankan oleh</th>
                  <th className="py-2 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sessionHistory.slice(0, 10).map((h) => {
                  const current = activeSession?.id === h.id;
                  return (
                    <tr key={h.id} className={current ? "bg-surface-muted/60" : ""}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-ink">{h.session_code}</td>
                      <td className="py-2.5 pr-3 text-ink-secondary">{formatDateTime(h.created_at)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatRupiah(h.budget_limit)}</td>
                      <td className="py-2.5 pr-3 text-right">{h.within_budget_skus} dari {h.total_skus}</td>
                      <td className="py-2.5 pr-3 text-right">{formatRupiah(h.total_allocated_cost)}</td>
                      <td className="py-2.5 pr-3 text-right font-mono">{Number(h.consistency_ratio || 0).toFixed(4)}</td>
                      <td className="py-2.5 pr-3 text-ink-secondary">{h.executed_by_name || "-"}</td>
                      <td className="py-2.5 text-right">
                        {current ? (
                          <span className="text-[11px] font-semibold text-ink-muted">Sedang dilihat</span>
                        ) : (
                          <Button
                            variant="secondary"
                            disabled={openingSessionId === h.id}
                            loading={openingSessionId === h.id}
                            onClick={() => openSession(h.id)}
                          >
                            Lihat
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bagian 3: Lihat Perhitungan (tertutup default) */}
      <section className="rounded-md border border-line bg-surface">
        <button
          type="button"
          onClick={() => setShowAudit((p) => !p)}
          aria-expanded={showAudit}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-bold text-ink hover:bg-surface-muted transition-colors"
        >
          <span>Lihat Perhitungan (Matriks AHP, Uji Konsistensi, Normalisasi Terbobot, A⁺/A⁻, dan Jarak D⁺/D⁻)</span>
          <ChevronDown
            size={16}
            className={`text-ink-muted transition-transform ${showAudit ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>

        {showAudit && (
          <div className="space-y-5 border-t border-line p-4">
            {criteria.length > 0 && (
              <div>
                <h3 className="mb-1 font-display text-sm font-bold text-ink">
                  Matriks Perbandingan Berpasangan AHP (5&times;5, Skala Saaty) &amp; Uji Konsistensi
                </h3>
                <p className="mb-2 text-xs text-ink-secondary tabular-nums">
                  Sumber penilaian: asumsi tim berdasarkan prioritas operasional toko ·{" "}
                  &lambda;<sub>max</sub> = {Number(ahpMetrics?.lambda_max || 5).toFixed(4)} · CI ={" "}
                  {Number(ahpMetrics?.consistency_index || 0).toFixed(5)} · RI ={" "}
                  {Number(ahpMetrics?.random_index || 1.12).toFixed(2)} · CR ={" "}
                  <strong className="text-ink">{crValue.toFixed(4)}</strong>{" "}
                  ({isConsistent ? "Konsisten <= 0,10" : "Inkonsisten > 0,10"})
                  {ahpMetrics?.rater_count > 0 && (
                    <>
                      {" "}
                      · Matriks gabungan dari {ahpMetrics.rater_count} penilai (rata-rata geometrik)
                      {isManagerOrAdmin && (
                        <>
                          {" "}
                          <a
                            href="#ahp-raters"
                            onClick={(e) => {
                              e.preventDefault();
                              setShowRaterDetail(true);
                              setTimeout(
                                () => document.getElementById("ahp-raters")?.scrollIntoView({ behavior: "smooth", block: "start" }),
                                50
                              );
                            }}
                            className="font-semibold text-accent hover:underline"
                          >
                            Lihat daftar penilai
                          </a>
                        </>
                      )}
                    </>
                  )}
                </p>
                <div className="overflow-x-auto rounded-sm border border-line">
                  <table className="w-full text-center text-xs tabular-nums">
                    <thead className="border-b border-line bg-surface-muted text-ink-secondary">
                      <tr>
                        <th className="p-2.5 text-left">Kriteria</th>
                        {criteria.map((c) => (
                          <th key={c.code} className="p-2.5">{c.code}</th>
                        ))}
                        <th className="p-2.5 text-right">Bobot (Eigenvector)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line font-mono">
                      {criteria.map((rowC) => (
                        <tr key={rowC.code}>
                          <td className="p-2.5 text-left font-sans font-semibold text-ink whitespace-nowrap">
                            <span className="font-mono mr-1.5">{rowC.code}</span>
                            {rowC.name}
                          </td>
                          {criteria.map((colC) => {
                            const val =
                              rowC.code === colC.code
                                ? 1.0
                                : Number(matrixDraft[`${rowC.code}_${colC.code}`] ?? 1.0);
                            return (
                              <td key={colC.code} className="p-2.5">
                                {val.toFixed(3)}
                              </td>
                            );
                          })}
                          <td className="p-2.5 text-right font-bold text-accent">
                            {(Number(rowC.weight || 0) * 100).toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {auditData && (
              <div>
                <h3 className="mb-2 font-display text-sm font-bold text-ink">
                  Solusi Ideal Positif (A⁺) dan Negatif (A⁻)
                </h3>
                <div className="overflow-x-auto rounded-sm border border-line">
                  <table className="w-full text-center text-xs tabular-nums">
                    <thead className="border-b border-line bg-surface-muted text-ink-secondary">
                      <tr>
                        <th className="p-2.5 text-left">Vektor</th>
                        {criteria.map((c) => (
                          <th key={c.code} className="p-2.5">
                            {c.code} ({c.attribute_type})
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line font-mono">
                      <tr>
                        <td className="p-2.5 text-left font-sans font-semibold text-status-success-text">
                          A⁺ (Ideal Positif)
                        </td>
                        {(Array.isArray(auditData.ideal_positive)
                          ? auditData.ideal_positive
                          : criteria.map((c) => auditData.ideal_positive?.[c.code] ?? 0)
                        ).map((v, i) => (
                          <td key={i} className="p-2.5">
                            {Number(v || 0).toFixed(5)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="p-2.5 text-left font-sans font-semibold text-status-danger-text">
                          A⁻ (Ideal Negatif)
                        </td>
                        {(Array.isArray(auditData.ideal_negative)
                          ? auditData.ideal_negative
                          : criteria.map((c) => auditData.ideal_negative?.[c.code] ?? 0)
                        ).map((v, i) => (
                          <td key={i} className="p-2.5">
                            {Number(v || 0).toFixed(5)}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-2 font-display text-sm font-bold text-ink">
                Matriks Terbobot (Y) &amp; Jarak Solusi Ideal (D⁺, D⁻) — 20 Teratas
              </h3>
              <div className="overflow-x-auto rounded-sm border border-line">
                <table className="w-full text-right text-xs tabular-nums">
                  <thead className="border-b border-line bg-surface-muted text-ink-secondary">
                    <tr>
                      <th className="p-2.5 text-left">SKU</th>
                      <th className="p-2.5">Y1</th>
                      <th className="p-2.5">Y2</th>
                      <th className="p-2.5">Y3</th>
                      <th className="p-2.5">Y4</th>
                      <th className="p-2.5">Y5</th>
                      <th className="p-2.5">D⁺</th>
                      <th className="p-2.5">D⁻</th>
                      <th className="p-2.5">Vᵢ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line font-mono">
                    {(auditData?.weighted_normalized_matrix || results).slice(0, 20).map((row) => {
                      const matchRow = results.find((x) => x.variant_id === row.variant_id) || row;
                      const vals = row.values || [
                        row.weighted_c1,
                        row.weighted_c2,
                        row.weighted_c3,
                        row.weighted_c4,
                        row.weighted_c5,
                      ];
                      return (
                        <tr key={row.variant_id}>
                          <td className="p-2.5 text-left font-sans font-semibold text-ink">
                            {row.sku_code}
                          </td>
                          {vals.map((val, idx) => (
                            <td key={idx} className="p-2.5">
                              {Number(val || 0).toFixed(4)}
                            </td>
                          ))}
                          <td className="p-2.5">{Number(matchRow.d_plus || 0).toFixed(4)}</td>
                          <td className="p-2.5">{Number(matchRow.d_minus || 0).toFixed(4)}</td>
                          <td className="p-2.5 font-bold text-ink">
                            {Number(matchRow.preference_score || 0).toFixed(4)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      <AhpImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onApplied={handleImportSaved}
        criteria={criteria}
      />
      <AhpAggregateModal
        open={aggregateOpen}
        onClose={() => setAggregateOpen(false)}
        onApplied={handleAggregateApplied}
        criteria={criteria}
      />
      <AhpRaterMatrixModal open={Boolean(raterMatrix)} onClose={() => setRaterMatrix(null)} data={raterMatrix} />

      {/* Modal Konfirmasi Draft PO */}
      <Modal
        open={Boolean(poResultModal)}
        onClose={() => setPoResultModal(null)}
        title="Draft Purchase Order Dibuat"
        size="md"
      >
        {poResultModal && (
          <div className="space-y-4 text-xs text-ink-secondary">
            <p>
              Sebanyak <strong className="text-ink">{poResultModal.total_po_created}</strong>{" "}
              dokumen Draft PO telah dibuat dan siap ditinjau di halaman Persetujuan PO.
            </p>
            <div className="flex flex-wrap gap-2 rounded-sm border border-line bg-surface-muted p-3">
              {(poResultModal.po_numbers || []).map((poNum) => (
                <span
                  key={poNum}
                  className="rounded-xs border border-line bg-surface px-2.5 py-1 font-mono text-xs font-bold text-ink tabular-nums"
                >
                  {poNum}
                </span>
              ))}
            </div>
            <div className="flex justify-end pt-2">
              <Button variant="primary" onClick={() => setPoResultModal(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
