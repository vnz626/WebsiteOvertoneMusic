import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Search,
  BookOpen,
  MessageCircleQuestion,
  ChevronRight,
  MessageCircle,
  Send,
  CheckCircle2,
  MapPin,
  Stethoscope,
  ArrowRight,
  Info,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { errorMessage } from "../../utils/format";
import useDocumentTitle from "../../hooks/useDocumentTitle";

const RETUR_POLICY = {
  title: "Kebijakan Retur & Garansi",
  body: "Produk baru dilengkapi kartu garansi resmi merek selama 12 bulan sesuai ketentuan pabrikan. Pengajuan retur dapat dilakukan dalam 7 hari setelah pesanan diterima melalui halaman Riwayat Pesanan jika unit mengalami kendala fungsi atau cacat fisik saat penerimaan.",
};

const POLICY_TABS = [
  { key: "tentang-kami", label: "Tentang Kami" },
  { key: "syarat-ketentuan", label: "Syarat & Ketentuan" },
  { key: "kebijakan-retur", label: "Kebijakan Retur & Garansi" },
  { key: "privasi", label: "Kebijakan Privasi" },
];

const INFO_PAGES = {
  "tentang-kami": {
    title: "Tentang Focalpoint.pro",
    body: "Focalpoint.pro menyediakan kamera sinema, lensa prime, stabilizer, pencahayaan studio, monitor lapangan, dan audio produksi untuk kreator maupun tim produksi. Selain pemesanan online, pelanggan dapat mencoba unit langsung atau mengambil pesanan di lima showroom kami (Senayan City, PIK Avenue, Bandung, Surabaya, dan Bali).",
  },
  "syarat-ketentuan": {
    title: "Syarat & Ketentuan",
    body: "Seluruh harga pada katalog tampil dalam Rupiah (IDR). Pesanan diproses setelah pembayaran tercatat lunas melalui metode pembayaran yang dipilih saat checkout. Untuk pesanan Ambil di Toko, harap menunjukkan Kode Pengambilan (Pickup Pass) saat datang ke cabang.",
  },
  "kebijakan-retur": RETUR_POLICY,
  "retur-garansi": RETUR_POLICY,
  privasi: {
    title: "Kebijakan Privasi",
    body: "Data akun, alamat pengiriman, dan riwayat pesanan pelanggan hanya digunakan untuk pemrosesan transaksi, penerbitan bukti ambil toko, layanan retur, dan notifikasi status pesanan di Focalpoint.pro.",
  },
};

const BRANCH_WHATSAPP = [
  { name: "Showroom Senayan City", city: "Jakarta Pusat", phone: "6281119002821" },
  { name: "Showroom PIK Avenue", city: "Jakarta Utara", phone: "6281119002822" },
  { name: "Showroom Dago", city: "Bandung", phone: "6281119002823" },
  { name: "Showroom Tunjungan Plaza 6", city: "Surabaya", phone: "6281119002824" },
  { name: "Showroom Seminyak", city: "Bali", phone: "6281119002825" },
];

