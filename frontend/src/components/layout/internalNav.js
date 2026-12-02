/**
 * Registry tunggal navigasi ruang kerja internal, dikelompokkan per subsistem SI.
 * Urutan grup mengikuti piramida SI: dari operasional (TPS) ke strategis (EIS).
 * Dasar pemetaan: tabel database yang dilayani tiap halaman.
 */
import {
  ClipboardCheck,
  CreditCard,
  Store,
  Search,
  RotateCcw,
  Boxes,
  Truck,
  FileText,
  PackageCheck,
  Layers,
  FileCheck,
  Wallet,
  User,
  Users,
  BarChart3,
  CalendarCheck,
  MessageSquare,
  ShieldAlert,
  Bell,
  BookOpen,
  Building2,
  TrendingUp,
  Cpu,
  Gauge,
  GitBranch,
  TriangleAlert,
  Target,
  Inbox,
  CalendarPlus,
  CalendarRange,
  CalendarDays,
  UserCheck,
  Megaphone,
  ListTodo,
  Files,
  Send,
} from "lucide-react";

export const SUBSYSTEMS = [
  { code: "TPS", name: "Transaction Processing System", caption: "Transaksi harian" },
  { code: "OAS", name: "Office Automation System", caption: "Otomasi kantor" },
  { code: "KMS", name: "Knowledge Management System", caption: "Pengetahuan & SOP" },
  { code: "MIS", name: "Management Information System", caption: "Laporan manajerial" },
  { code: "DSS", name: "Decision Support System", caption: "Pendukung keputusan" },
  { code: "ES", name: "Expert System", caption: "Sistem pakar" },
  { code: "EIS", name: "Executive Information System", caption: "Informasi pimpinan" },
];

const ALL_INTERNAL = ["super_admin", "manager", "finance", "warehouse_staff", "store_staff", "executive"];

