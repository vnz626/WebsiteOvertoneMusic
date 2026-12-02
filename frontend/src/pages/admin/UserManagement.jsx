import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Dices, UserPlus, Search } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";
import DataTable from "../../components/ui/DataTable";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { errorMessage, formatDateTime } from "../../utils/format";

const STAFF_ROLE_LABELS = {
  super_admin: "Super Admin (Sistem & KMS)",
  manager: "Manager Retail (Approval & MIS)",
  finance: "Finance Controller (PO & Refund)",
  warehouse_staff: "Warehouse Staff (Stok & Resi)",
  store_staff: "Store Staff (Katalog & Offline Store)",
  executive: "Owner / Executive (EIS)",
};

export default function UserManagement() {
  const confirm = useConfirm();
  // Tab aktif mengikuti URL (?tab=customers) agar menu "Direktori Pelanggan" membuka tab yang benar
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "customers" ? "customers" : "staff";
  const setActiveTab = (tab) => setSearchParams(tab === "customers" ? { tab: "customers" } : {});

  const [staffList, setStaffList] = useState([]);
  const [customerList, setCustomerList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  // Modals for staff
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [newRole, setNewRole] = useState("");
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [codeStaff, setCodeStaff] = useState(null);
  const [codeInput, setCodeInput] = useState("");

  const [createForm, setCreateForm] = useState({
    name: "",
    username: "",
    email: "",
    password: "password123",
    phone: "",
    role: "store_staff",
    branch_id: "",
  });

  function fetchData() {
    setLoading(true);
    setError("");
    if (activeTab === "staff") {
      const params = {};
      if (search) params.search = search;
      if (roleFilter) params.role = roleFilter;
      api
        .get("/admin/staff", { params })
        .then((res) => {
          setStaffList(res.data?.data || []);
        })
        .catch((err) => {
          const msg = errorMessage(err, "Gagal memuat daftar staf");
          setError(msg);
          toast.error(msg);
        })
        .finally(() => setLoading(false));
    } else {
      const params = {};
      if (search) params.search = search;
      api
        .get("/admin/customers", { params })
        .then((res) => {
          setCustomerList(res.data?.data || []);
        })
        .catch((err) => {
          const msg = errorMessage(err, "Gagal memuat direktori pelanggan");
          setError(msg);
          toast.error(msg);
        })
        .finally(() => setLoading(false));
    }
  }

  useEffect(() => {
    fetchData();
  }, [activeTab, roleFilter]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    fetchData();
  }

  async function handleToggleStaffStatus(staff) {
    const actionName = staff.is_active ? "nonaktifkan (suspend)" : "aktifkan kembali";
    const ok = await confirm({
      title: "Ubah Status Akses Staf",
      message: `Yakin ingin me-${actionName} akses akun staf ${staff.name}?`,
      confirmText: staff.is_active ? "Nonaktifkan" : "Aktifkan",
      isDanger: staff.is_active,
    });
    if (!ok) return;

    api
      .post(`/admin/staff/${staff.id}/toggle-status`)
      .then((res) => {
        toast.success(res.data?.message || "Status staf berhasil diperbarui");
        fetchData();
      })
      .catch((err) => toast.error(errorMessage(err)));
  }

  async function handleToggleCustomerStatus(cust) {
    const actionName = cust.is_active ? "memblokir" : "membuka blokir";
    const ok = await confirm({
      title: "Ubah Status Pelanggan",
      message: `Yakin ingin ${actionName} akun pelanggan ${cust.name}?`,
      confirmText: cust.is_active ? "Blokir" : "Buka Blokir",
      isDanger: cust.is_active,
    });
    if (!ok) return;

    api
      .post(`/admin/customers/${cust.id}/toggle-status`)
      .then((res) => {
        toast.success(res.data?.message || "Status pelanggan diperbarui");
        fetchData();
      })
      .catch((err) => toast.error(errorMessage(err)));
  }

  function openRoleModal(staff) {
    setSelectedStaff(staff);
    setNewRole(staff.role);
    setRoleModalOpen(true);
  }

  function handleRoleChange() {
    if (!selectedStaff) return;
    setSubmitting(true);
    api
      .put(`/admin/staff/${selectedStaff.id}/role`, { role: newRole })
      .then((res) => {
        toast.success(res.data?.message || "Role berhasil diubah");
        setRoleModalOpen(false);
        fetchData();
      })
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setSubmitting(false));
  }

  function openCodeModal(staff) {
    setCodeStaff(staff);
    setCodeInput(staff.employee_code || "");
  }

  function saveEmployeeCode(payload) {
    setSubmitting(true);
    api
      .put(`/admin/staff/${codeStaff.id}/employee-code`, payload)
      .then((res) => {
        toast.success(res.data?.message || "Kode karyawan disimpan");
        setCodeStaff(null);
        fetchData();
      })
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setSubmitting(false));
  }

  function handleCreateStaff(e) {
    e.preventDefault();
    setSubmitting(true);
    api
      .post("/admin/staff", createForm)
      .then((res) => {
        toast.success(res.data?.message || "Pegawai internal berhasil ditambahkan", { duration: 8000 });
        setCreateModalOpen(false);
        setCreateForm({
          name: "",
          username: "",
          email: "",
          password: "password123",
          phone: "",
          role: "store_staff",
          branch_id: "",
        });
        fetchData();
      })
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setSubmitting(false));
  }

  const staffColumns = [
    {
      key: "name",
      label: "Pegawai & Identitas",
      render: (s) => (
        <div>
          <p className="font-bold text-ink">{s.name}</p>
          <p className="text-xs text-ink-muted">
            @{s.username} · {s.email}
          </p>
        </div>
      ),
    },
    {
      key: "role",
      label: "Role Staf (OAS)",
      render: (s) => (
        <Badge status={s.role === "super_admin" ? "danger" : "info"}>
          {STAFF_ROLE_LABELS[s.role] || s.role}
        </Badge>
      ),
    },
    {
      key: "employee_code",
      label: "Kode Karyawan",
      render: (s) =>
        s.role !== "store_staff" ? (
          <span className="text-xs text-ink-muted">-</span>
        ) : s.employee_code ? (
          <span className="font-mono text-xs font-bold tabular-nums text-ink">{s.employee_code}</span>
        ) : (
          <span className="text-xs text-ink-muted">Belum ada</span>
        ),
    },
    {
      key: "is_active",
      label: "Status Akses",
      render: (s) => (
        <Badge status={s.is_active ? "completed" : "danger"}>
          {s.is_active ? "Aktif" : "Dinonaktifkan"}
        </Badge>
      ),
    },
    {
      key: "created_at",
      label: "Terdaftar",
      render: (s) => (
        <span className="text-xs text-ink-muted whitespace-nowrap tabular-nums">
          {formatDateTime(s.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (s) => (
        <RowActions
          primary={{ label: "Ubah Role", onClick: () => openRoleModal(s) }}
          items={[
            { label: "Atur Kode Karyawan", hidden: s.role !== "store_staff", onClick: () => openCodeModal(s) },
            {
              label: s.is_active ? "Nonaktifkan Akun" : "Aktifkan Akun",
              danger: s.is_active,
              onClick: () => handleToggleStaffStatus(s),
            },
          ]}
        />
      ),
    },
  ];

  const customerColumns = [
    {
      key: "name",
      label: "Pelanggan & Email",
      render: (c) => (
        <div>
          <p className="font-bold text-ink">{c.name}</p>
          <p className="text-xs text-ink-muted">{c.email}</p>
        </div>
      ),
    },
    {
      key: "phone",
      label: "Nomor HP",
      render: (c) => <span className="text-ink-secondary tabular-nums">{c.phone || "-"}</span>,
    },
    {
      key: "is_active",
      label: "Status Akun",
      render: (c) => (
        <Badge status={c.is_active ? "completed" : "danger"}>
          {c.is_active ? "Aktif" : "Diblokir"}
        </Badge>
      ),
    },
    {
      key: "created_at",
      label: "Bergabung",
      render: (c) => (
        <span className="text-xs text-ink-muted whitespace-nowrap tabular-nums">
          {formatDateTime(c.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (c) => (
        <RowActions
          primary={{
            label: c.is_active ? "Blokir Akun" : "Buka Blokir",
            onClick: () => handleToggleCustomerStatus(c),
          }}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Pengguna & Akses"
        description="Direktori staf internal OAS (Role & RBAC) serta pemantauan akun pelanggan Focalpoint.pro."
        onRefresh={fetchData}
        loading={loading}
        actions={
          activeTab === "staff" ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setCreateModalOpen(true)}
            >
              <UserPlus size={14} aria-hidden="true" />
              <span>Tambah Pegawai Internal</span>
            </Button>
          ) : null
        }
      />

      {/* Tab Selector */}
      <div
        className="flex flex-wrap gap-2 border-b border-line pb-3"
        role="tablist"
        aria-label="Pilih direktori pengguna"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "staff"}
          onClick={() => {
            setActiveTab("staff");
            setSearch("");
            setRoleFilter("");
          }}
          className={`px-4 py-2 rounded-sm text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "staff"
              ? "bg-ink text-white"
              : "bg-surface border border-line text-ink-secondary hover:text-ink"
          }`}
        >
          Pegawai Internal OAS ({staffList.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "customers"}
          onClick={() => {
            setActiveTab("customers");
            setSearch("");
            setRoleFilter("");
          }}
          className={`px-4 py-2 rounded-sm text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "customers"
              ? "bg-ink text-white"
              : "bg-surface border border-line text-ink-secondary hover:text-ink"
          }`}
        >
          Direktori Pelanggan ({customerList.length})
        </button>
      </div>

      {/* Filter & Search Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface p-3.5"
      >
        <div className="relative flex-1 min-w-[220px]">
          <label htmlFor="user-search-input" className="sr-only">
            {activeTab === "staff" ? "Cari staf internal" : "Cari pelanggan"}
          </label>
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            id="user-search-input"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === "staff"
                ? "Cari nama, email, atau username staf..."
                : "Cari nama, email, atau nomor HP pelanggan..."
            }
            className="ot-input pl-9 text-xs"
          />
        </div>

        {activeTab === "staff" && (
          <div>
            <label htmlFor="user-role-filter" className="sr-only">
              Filter role staf
            </label>
            <select
              id="user-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="ot-input w-auto text-xs"
            >
              <option value="">Semua Role Staf (OAS)</option>
              <option value="super_admin">Super Admin</option>
              <option value="manager">Manager Retail</option>
              <option value="finance">Finance Controller</option>
              <option value="warehouse_staff">Warehouse Staff</option>
              <option value="store_staff">Store Staff</option>
              <option value="executive">Owner / Executive</option>
            </select>
          </div>
        )}

        <Button type="submit" variant="secondary" size="sm">
          Cari Data
        </Button>
      </form>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-status-danger/30 bg-status-danger/10 px-4 py-3 text-xs text-status-danger"
        >
          <span>{error}</span>
          <Button type="button" size="sm" variant="secondary" onClick={fetchData}>
            Coba lagi
          </Button>
        </div>
      )}

      {activeTab === "staff" ? (
        <DataTable
          columns={staffColumns}
          rows={staffList}
          loading={loading}
          pageSize={25}
          emptyTitle="Tidak ada staf ditemukan"
          emptyDescription="Coba ubah kata kunci pencarian atau filter role."
        />
      ) : (
        <DataTable
          columns={customerColumns}
          rows={customerList}
          loading={loading}
          pageSize={25}
          emptyTitle="Tidak ada pelanggan ditemukan"
          emptyDescription="Belum ada akun pelanggan yang sesuai dengan pencarian Anda."
        />
      )}

      {/* Modal: Atur Kode Karyawan (check-in kasir/presensi) */}
      <Modal
        open={Boolean(codeStaff)}
        onClose={() => setCodeStaff(null)}
        title="Atur Kode Karyawan"
        description={codeStaff ? `Kode check-in kasir untuk ${codeStaff.name}. Format F001, unik per pegawai.` : ""}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setCodeStaff(null)}>
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={submitting}
              disabled={submitting || !/^F\d{3,6}$/.test(codeInput)}
              onClick={() => saveEmployeeCode({ employee_code: codeInput })}
            >
              Simpan Kode
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <label htmlFor="employee-code" className="block text-xs font-semibold text-ink">
            Kode karyawan
          </label>
          <input
            id="employee-code"
            autoCapitalize="characters"
            maxLength={7}
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^F0-9]/g, ""))}
            className="ot-input w-full font-mono tabular-nums"
            placeholder="mis. F001"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" disabled={submitting} onClick={() => saveEmployeeCode({ generate: true })}>
              <Dices size={14} aria-hidden="true" />
              <span>Pakai nomor berikutnya</span>
            </Button>
            {codeStaff?.employee_code && (
              <Button type="button" variant="secondary" disabled={submitting} onClick={() => saveEmployeeCode({ employee_code: "" })}>
                Hapus kode
              </Button>
            )}
          </div>
          <p className="text-xs text-ink-muted">
            Tanpa kode, pegawai tidak dapat memakai kodenya untuk check-in. Kode lama langsung tidak berlaku setelah diganti.
          </p>
        </div>
      </Modal>

      {/* Modal 1: Ubah Role Staf OAS */}
      <Modal
        open={roleModalOpen && Boolean(selectedStaff)}
        onClose={() => setRoleModalOpen(false)}
        title="Ubah Hak Akses Role Staf"
        description={
          selectedStaff
            ? `Perbarui penugasan role untuk ${selectedStaff.name} (@${selectedStaff.username})`
            : ""
        }
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setRoleModalOpen(false)}>
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={submitting}
              disabled={submitting}
              onClick={handleRoleChange}
            >
              {submitting ? "Menyimpan..." : "Simpan Perubahan Role"}
            </Button>
          </>
        }
      >
        <div className="space-y-2" role="radiogroup" aria-label="Pilih role staf">
          {Object.entries(STAFF_ROLE_LABELS).map(([rKey, rLabel]) => (
            <label
              key={rKey}
              className={`flex items-center gap-3 p-3 rounded-sm border cursor-pointer transition-colors ${
                newRole === rKey
                  ? "border-ink bg-surface-muted"
                  : "border-line bg-surface hover:border-line-strong"
              }`}
            >
              <input
                type="radio"
                name="roleOption"
                value={rKey}
                checked={newRole === rKey}
                onChange={(e) => setNewRole(e.target.value)}
                className="accent-[var(--color-accent)]"
              />
              <div>
                <p className="text-xs font-bold text-ink">{rLabel}</p>
                <p className="text-xs text-ink-muted font-mono">Kode role: {rKey}</p>
              </div>
            </label>
          ))}
        </div>
      </Modal>

      {/* Modal 2: Tambah Pegawai Internal Baru */}
      <Modal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Tambah Pegawai Internal (OAS Staff)"
        description="Buat akun staf baru untuk operasional toko retail, gudang, atau keuangan."
        size="lg"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div>
            <label htmlFor="staff-create-name" className="block text-xs font-semibold text-ink mb-1.5">
              Nama Lengkap <span className="text-accent">*</span>
            </label>
            <input
              id="staff-create-name"
              type="text"
              required
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              placeholder="Contoh: Budi Santoso"
              className="ot-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="staff-create-username"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Username <span className="text-accent">*</span>
              </label>
              <input
                id="staff-create-username"
                type="text"
                required
                value={createForm.username}
                onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                placeholder="budi_staff"
                className="ot-input"
              />
            </div>
            <div>
              <label
                htmlFor="staff-create-email"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Email Resmi <span className="text-accent">*</span>
              </label>
              <input
                id="staff-create-email"
                type="email"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                placeholder="budi@focalpoint.pro"
                className="ot-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="staff-create-phone"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Nomor Handphone
              </label>
              <input
                id="staff-create-phone"
                type="tel"
                value={createForm.phone}
                onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                placeholder="08123456789"
                className="ot-input tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="staff-create-password"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Password Default <span className="text-accent">*</span>
              </label>
              <input
                id="staff-create-password"
                type="text"
                required
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                className="ot-input font-mono"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="staff-create-role"
              className="block text-xs font-semibold text-ink mb-1.5"
            >
              Penugasan Role Staf <span className="text-accent">*</span>
            </label>
            <select
              id="staff-create-role"
              value={createForm.role}
              onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })}
              className="ot-input"
            >
              <option value="store_staff">Operational Staff (Katalog &amp; Click &amp; Collect)</option>
              <option value="warehouse_staff">Warehouse Staff (Stok Fisik, Packing &amp; Resi)</option>
              <option value="finance">Finance Controller (PO Supplier &amp; Refund)</option>
              <option value="manager">Manager Retail (MIS &amp; Approval)</option>
              <option value="super_admin">Super Administrator (RBAC Penuh)</option>
              <option value="executive">Owner / Executive (Dashboard EIS)</option>
            </select>
          </div>

          <div className="pt-4 border-t border-line flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
              {submitting ? "Membuat..." : "Buat Akun Pegawai"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
