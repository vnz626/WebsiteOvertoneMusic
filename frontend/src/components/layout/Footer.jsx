import { useState } from "react";
import { Link } from "react-router-dom";
import { Instagram, Youtube, Twitter, ChevronDown, Mail, MessageCircle } from "lucide-react";

const SOCIALS = [
  { label: "Instagram Focalpoint", href: "https://instagram.com", icon: Instagram },
  { label: "YouTube Focalpoint", href: "https://youtube.com", icon: Youtube },
  { label: "X Focalpoint", href: "https://x.com", icon: Twitter },
];

const SHOWROOMS = [
  { name: "Senayan City", city: "Jakarta Pusat", hours: "10:00 – 22:00 WIB" },
  { name: "PIK Avenue", city: "Jakarta Utara", hours: "10:00 – 22:00 WIB" },
  { name: "Dago", city: "Bandung", hours: "09:30 – 21:00 WIB" },
  { name: "Tunjungan Plaza 6", city: "Surabaya", hours: "10:00 – 22:00 WIB" },
  { name: "Seminyak", city: "Bali", hours: "10:00 – 21:30 WITA" },
];

const INFO_LINKS = [
  { label: "Tentang Kami", to: "/help?info=tentang-kami" },
  { label: "Syarat & Ketentuan", to: "/help?info=syarat-ketentuan" },
  { label: "Kebijakan Retur & Garansi", to: "/help?info=kebijakan-retur" },
  { label: "Kebijakan Privasi", to: "/help?info=privasi" },
];

const PAYMENT_METHODS = ["Transfer Bank (Virtual Account)", "QRIS", "Kartu Kredit/Debit", "E-Wallet"];

function FooterSection({ id, title, openId, onToggle, children }) {
  const isOpen = openId === id;
  return (
    <div className="border-b border-white/10 pb-3 md:border-b-0 md:pb-0">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between py-2 text-left md:hidden"
      >
        <span className="font-display text-sm font-bold text-white">{title}</span>
        <ChevronDown
          size={16}
          className={`text-white/70 transition-transform ${isOpen ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      <h2 className="hidden md:block font-display text-xs font-bold text-white">
        {title}
      </h2>

      <div className={`${isOpen ? "block" : "hidden"} pt-2 md:block md:pt-4`}>
        {children}
      </div>
    </div>
  );
}

export default function Footer() {
  const [openSection, setOpenSection] = useState("locations");

  function toggleSection(id) {
    setOpenSection((prev) => (prev === id ? null : id));
  }

  return (
    <footer className="mt-auto fp-dark-glass-section border-t border-white/15 text-white/75">
      <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-12 sm:px-6 lg:px-12 relative z-10">
        <div className="grid gap-6 md:grid-cols-12 md:gap-8">
          {/* Kolom 1: Focalpoint.pro */}
          <div className="md:col-span-3">
            <Link
              to="/"
              className="inline-flex items-center select-none"
              aria-label="Beranda Focalpoint.pro"
            >
              <span className="font-display text-2xl font-bold tracking-[-0.035em] text-white leading-none">
                Focalpoint<span className="text-accent font-extrabold">.pro</span>
              </span>
            </Link>
            <p className="mt-3 text-xs sm:text-sm leading-relaxed text-white/75">
              Toko peralatan kamera sinema, lensa, pencahayaan, dan audio produksi dengan lima cabang showroom di Indonesia.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              {SOCIALS.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white/80 transition-colors hover:border-accent hover:bg-accent hover:text-white"
                >
                  <Icon size={15} aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          {/* Kolom 2: Lokasi Toko */}
          <div className="md:col-span-4">
            <FooterSection
              id="locations"
              title="Lokasi Toko"
              openId={openSection}
              onToggle={toggleSection}
            >
              <ul className="space-y-2 text-xs">
                {SHOWROOMS.map((s) => (
                  <li key={s.name}>
                    <Link
                      to="/offline-stores"
                      className="flex flex-wrap items-baseline justify-between gap-2 text-white/80 hover:text-accent transition-colors"
                    >
                      <span className="font-medium">
                        {s.name} · {s.city}
                      </span>
                      <span className="text-white/55 tabular-nums">{s.hours}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </FooterSection>
          </div>

          {/* Kolom 3: Layanan Pelanggan */}
          <div className="md:col-span-3">
            <FooterSection
              id="support"
              title="Layanan Pelanggan"
              openId={openSection}
              onToggle={toggleSection}
            >
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a
                    href="https://wa.me/6281119002821"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 text-white/80 hover:text-accent transition-colors"
                  >
                    <MessageCircle size={13} aria-hidden="true" />
                    <span>WhatsApp: +62 811-1900-2821</span>
                  </a>
                </li>
                <li>
                  <a
                    href="mailto:halo@focalpoint.pro"
                    className="inline-flex items-center gap-2 text-white/80 hover:text-accent transition-colors"
                  >
                    <Mail size={13} aria-hidden="true" />
                    <span>halo@focalpoint.pro</span>
                  </a>
                </li>
                <li>
                  <Link to="/track" className="text-white/80 hover:text-accent transition-colors">
                    Lacak Pesanan
                  </Link>
                </li>
                <li>
                  <Link to="/help" className="text-white/80 hover:text-accent transition-colors">
                    Bantuan
                  </Link>
                </li>
              </ul>
            </FooterSection>
          </div>

          {/* Kolom 4: Informasi */}
          <div className="md:col-span-2">
            <FooterSection
              id="info"
              title="Informasi"
              openId={openSection}
              onToggle={toggleSection}
            >
              <ul className="space-y-2.5 text-xs">
                {INFO_LINKS.map((item) => (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className="text-white/80 hover:text-accent transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </FooterSection>
          </div>
        </div>

        {/* Baris Bawah: Metode Pembayaran & Hak Cipta */}
        <div className="mt-8 flex flex-col gap-4 border-t border-white/15 pt-6 sm:flex-row sm:items-center sm:justify-between text-xs text-white/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-white/50">Pembayaran:</span>
            {PAYMENT_METHODS.map((method) => (
              <span
                key={method}
                className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-white/80"
              >
                {method}
              </span>
            ))}
          </div>
          <p className="text-white/70">© 2026 Focalpoint.pro</p>
        </div>
      </div>
    </footer>
  );
}