// Satu entri per menu. `roles` = role yang melihat menu; `exact` = hanya aktif bila path sama persis.
export const NAV_ITEMS = [
  // TPS
  { to: "/store/pos", label: "Kasir POS Offline Store", icon: CreditCard, subsystem: "TPS", roles: ["store_staff"] },
  { to: "/store/pickups", label: "Serah-Terima Click & Collect", icon: Store, subsystem: "TPS", roles: ["store_staff"] },
  { to: "/store/stock-lookup", label: "Cek Stok Lintas Cabang & Gudang", icon: Search, subsystem: "TPS", roles: ["store_staff"] },
  { to: "/store/returns", label: "Verifikasi Klaim Retur", icon: RotateCcw, subsystem: "TPS", roles: ["store_staff"] },
  { to: "/warehouse/inventory", label: "Kartu Stok & Inventaris", icon: Boxes, subsystem: "TPS", roles: ["warehouse_staff"] },
  { to: "/warehouse/transfers", label: "Transfer Stok ke Offline Store", icon: Truck, subsystem: "TPS", roles: ["warehouse_staff"] },
  { to: "/warehouse/returns", label: "Penerimaan Fisik Retur", icon: RotateCcw, subsystem: "TPS", roles: ["warehouse_staff"] },
  { to: "/warehouse/po", label: "Pengajuan PO Supplier", icon: FileText, subsystem: "TPS", roles: ["warehouse_staff"] },
  { to: "/warehouse/orders", label: "Pengiriman & Resi Ekspedisi", icon: Truck, subsystem: "TPS", roles: ["warehouse_staff"] },
  { to: "/warehouse/logs", label: "Log Mutasi Stok", icon: PackageCheck, subsystem: "TPS", roles: ["warehouse_staff"] },
  { to: "/manager/catalog", label: "Master Katalog & Varian SKU", icon: Boxes, subsystem: "TPS", roles: ["manager"] },
  { to: "/manager/bundles", label: "Paket Bundling & Starter Rig", icon: Layers, subsystem: "TPS", roles: ["manager"] },
  { to: "/manager/po", label: "Persetujuan Purchase Order", icon: FileCheck, subsystem: "TPS", roles: ["manager"] },
  { to: "/finance/po", label: "Pembayaran PO Supplier", icon: Wallet, subsystem: "TPS", roles: ["finance"] },
  { to: "/finance/refunds", label: "Pencairan Dana Retur", icon: RotateCcw, subsystem: "TPS", roles: ["finance"] },
  { to: "/finance/transactions", label: "Buku Besar Transaksi", icon: CreditCard, subsystem: "TPS", roles: ["finance"] },
  { to: "/admin/users?tab=customers", label: "Direktori Pelanggan", icon: User, subsystem: "TPS", roles: ["super_admin"] },

  // OAS - Otomasi Kantor
  { to: "/oas/persetujuan", label: "Pusat Persetujuan", icon: Inbox, subsystem: "OAS", section: "Otomasi Kantor", roles: ["super_admin", "manager", "finance", "warehouse_staff", "store_staff"] },
  { to: "/oas/pengajuan", label: "Pengajuan Saya", icon: CalendarPlus, subsystem: "OAS", section: "Otomasi Kantor", roles: ["manager", "finance", "warehouse_staff", "store_staff"] },
  { to: "/oas/persetujuan-izin", label: "Persetujuan Izin", icon: UserCheck, subsystem: "OAS", section: "Otomasi Kantor", roles: ["super_admin", "manager"] },
  { to: "/oas/jadwal", label: "Jadwal Shift", icon: CalendarRange, subsystem: "OAS", section: "Otomasi Kantor", roles: ["super_admin", "manager"] },
  { to: "/oas/jadwal-saya", label: "Jadwal Saya", icon: CalendarDays, subsystem: "OAS", section: "Otomasi Kantor", roles: ["store_staff"] },
  { to: "/manager/shifts", label: "Rekap Shift & Absensi Staf", icon: CalendarCheck, subsystem: "OAS", section: "Otomasi Kantor", roles: ["super_admin", "manager"] },
  { to: "/oas/memo", label: "Memo", icon: Megaphone, subsystem: "OAS", section: "Otomasi Kantor", roles: ALL_INTERNAL },
  { to: "/oas/tugas", label: "Tugas", icon: ListTodo, subsystem: "OAS", section: "Otomasi Kantor", roles: ["super_admin", "manager", "finance", "warehouse_staff", "store_staff"] },
  { to: "/oas/dokumen", label: "Dokumen", icon: Files, subsystem: "OAS", section: "Otomasi Kantor", roles: ["super_admin", "manager", "finance", "warehouse_staff", "store_staff"] },
  { to: "/store/tickets", label: "Tiket Bantuan", icon: MessageSquare, subsystem: "OAS", section: "Otomasi Kantor", roles: ["store_staff", "manager"] },
  { to: "/internal/notifications", label: "Pusat Notifikasi", icon: Bell, subsystem: "OAS", section: "Otomasi Kantor", roles: ALL_INTERNAL },

  // OAS - Administrasi
  { to: "/admin/users", label: "Manajemen Staf & Hak Akses", icon: Users, subsystem: "OAS", section: "Administrasi", roles: ["super_admin"] },
  { to: "/admin/audit-logs", label: "Audit Log & Keamanan", icon: ShieldAlert, subsystem: "OAS", section: "Administrasi", roles: ["super_admin"] },
  { to: "/oas/outbox", label: "Outbox Pesan", icon: Send, subsystem: "OAS", section: "Administrasi", roles: ["super_admin"] },

  // KMS
  { to: "/admin/kms", label: "KMS & Artikel", icon: BookOpen, subsystem: "KMS", roles: ["super_admin"] },
  { to: "/admin/sop", label: "SOP & Panduan Kerja", icon: BookOpen, subsystem: "KMS", roles: ["super_admin"] },
  { to: "/manager/sop", label: "SOP & Panduan Kerja", icon: BookOpen, subsystem: "KMS", roles: ["manager"] },
  { to: "/finance/sop", label: "SOP & Panduan Kerja", icon: BookOpen, subsystem: "KMS", roles: ["finance"] },
  { to: "/warehouse/sop", label: "SOP & Panduan Kerja", icon: BookOpen, subsystem: "KMS", roles: ["warehouse_staff"] },
  { to: "/store/sop", label: "SOP & Panduan Kerja", icon: BookOpen, subsystem: "KMS", roles: ["store_staff"] },
  { to: "/manager/suppliers", label: "Merek & Supplier Resmi", icon: Building2, subsystem: "KMS", roles: ["manager"] },

  // MIS
  { to: "/manager/mis", label: "Ringkasan", icon: Layers, subsystem: "MIS", roles: ["manager", "finance"], exact: true },
  { to: "/manager/mis/tps", label: "Penjualan (TPS)", icon: TrendingUp, subsystem: "MIS", roles: ["manager", "finance"] },
  { to: "/manager/mis/oas", label: "Operasional (OAS)", icon: CalendarCheck, subsystem: "MIS", roles: ["manager"] },
  { to: "/manager/mis/kms", label: "Pengetahuan (KMS)", icon: BookOpen, subsystem: "MIS", roles: ["manager"] },
  { to: "/manager/mis/dss", label: "Keputusan (DSS)", icon: Cpu, subsystem: "MIS", roles: ["manager"] },
  { to: "/manager/mis/es", label: "Pakar (ES)", icon: ShieldAlert, subsystem: "MIS", roles: ["manager"] },
  { to: "/admin/mis", label: "Ringkasan", icon: Layers, subsystem: "MIS", roles: ["super_admin"], exact: true },
  { to: "/admin/mis/tps", label: "Penjualan (TPS)", icon: TrendingUp, subsystem: "MIS", roles: ["super_admin"] },
  { to: "/admin/mis/oas", label: "Operasional (OAS)", icon: CalendarCheck, subsystem: "MIS", roles: ["super_admin"] },
  { to: "/admin/mis/kms", label: "Pengetahuan (KMS)", icon: BookOpen, subsystem: "MIS", roles: ["super_admin"] },
  { to: "/admin/mis/dss", label: "Keputusan (DSS)", icon: Cpu, subsystem: "MIS", roles: ["super_admin"] },
  { to: "/admin/mis/es", label: "Pakar (ES)", icon: ShieldAlert, subsystem: "MIS", roles: ["super_admin"] },
  { to: "/finance/dashboard", label: "Laporan Laba Rugi", icon: BarChart3, subsystem: "MIS", roles: ["finance"] },

  // DSS
  { to: "/manager/dss", label: "Smart Restock DSS (AHP-TOPSIS)", icon: Cpu, subsystem: "DSS", roles: ["manager"] },
  { to: "/dss/penilaian-ahp", label: "Penilaian AHP", icon: ClipboardCheck, subsystem: "DSS", roles: ["manager", "warehouse_staff", "finance", "super_admin"] },

  // ES
  { to: "/admin/es-rules", label: "Basis Aturan Pakar", icon: Cpu, subsystem: "ES", roles: ["super_admin"] },

  // EIS
  { to: "/executive", label: "Ringkasan Eksekutif", icon: Gauge, subsystem: "EIS", roles: ["executive", "super_admin"], exact: true },
  { to: "/executive/drilldown", label: "Drill-down Kinerja", icon: GitBranch, subsystem: "EIS", roles: ["executive", "super_admin"] },
  { to: "/executive/alerts", label: "Peringatan", icon: TriangleAlert, subsystem: "EIS", roles: ["executive", "super_admin"] },
  { to: "/executive/targets", label: "Target KPI", icon: Target, subsystem: "EIS", roles: ["executive", "super_admin"] },
];