export default function Knowledge() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [articles, setArticles] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [expandedArticleId, setExpandedArticleId] = useState(null);

  const infoSlug = searchParams.get("info");
  const normalizedInfoKey = infoSlug === "retur-garansi" ? "kebijakan-retur" : infoSlug;
  const activeInfo = normalizedInfoKey ? INFO_PAGES[normalizedInfoKey] : null;

  useDocumentTitle(
    activeInfo ? activeInfo.title : "Bantuan & Kebijakan",
    "Pusat bantuan, panduan penggunaan perangkat, FAQ, kebijakan retur, dan kontak WhatsApp cabang Focalpoint.pro."
  );

  const [ticketForm, setTicketForm] = useState({
    name: "",
    contact: "",
    invoice_code: "",
    subject: "",
    message: "",
  });
  const [sendingTicket, setSendingTicket] = useState(false);
  const [submittedTicketNumber, setSubmittedTicketNumber] = useState(null);

  useEffect(() => {
    Promise.all([
      api.get("/kms/articles").then((r) => setArticles(r.data.data || [])).catch(() => setArticles([])),
      api.get("/kms/faqs").then((r) => setFaqs(r.data.data || [])).catch(() => setFaqs([])),
    ]).finally(() => setLoading(false));

    if (window.location.hash === "#bantuan") {
      setTimeout(() => {
        document.getElementById("bantuan")?.scrollIntoView({ behavior: "smooth" });
      }, 150);
    }
  }, []);

  async function handleSubmitTicket(e) {
    e.preventDefault();
    if (!ticketForm.name.trim() || !ticketForm.contact.trim()) {
      toast.error("Nama dan kontak (email/WhatsApp) wajib diisi.");
      return;
    }
    if (ticketForm.message.trim().length < 10) {
      toast.error("Pesan minimal 10 karakter.");
      return;
    }
    setSendingTicket(true);
    try {
      const res = await api.post("/kms/support", {
        name: ticketForm.name.trim(),
        contact: ticketForm.contact.trim(),
        invoice_code: ticketForm.invoice_code.trim() || undefined,
        subject: ticketForm.subject.trim() || undefined,
        message: ticketForm.message.trim(),
      });
      setSubmittedTicketNumber(res.data?.ticket_number || `#${res.data?.id}`);
      setTicketForm({ name: "", contact: "", invoice_code: "", subject: "", message: "" });
      toast.success("Tiket bantuan berhasil dikirim.");
    } catch (err) {
      toast.error(errorMessage(err, "Gagal mengirim tiket bantuan"));
    } finally {
      setSendingTicket(false);
    }
  }

  const search = (e) => {
    if (e) e.preventDefault();
    if (!q.trim()) {
      api.get("/kms/articles").then((r) => setArticles(r.data.data || []));
      return;
    }
    api.get(`/kms/articles?q=${encodeURIComponent(q)}`).then((r) => setArticles(r.data.data || []));
  };

  return (
    <div className="min-h-screen fp-home-canvas pb-24 px-4 sm:px-6 lg:px-12 pt-8">
      <div className="mx-auto max-w-[1440px]">

        {/* Header Frosted Glass Box */}
        <div className="fp-glass-card !p-8 sm:!p-10 mb-8">
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-ink mt-1.5">
            Pusat Bantuan &amp; Panduan Focalpoint.pro
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-ink-secondary max-w-2xl leading-relaxed">
            Panduan pembelian kamera dan perlengkapan produksi, pengambilan di showroom, garansi resmi 12 bulan, hingga pengajuan retur 7 hari.
          </p>

          {/* Search Box */}
          <form onSubmit={search} className="mt-6 flex max-w-xl gap-2.5">
            <div className="relative flex-1">
              <label htmlFor="kms-public-search" className="sr-only">Cari artikel bantuan atau FAQ</label>
              <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-secondary" aria-hidden="true" />
              <input
                id="kms-public-search"
                type="search"
                className="h-10 w-full rounded-full border border-white/80 bg-white/80 pl-11 pr-4 text-xs font-medium text-ink placeholder:text-ink-secondary/80 focus:border-accent focus:bg-white focus:outline-none transition-all shadow-xs"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari artikel bantuan, garansi, atau FAQ..."
              />
            </div>
            <button type="submit" className="fp-btn-glass-primary !py-2 !px-5 !text-xs shrink-0">
              Cari Solusi
            </button>
          </form>
        </div>

        {/* Tab Kebijakan & Kartu Informasi (?info=...) */}
        <section aria-label="Informasi dan Kebijakan Toko" className="mb-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Daftar kebijakan">
            {POLICY_TABS.map((tab) => {
              const selected = normalizedInfoKey === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSearchParams(selected ? {} : { info: tab.key })}
                  className={`rounded-full border px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    selected
                      ? "border-ink bg-ink text-white shadow-xs"
                      : "border-ink/15 bg-white/80 text-ink hover:border-accent hover:text-accent-strong"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeInfo && (
            <div className="fp-glass-card !p-6 sm:!p-7 border-accent/30">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent-strong">
                  <Info size={18} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-ink">
                    {activeInfo.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary max-w-3xl">
                    {activeInfo.body}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Kartu Pintas: Cek Masalah Gear (Troubleshooter ES) */}
        <div className="mb-8 rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
              <Stethoscope size={20} aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Cek masalah gear
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-ink-secondary">
                Diagnosa kendala kamera, lensa, gimbal, atau audio Anda sebelum membawa unit ke showroom.
              </p>
            </div>
          </div>
          <Link
            to="/troubleshoot"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-on hover:bg-accent-hover transition-colors"
          >
            <span>Buka Troubleshooter</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        {/* 2-Column Content: Articles & FAQ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* Kolom Kiri: Panduan & Artikel (col 7) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-2 border-b border-ink/10 pb-3">
              <BookOpen size={18} className="text-accent-strong" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-ink">
                Artikel &amp; Panduan Penggunaan
              </h2>
            </div>

            {loading ? (
              <div className="space-y-3" role="status" aria-busy="true">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-28 rounded-2xl bg-white/60 skeleton" />
                ))}
              </div>
            ) : articles.length === 0 ? (
              <div className="fp-glass-card !p-8 text-center text-xs text-ink-secondary">
                Tidak ada artikel yang cocok dengan kata kunci pencarian Anda.
              </div>
            ) : (
              <div className="space-y-4">
                {articles.map((a) => {
                  const isOpen = expandedArticleId === a.id;
                  return (
                    <article
                      key={a.id}
                      className="fp-glass-card !p-5 hover:border-accent/40 transition-all"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedArticleId(isOpen ? null : a.id)}
                        aria-expanded={isOpen}
                        className="w-full text-left"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-accent-strong">
                              {a.category || "Panduan"}
                            </span>
                            <h3 className="font-display font-bold text-ink text-sm mt-0.5">
                              {a.title}
                            </h3>
                          </div>
                          <ChevronRight
                            size={16}
                            className={`text-ink-secondary shrink-0 mt-1 transition-transform ${
                              isOpen ? "rotate-90 text-accent-strong" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 whitespace-pre-line text-xs text-ink-secondary leading-relaxed max-w-[65ch]">
                          {isOpen
                            ? a.content
                            : `${a.content?.slice(0, 220) || ""}${
                                (a.content?.length || 0) > 220 ? "..." : ""
                              }`}
                        </p>
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Kolom Kanan: FAQ (col 5) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-ink/10 pb-3">
              <MessageCircleQuestion size={18} className="text-accent-strong" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-ink">
                Pertanyaan Umum (FAQ)
              </h2>
            </div>

            {loading ? (
              <div className="space-y-3" role="status" aria-busy="true">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-white/60 skeleton" />
                ))}
              </div>
            ) : faqs.length === 0 ? (
              <div className="fp-glass-card !p-8 text-center text-xs text-ink-secondary">
                Belum ada pertanyaan umum yang terdaftar.
              </div>
            ) : (
              <div className="space-y-3.5">
                {faqs.map((f) => (
                  <article
                    key={f.id}
                    className="fp-glass-card !p-5"
                  >
                    <h3 className="font-display font-bold text-ink text-xs sm:text-sm">
                      {f.question}
                    </h3>
                    <p className="mt-2 text-xs text-ink-secondary leading-relaxed border-t border-ink/10 pt-2">
                      {f.answer}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Bagian Bantuan: WhatsApp per Cabang + Form Tiket Bantuan */}
        <section id="bantuan" className="mt-12 fp-glass-card !p-6 sm:!p-8">
          <div className="border-b border-ink/10 pb-4 mb-6">
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ink">
              Masih butuh bantuan?
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-ink-secondary">
              Hubungi langsung showroom terdekat lewat WhatsApp atau kirim tiket bantuan agar staf toko menindaklanjuti kendala Anda.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Tombol WhatsApp per Cabang */}
            <div className="lg:col-span-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-ink">
                WhatsApp Showroom
              </h3>
              <div className="space-y-2.5">
                {BRANCH_WHATSAPP.map((br) => (
                  <a
                    key={br.phone}
                    href={`https://wa.me/${br.phone}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/75 px-4 py-3 text-xs hover:border-emerald-500/40 hover:bg-white transition-all shadow-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <MapPin size={15} className="text-accent-strong shrink-0" aria-hidden="true" />
                      <div>
                        <p className="font-bold text-ink">{br.name}</p>
                        <p className="text-[11px] text-ink-secondary">{br.city}</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-700 shrink-0">
                      <MessageCircle size={12} aria-hidden="true" />
                      Chat WA
                    </span>
                  </a>
                ))}
              </div>
            </div>

            {/* Form Kirim Tiket Bantuan */}
            <div className="lg:col-span-7">
              <h3 className="font-display text-sm font-bold text-ink mb-3">
                Kirim Tiket Bantuan
              </h3>

              {submittedTicketNumber ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-50/80 p-6 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>Tiket Bantuan Terkirim</span>
                  </div>
                  <p className="text-xs text-emerald-900">
                    Nomor tiket Anda:{" "}
                    <span className="font-mono font-bold">{submittedTicketNumber}</span>.
                    Tim staf toko kami akan menghubungi Anda melalui kontak yang dicantumkan.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmittedTicketNumber(null)}
                    className="fp-btn-glass-secondary !py-1.5 !px-4 !text-xs"
                  >
                    Kirim Tiket Lain
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="help-name" className="block font-bold text-ink mb-1">
                        Nama Lengkap *
                      </label>
                      <input
                        id="help-name"
                        type="text"
                        required
                        value={ticketForm.name}
                        onChange={(e) => setTicketForm({ ...ticketForm, name: e.target.value })}
                        placeholder="Nama Anda"
                        className="w-full rounded-xl border border-white/80 bg-white/85 px-3.5 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="help-contact" className="block font-bold text-ink mb-1">
                        Email atau WhatsApp *
                      </label>
                      <input
                        id="help-contact"
                        type="text"
                        required
                        value={ticketForm.contact}
                        onChange={(e) => setTicketForm({ ...ticketForm, contact: e.target.value })}
                        placeholder="email@contoh.com / 0812..."
                        className="w-full rounded-xl border border-white/80 bg-white/85 px-3.5 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="help-invoice" className="block font-bold text-ink mb-1">
                        Nomor Invoice (Opsional)
                      </label>
                      <input
                        id="help-invoice"
                        type="text"
                        value={ticketForm.invoice_code}
                        onChange={(e) => setTicketForm({ ...ticketForm, invoice_code: e.target.value })}
                        placeholder="Contoh: SWL-202604-..."
                        className="w-full rounded-xl border border-white/80 bg-white/85 px-3.5 py-2.5 text-xs text-ink font-mono focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="help-subject" className="block font-bold text-ink mb-1">
                        Subjek (Opsional)
                      </label>
                      <input
                        id="help-subject"
                        type="text"
                        value={ticketForm.subject}
                        onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                        placeholder="Topik pertanyaan atau kendala"
                        className="w-full rounded-xl border border-white/80 bg-white/85 px-3.5 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="help-message" className="block font-bold text-ink mb-1">
                      Pesan *
                    </label>
                    <textarea
                      id="help-message"
                      rows={4}
                      required
                      minLength={10}
                      maxLength={2000}
                      value={ticketForm.message}
                      onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
                      placeholder="Jelaskan pertanyaan atau kendala Anda (minimal 10 karakter)..."
                      className="w-full rounded-xl border border-white/80 bg-white/85 px-3.5 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={sendingTicket}
                    className="fp-btn-glass-primary !py-2.5 !px-5 !text-xs"
                  >
                    <Send size={13} aria-hidden="true" />
                    <span>{sendingTicket ? "Mengirim..." : "Kirim Tiket Bantuan"}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}
