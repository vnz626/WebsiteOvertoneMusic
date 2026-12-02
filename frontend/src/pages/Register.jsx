import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import api from "../api";
import { useAuth, homeForRole } from "../auth/AuthContext";
import Button from "../components/ui/Button";
import { errorMessage } from "../utils/format";
import useDocumentTitle from "../hooks/useDocumentTitle";

export default function Register() {
  useDocumentTitle("Daftar Akun");

  const [form, setForm] = useState({ name: "", email: "", phone: "", address: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const update = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setFieldErrors((prev) => {
      if (!prev[k]) return prev;
      const next = { ...prev };
      delete next[k];
      return next;
    });
  };

  function validateForm() {
    const errs = {};
    if (form.name.trim().length < 2) errs.name = "Nama lengkap minimal 2 karakter.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errs.email = "Masukkan alamat email yang valid.";
    }
    const cleanPhone = form.phone.replace(/[\s\-().]/g, "");
    if (!/^(\+62|62|0)8[0-9]{7,12}$/.test(cleanPhone)) {
      errs.phone = "Gunakan nomor WhatsApp Indonesia valid (mis. 081234567890).";
    }
    if (form.password.length < 6) errs.password = "Password minimal 6 karakter.";
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function submit(e) {
    e.preventDefault();
    if (!validateForm()) return;
    setLoading(true);
    try {
      const res = await api.post("/auth/register", {
        ...form,
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
      });
      const role = login(res.data);
      toast.success("Akun berhasil didaftarkan!");
      navigate(homeForRole(role), { replace: true });
    } catch (err) {
      toast.error(errorMessage(err, "Pendaftaran akun gagal"));
    } finally {
      setLoading(false);
    }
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
            Daftar Akun Pelanggan
          </h1>
          <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
            Buat akun untuk berbelanja, melacak pesanan, dan mengelola klaim garansi.
          </p>
        </div>

        <form onSubmit={submit} noValidate className="space-y-3.5">
          <div>
            <label htmlFor="register-name" className="block text-xs font-semibold text-ink mb-1.5">
              Nama Lengkap <span className="text-accent-strong">*</span>
            </label>
            <input
              id="register-name"
              type="text"
              aria-invalid={Boolean(fieldErrors.name)}
              className={`w-full rounded-full border bg-white/85 px-4 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none transition-all ${
                fieldErrors.name ? "border-rose-500" : "border-ink/15 focus:border-accent"
              }`}
              placeholder="Contoh: Hendra Wijaya"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              autoComplete="name"
            />
            {fieldErrors.name && (
              <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-email" className="block text-xs font-semibold text-ink mb-1.5">
              Alamat Email <span className="text-accent-strong">*</span>
            </label>
            <input
              id="register-email"
              type="email"
              aria-invalid={Boolean(fieldErrors.email)}
              className={`w-full rounded-full border bg-white/85 px-4 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none transition-all ${
                fieldErrors.email ? "border-rose-500" : "border-ink/15 focus:border-accent"
              }`}
              placeholder="nama@email.com"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              autoComplete="email"
            />
            {fieldErrors.email && (
              <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-phone" className="block text-xs font-semibold text-ink mb-1.5">
              Nomor WhatsApp / HP <span className="text-accent-strong">*</span>
            </label>
            <input
              id="register-phone"
              type="tel"
              aria-invalid={Boolean(fieldErrors.phone)}
              className={`w-full rounded-full border bg-white/85 px-4 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none transition-all tabular-nums ${
                fieldErrors.phone ? "border-rose-500" : "border-ink/15 focus:border-accent"
              }`}
              placeholder="081234567890"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              autoComplete="tel"
            />
            {fieldErrors.phone && (
              <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                {fieldErrors.phone}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-address" className="block text-xs font-semibold text-ink mb-1.5">
              Alamat Pengiriman (Opsional)
            </label>
            <input
              id="register-address"
              type="text"
              className="w-full rounded-full border border-ink/15 bg-white/85 px-4 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-white focus:outline-none transition-all"
              placeholder="Jalan, kota, kode pos"
              value={form.address}
              onChange={(e) => update("address", e.target.value)}
              autoComplete="street-address"
            />
          </div>

          <div>
            <label htmlFor="register-password" className="block text-xs font-semibold text-ink mb-1.5">
              Password <span className="text-accent-strong">*</span>
            </label>
            <div className="relative">
              <input
                id="register-password"
                type={showPassword ? "text" : "password"}
                aria-invalid={Boolean(fieldErrors.password)}
                className={`w-full rounded-full border bg-white/85 pl-4 pr-10 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:bg-white focus:outline-none transition-all ${
                  fieldErrors.password ? "border-rose-500" : "border-ink/15 focus:border-accent"
                }`}
                placeholder="Minimal 6 karakter"
                value={form.password}
                onChange={(e) => update("password", e.target.value)}
                autoComplete="new-password"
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
            {loading ? "Mendaftarkan Akun..." : "Daftar Akun Sekarang"}
          </Button>
        </form>

        <div className="mt-6 border-t border-ink/10 pt-4 text-center">
          <p className="text-xs text-ink-secondary">
            Sudah memiliki akun?{" "}
            <Link to="/login" className="font-bold text-ink underline hover:text-accent-strong">
              Masuk di Sini
            </Link>
          </p>
          <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-secondary">
            <ShieldCheck size={13} className="text-emerald-600" aria-hidden="true" />
            <span>Data akun digunakan untuk pesanan &amp; garansi resmi</span>
          </div>
        </div>
      </div>
    </div>
  );
}