const ROLE_ALIASES = { admin: "super_admin", warehouse: "warehouse_staff", promoter: "store_staff", staff: "store_staff" };

export function normalizeRole(role) {
  return ROLE_ALIASES[role] || role || "super_admin";
}

/** Menu untuk role, dikelompokkan sesuai urutan SUBSYSTEMS. Grup kosong dibuang. */
export function getMenuForRole(role) {
  const r = normalizeRole(role);
  const visible = NAV_ITEMS.filter((item) => item.roles.includes(r));
  return SUBSYSTEMS.map((s) => ({ ...s, items: visible.filter((i) => i.subsystem === s.code) })).filter(
    (g) => g.items.length > 0
  );
}

function splitTo(to) {
  const [path, query] = to.split("?");
  return { path, tab: query ? new URLSearchParams(query).get("tab") : null };
}

/** Item aktif: cocokkan pathname (dan query `tab` bila item punya query). */
export function isItemActive(item, pathname, search = "") {
  const { path, tab } = splitTo(item.to);
  const currentTab = new URLSearchParams(search).get("tab");
  if (tab) return pathname === path && currentTab === tab;
  if (pathname === path) {
    // jangan aktifkan item polos bila ada item lain khusus untuk tab yang sedang dibuka
    return !NAV_ITEMS.some((other) => {
      const o = splitTo(other.to);
      return o.path === path && o.tab && o.tab === currentTab;
    });
  }
  return !item.exact && pathname.startsWith(`${path}/`);
}

export function getNavItemForPath(pathname, search = "") {
  const matches = NAV_ITEMS.filter((i) => isItemActive(i, pathname, search));
  return matches.sort((a, b) => b.to.length - a.to.length)[0] || null;
}

// Halaman internal yang tidak punya entri menu -> subsistemnya.
const EXTRA_PATHS = [
  { prefix: "/manager/mis", code: "MIS" },
  { prefix: "/admin/mis/products", code: "MIS" },
  { prefix: "/finance/laporan", code: "MIS" },
  { prefix: "/finance/pnl", code: "MIS" },
];

/** Subsistem untuk breadcrumb header; null bila halaman tidak dikenal. */
export function getSubsystemForPath(pathname, search = "") {
  const item = getNavItemForPath(pathname, search);
  const code =
    item?.subsystem ||
    EXTRA_PATHS.find((e) => (e.exact ? pathname === e.prefix : pathname.startsWith(e.prefix)))?.code;
  return SUBSYSTEMS.find((s) => s.code === code) || null;
}
