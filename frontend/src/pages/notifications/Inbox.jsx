import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Bell,
  Boxes,
  CheckCheck,
  Clock,
  ExternalLink,
  FileCheck,
  Headphones,
  Package,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import api from "../../api";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import { errorMessage, formatDateTime, formatRelative } from "../../utils/format";

function getIconAndBadge(type, category) {
  const t = (type || category || "").toLowerCase();
  if (t.includes("stock") || t.includes("inventory")) {
    return {
      icon: <Boxes size={18} className="text-status-warning" aria-hidden="true" />,
      badgeCls: "bg-status-warning-bg text-status-warning-text border-status-warning-border",
      label: "Stok Gudang",
    };
  }
  if (t.includes("po") || t.includes("approval")) {
    return {
      icon: <FileCheck size={18} className="text-status-success" aria-hidden="true" />,
      badgeCls: "bg-status-success-bg text-status-success-text border-status-success-border",
      label: "PO & Restock",
    };
  }
  if (t.includes("support") || t.includes("chat") || t.includes("ticket")) {
    return {
      icon: <Headphones size={18} className="text-status-info" aria-hidden="true" />,
      badgeCls: "bg-status-info-bg text-status-info-text border-status-info-border",
      label: "Bantuan Pelanggan",
    };
  }
  if (t.includes("refund") || t.includes("retur")) {
    return {
      icon: <RotateCcw size={18} className="text-status-danger" aria-hidden="true" />,
      badgeCls: "bg-status-danger-bg text-status-danger-text border-status-danger-border",
      label: "Refund & Retur",
    };
  }
  if (t.includes("order")) {
    return {
      icon: <Package size={18} className="text-accent-strong" aria-hidden="true" />,
      badgeCls: "bg-accent-subtle text-accent-strong border-accent/30",
      label: "Pesanan",
    };
  }
  return {
    icon: <Bell size={18} className="text-ink-secondary" aria-hidden="true" />,
    badgeCls: "bg-surface-muted text-ink-secondary border-line",
    label: "Info Sistem",
  };
}

export default function NotificationsInbox() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("all");
  const navigate = useNavigate();

  const loadNotifications = useCallback(() => {
    setLoading(true);
    setError(null);
    let url = "/notifications?limit=60";
    if (activeTab === "unread") {
      url += "&unread_only=true";
    } else if (activeTab !== "all") {
      url += `&type=${activeTab}`;
    }

    api
      .get(url)
      .then((res) => setItems(res.data?.data || []))
      .catch((err) => {
        setError(errorMessage(err, "Gagal memuat notifikasi."));
        setItems([]);
      })
      .finally(() => setLoading(false));
  }, [activeTab]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  async function handleOpen(n) {
    if (!n.is_read) {
      await api.post(`/notifications/${n.id}/read`).catch(() => {});
      setItems((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
      );
    }
    if (n.link) navigate(n.link);
  }

  async function handleMarkAllRead() {
    try {
      await api.post("/notifications/read-all");
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
      toast.success("Semua notifikasi ditandai sudah dibaca.");
    } catch {
      toast.error("Gagal menandai notifikasi");
    }
  }

  const unreadCount = items.filter((x) => !x.is_read).length;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10 text-ink">
      <PageHeader
        title="Pusat Notifikasi"
        description="Pembaruan status pesanan, approval PO, stok menipis, dan tiket bantuan."
        secondaryActions={
          <Button variant="secondary" size="sm" onClick={loadNotifications} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
        action={
          unreadCount > 0 ? (
            <Button variant="primary" size="sm" onClick={handleMarkAllRead}>
              <CheckCheck size={14} aria-hidden="true" />
              Tandai Semua Dibaca ({unreadCount})
            </Button>
          ) : null
        }
      />

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter kategori notifikasi">
        {[
          { id: "all", label: "Semua" },
          { id: "unread", label: "Belum Dibaca" },
          { id: "order_status", label: "Pesanan" },
          { id: "support_ticket", label: "Tiket Bantuan" },
          { id: "stock_alert", label: "Stok Gudang" },
          { id: "po_approval", label: "Approval PO" },
          { id: "refund", label: "Refund / Retur" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-sm border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? "border-ink bg-ink text-surface"
                : "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadNotifications}>
            Coba lagi
          </Button>
        </div>
      ) : loading ? (
        <div className="space-y-3" role="status" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-md border border-line bg-surface skeleton" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Tidak ada notifikasi"
          description="Belum ada pemberitahuan pada filter ini."
        />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => {
            const meta = getIconAndBadge(n.type, n.category);
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => handleOpen(n)}
                className={`w-full text-left group flex items-start gap-4 rounded-md border p-4 transition-colors ${
                  n.is_read
                    ? "border-line bg-surface hover:border-line-strong"
                    : "border-accent/40 bg-accent-subtle/25 hover:border-accent"
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-line bg-surface-muted">
                  {meta.icon}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${meta.badgeCls}`}
                      >
                        {meta.label}
                      </span>
                      {!n.is_read && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-accent-strong uppercase tracking-wider">
                          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                          Baru
                        </span>
                      )}
                    </div>
                    <time
                      dateTime={n.created_at}
                      title={formatDateTime(n.created_at)}
                      className="flex items-center gap-1 text-xs text-ink-secondary tabular-nums"
                    >
                      <Clock size={12} aria-hidden="true" />
                      <span>{formatRelative(n.created_at)}</span>
                    </time>
                  </div>

                  <h2 className={`text-sm ${n.is_read ? "font-semibold" : "font-bold"} text-ink`}>
                    {n.title}
                  </h2>

                  {n.body && (
                    <p className="mt-1 text-xs text-ink-secondary leading-relaxed">{n.body}</p>
                  )}

                  {n.link && (
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-accent-strong group-hover:underline">
                      <span>Buka Detail</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
