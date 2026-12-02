import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ChevronDown, Eye, EyeOff, LogOut, ShieldCheck, Zap } from "lucide-react";
import api from "../api";
import { useAuth, homeForRole } from "../auth/AuthContext";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import { errorMessage } from "../utils/format";
import useDocumentTitle from "../hooks/useDocumentTitle";

const DEMO_INTERNAL_ROLES = [
  { label: "Super Admin", username: "admin", email: "admin@focalpoint.pro" },
  { label: "General Manager", username: "manager", email: "manager@focalpoint.pro" },
  { label: "Finance Controller", username: "finance", email: "finance@focalpoint.pro" },
  { label: "Warehouse Lead", username: "warehouse", email: "warehouse@focalpoint.pro" },
  { label: "Operational Staff", username: "store", email: "store@focalpoint.pro" },
  { label: "Owner / Executive (EIS)", username: "owner", email: "owner@focalpoint.pro" },
];

export default function InternalLogin() {
  useDocumentTitle("Portal Staf Internal");

  const [form, setForm] = useState({ username: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { isAuthenticated, role, user, login, logout } = useAuth();
  const navigate = useNavigate();

  const isInternalRole = Boolean(
    isAuthenticated &&
      role &&
      role !== "user" &&
      role !== "customer" &&
      homeForRole(role) !== "/products"
  );
  if (isInternalRole) {
    return <Navigate to={homeForRole(role)} replace />;
  }

  if (isAuthenticated) {
    return (
      <div className="flex min-h-[calc(100vh-72px)] items-center justify-center bg-canvas p-4 sm:p-6 text-ink">
        <Card className="w-full max-w-md border border-line bg-surface p-6 sm:p-8 text-center space-y-4">
          <span className="font-display text-xl font-bold tracking-tight text-ink">
            FOCALPOINT<span className="text-accent font-extrabold">.PRO</span>
          </span>
          <h1 className="text-lg font-display font-bold text-ink">
            Anda masuk sebagai pelanggan
          </h1>
          <p className="text-xs text-ink-secondary">
            Akun aktif saat ini (<strong className="text-ink">{user?.email || user?.name || "Pelanggan"}</strong>) hanya memiliki akses etalase pelanggan. Keluar terlebih dahulu untuk masuk sebagai staf internal.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <Button
              type="button"
              variant="primary"
              className="flex-1 justify-center"
              onClick={() => logout()}
            >
              <LogOut size={14} aria-hidden="true" />
              <span>Keluar</span>
            </Button>
            <Link
              to="/"
              className="inline-flex flex-1 items-center justify-center rounded-sm border border-line bg-surface px-4 py-2 text-xs font-bold text-ink hover:bg-surface-muted"
            >
              Kembali ke Beranda
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const update = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function doLogin(payload, toastLabel) {
    setError("");
    setLoading(true);
    try {
      const res = await api.post("/auth/admin/login", payload);
      const role = login(res.data);
      toast.success(toastLabel || "Login internal berhasil!");
      navigate(homeForRole(role), { replace: true });
    } catch (err) {
      const msg =
        err?.response?.status === 401
          ? "Username atau password salah."
          : errorMessage(err, "Username atau password salah.");
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    if (!form.username.trim() || !form.password) {
      setError("Username dan password wajib diisi.");
      return;
    }
    doLogin({ username: form.username.trim(), password: form.password });
  }

  return (
    <div className="flex min-h-[calc(100vh-72px)] items-center justify-center bg-canvas p-4 sm:p-6 text-ink">
      <Card className="w-full max-w-md border border-line bg-surface p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="inline-flex flex-col items-center mb-3">
            <span className="font-display text-2xl font-bold tracking-tight text-ink leading-none">
              FOCALPOINT<span className="text-accent font-extrabold">.PRO</span>
            </span>
          </div>
          <h1 className="mt-2 text-lg font-display font-bold text-ink">
            Portal Staf Operasional Internal
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Khusus Super Admin, General Manager, Finance, Warehouse &amp; Store Staff.
          </p>
        </div>

        <form onSubmit={submit} noValidate className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-sm border border-status-danger/30 bg-status-danger-bg px-3.5 py-2.5 text-xs text-status-danger font-medium"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="internal-username" className="block text-xs font-semibold text-ink mb-1.5">
              Username Staf Internal
            </label>
            <input
              id="internal-username"
              type="text"
              className="ot-input"
              placeholder="Username akun internal"
              value={form.username}
              onChange={(e) => update("username", e.target.value)}
              required
              autoComplete="username"
            />
          </div>

          <div>
            <label htmlFor="internal-password" className="block text-xs font-semibold text-ink mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="internal-password"
                type={showPassword ? "text" : "password"}
                className="ot-input pr-10"
                placeholder="Password staf"
                value={form.password}
                onChange={(e) => update("password", e.target.value)}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-secondary hover:text-ink p-1 cursor-pointer"
              >
                {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading} disabled={loading}>
            {loading ? "Memverifikasi..." : "Masuk ke Portal Internal"}
          </Button>
        </form>

        {/* Accordion Akun Demo (tertutup default) */}
        <div className="mt-6 rounded-sm border border-line bg-surface-muted overflow-hidden">
          <button
            type="button"
            aria-expanded={demoOpen}
            onClick={() => setDemoOpen((o) => !o)}
            className="w-full flex items-center justify-between px-4 py-3 text-left text-xs font-bold text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Zap size={13} className="text-accent-strong" aria-hidden="true" />
              <span>Akun demo</span>
            </span>
            <ChevronDown
              size={15}
              className={`text-ink-secondary transition-transform ${demoOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>

          {demoOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-line space-y-2">
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span>Pilih role staf</span>
                <span className="font-mono tabular-nums">pwd: password123</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {DEMO_INTERNAL_ROLES.map((d) => (
                  <button
                    key={d.label}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setForm({ username: d.username, password: "password123" });
                      doLogin(
                        { username: d.username, password: "password123" },
                        `Login berhasil sebagai ${d.label}!`
                      );
                    }}
                    className="flex items-center justify-between rounded-xs border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line-strong transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span>{d.label}</span>
                    <span className="text-[11px] text-ink-muted font-mono">{d.email}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 border-t border-line pt-4 text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs text-ink-muted">
            <ShieldCheck size={13} className="text-status-success" aria-hidden="true" />
            <span>OAS Internal Gateway</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
