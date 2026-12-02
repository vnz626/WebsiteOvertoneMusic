import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ChevronDown, Eye, EyeOff, ShieldCheck, UserCheck, Zap } from "lucide-react";
import api from "../api";
import { useAuth, homeForRole } from "../auth/AuthContext";
import Button from "../components/ui/Button";
import { errorMessage } from "../utils/format";
import useDocumentTitle from "../hooks/useDocumentTitle";

const DEMO_STAFF = [
  { label: "Admin", email: "admin@focalpoint.pro" },
  { label: "Manager", email: "manager@focalpoint.pro" },
  { label: "Finance", email: "finance@focalpoint.pro" },
  { label: "Warehouse", email: "warehouse@focalpoint.pro" },
  { label: "Store", email: "store@focalpoint.pro" },
  { label: "Owner", email: "owner@focalpoint.pro" },
];

export default function Login() {
  useDocumentTitle("Masuk");

  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const update = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setFieldErrors((prev) => {
      if (!prev[k]) return prev;
      const next = { ...prev };
      delete next[k];
      return next;
    });
  };

  async function doLogin(credentials, toastLabel) {
    setError("");
    setLoading(true);
    try {
      const res = await api.post("/auth/login", credentials);
      const role = login(res.data);
      toast.success(toastLabel || "Berhasil masuk!");
      navigate(location.state?.from || homeForRole(role), { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      const msg =
        status === 401
          ? "Email atau password salah."
          : errorMessage(err, "Email atau password salah.");
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!form.email.trim()) errs.email = "Masukkan email atau username.";
    if (!form.password) errs.password = "Masukkan password.";
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    doLogin({ email: form.email.trim(), password: form.password });
  }

  return (
    <div className="flex min-h-[calc(100vh-72px)] items-center justify-center p-4 sm:p-6 fp-home-canvas text-ink">
      <div className="fp-glass-card w-full max-w-md !p-8 sm:!p-10 !rounded-3xl shadow-xl relative overflow-hidden">
        <div className="text-center mb-6">
          <Link to="/" className="inline-flex flex-col items-center group mb-3 select-none">
            <span className="font-display text-3xl font-bold tracking-tight text-ink leading-none">
              Focalpoint<span className="text-accent">.pro</span>
            </span>
          </Link>
          <h1 className="mt-2 text-lg font-display font-bold text-ink">
            Masuk ke Akun
          </h1>
          <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
            Kelola pesanan, wishlist, dan garansi perangkat Anda.
          </p>
        </div>

        <form onSubmit={submit} noValidate className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="login-email-input" className="block text-xs font-semibold text-ink mb-1.5">
              Email atau Username
            </label>
            <input
              id="login-email-input"
              type="text"
              aria-invalid={Boolean(fieldErrors.email)}
              className={`w-full rounded-full border bg-white/85 px-4 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none transition-all ${
                fieldErrors.email ? "border-rose-500" : "border-ink/15 focus:border-accent"
              }`}
              placeholder="nama@email.com"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              autoComplete="username"
            />
            {fieldErrors.email && (
              <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="login-password-input" className="block text-xs font-semibold text-ink mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password-input"
                type={showPassword ? "text" : "password"}
                aria-invalid={Boolean(fieldErrors.password)}
                className={`w-full rounded-full border bg-white/85 pl-4 pr-10 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none transition-all ${
                  fieldErrors.password ? "border-rose-500" : "border-ink/15 focus:border-accent"
                }`}
                placeholder="Masukkan password"
                value={form.password}
                onChange={(e) => update("password", e.target.value)}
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
            {fieldErrors.password && (
              <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full !rounded-full !bg-accent hover:!bg-accent-hover !shadow-lg text-white font-bold"
            loading={loading}
            disabled={loading}
          >
            {loading ? "Memproses..." : "Masuk Sekarang"}
          </Button>
        </form>

        {/* Accordion Akun Demo (tertutup secara default) */}
        <div className="mt-6 rounded-2xl border border-ink/10 bg-white/70 overflow-hidden">
          <button
            type="button"
            aria-expanded={demoOpen}
            onClick={() => setDemoOpen((o) => !o)}
            className="w-full flex items-center justify-between px-4 py-3 text-left text-xs font-bold text-ink hover:bg-white/80 transition-colors cursor-pointer"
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
            <div className="px-4 pb-4 pt-1 space-y-3 border-t border-ink/10">
              <div className="flex items-center justify-between text-[11px] text-ink-secondary">
                <span>Pelanggan</span>
                <span className="font-mono tabular-nums">pwd: password123</span>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setForm({ email: "customer@focalpoint.pro", password: "password123" });
                  doLogin(
                    { email: "customer@focalpoint.pro", password: "password123" },
                    "Masuk sebagai Demo Pelanggan"
                  );
                }}
                className="w-full flex items-center justify-between rounded-full border border-ink/15 bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent transition-all shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <UserCheck size={14} className="text-accent-strong" aria-hidden="true" />
                  <span>Pelanggan</span>
                </span>
                <span className="text-[11px] font-mono text-ink-secondary">
                  customer@focalpoint.pro
                </span>
              </button>

              <div>
                <p className="text-[11px] text-ink-secondary mb-1.5">Staf Operasional &amp; EIS</p>
                <div className="flex flex-wrap gap-1.5">
                  {DEMO_STAFF.map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setForm({ email: d.email, password: "password123" });
                        doLogin(
                          { email: d.email, password: "password123" },
                          `Masuk sebagai ${d.label}`
                        );
                      }}
                      className="rounded-full border border-ink/15 bg-white px-2.5 py-1 text-xs font-semibold text-ink-secondary hover:border-accent hover:text-ink transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 border-t border-ink/10 pt-4 text-center">
          <p className="text-xs text-ink-secondary">
            Belum memiliki akun?{" "}
            <Link to="/register" className="font-bold text-ink underline hover:text-accent-strong">
              Daftar Akun Baru
            </Link>
          </p>
          <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-secondary">
            <ShieldCheck size={13} className="text-emerald-600" aria-hidden="true" />
            <span>Focalpoint.pro</span>
          </div>
        </div>
      </div>
    </div>
  );
}
