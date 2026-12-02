import { useState } from "react";
import {
  MapPin, Clock, Phone, MessageCircle, ExternalLink, Sparkles,
  Camera, Eye, Sun, Compass, Video, Wrench, Coffee, CheckCircle2, Search, Store
} from "lucide-react";
import useDocumentTitle from "../../hooks/useDocumentTitle";

const SHOWROOMS_DATA = [
  {
    id: "jkt-senayan",
    name: "Focalpoint.pro — Senayan City (Jakarta Pusat)",
    city: "Jakarta Pusat",
    address: "Senayan City Mall, Ground Floor #G-18, Jl. Asia Afrika No. 19, Gelora, Tanah Abang, Jakarta Pusat 10270",
    hours: "Setiap Hari (10:00 - 22:00 WIB)",
    phone: "(021) 7278-1999",
    whatsapp: "+62 811-1900-2821",
    googleMapsUrl: "https://maps.google.com/?q=Senayan+City+Jakarta",
    facilities: [
      { name: "Area Uji Kamera & Rig", icon: Camera },
      { name: "Meja Pemeriksaan Sensor", icon: Wrench },
      { name: "Area Uji Lensa Sinema", icon: Eye },
      { name: "Ruang Konsultasi Pelanggan", icon: Coffee },
      { name: "Layanan Ambil di Toko", icon: CheckCircle2 },
    ],
    highlight: "Showroom utama di Jakarta Pusat untuk uji coba kamera sinema, lensa prime, dan pengambilan pesanan online.",
  },
  {
    id: "jkt-pik",
    name: "Focalpoint.pro — PIK Avenue (Jakarta Utara)",
    city: "Jakarta Utara",
    address: "PIK Avenue Mall, Lantai 1 Unit 1F-02, Jl. Pantai Indah Kapuk, Penjaringan, Jakarta Utara 14470",
    hours: "Setiap Hari (10:00 - 22:00 WIB)",
    phone: "(021) 5088-7200",
    whatsapp: "+62 811-1900-2822",
    googleMapsUrl: "https://maps.google.com/?q=PIK+Avenue+Jakarta",
    facilities: [
      { name: "Area Uji Gimbal & Stabilizer", icon: Compass },
      { name: "Area Monitor Lapangan", icon: Video },
      { name: "Ruang Uji Audio Wireless", icon: Sparkles },
      { name: "Layanan Ambil di Toko", icon: CheckCircle2 },
    ],
    highlight: "Fokus perlengkapan stabilizer gimbal, monitor lapangan, transmisi video nirkabel, dan mikrofon produksi.",
  },
  {
    id: "bdg-dago",
    name: "Focalpoint.pro — Dago (Bandung)",
    city: "Bandung",
    address: "Jl. Ir. H. Juanda (Dago) No. 88, Coblong, Kota Bandung, Jawa Barat 40135",
    hours: "Senin - Minggu (09:30 - 21:00 WIB)",
    phone: "(022) 250-8819",
    whatsapp: "+62 811-1900-2823",
    googleMapsUrl: "https://maps.google.com/?q=Jl.+Ir.+H.+Juanda+Dago+Bandung",
    facilities: [
      { name: "Meja Servis & Pembersihan Sensor", icon: Wrench },
      { name: "Galeri Lensa Prime & Sinema", icon: Eye },
      { name: "Area Uji Pencahayaan Studio", icon: Sun },
      { name: "Teras Diskusi Komunitas", icon: Coffee },
      { name: "Layanan Ambil di Toko", icon: CheckCircle2 },
    ],
    highlight: "Showroom wilayah Bandung untuk uji lensa, pencahayaan studio, dan pengambilan pesanan langsung.",
  },
  {
    id: "sby-tp6",
    name: "Focalpoint.pro — Tunjungan Plaza 6 (Surabaya)",
    city: "Surabaya",
    address: "Tunjungan Plaza 6, Level 2 Unit TP6-202, Jl. Embong Malang No. 32-36, Surabaya, Jawa Timur 60261",
    hours: "Setiap Hari (10:00 - 22:00 WIB)",
    phone: "(031) 534-8890",
    whatsapp: "+62 811-1900-2824",
    googleMapsUrl: "https://maps.google.com/?q=Tunjungan+Plaza+6+Surabaya",
    facilities: [
      { name: "Area Uji Kamera & Rig", icon: Camera },
      { name: "Area Pencahayaan Aputure", icon: Sun },
      { name: "Ruang Uji Audio & Video", icon: Video },
      { name: "Layanan Ambil di Toko", icon: CheckCircle2 },
    ],
    highlight: "Showroom wilayah Jawa Timur dengan layanan uji kamera, pencahayaan studio, dan pengambilan pesanan toko.",
  },
  {
    id: "bali-sunset",
    name: "Focalpoint.pro — Seminyak (Bali)",
    city: "Bali",
    address: "Sunset Point Shopping Centre Lt. 1, Jl. Sunset Road No. 88, Seminyak, Kuta, Kabupaten Badung, Bali 80361",
    hours: "Setiap Hari (10:00 - 21:30 WITA)",
    phone: "(0361) 847-5500",
    whatsapp: "+62 811-1900-2825",
    googleMapsUrl: "https://maps.google.com/?q=Sunset+Road+Seminyak+Bali",
    facilities: [
      { name: "Area Perlengkapan Lapangan", icon: Camera },
      { name: "Area Gimbal & Kamera Aksi", icon: Compass },
      { name: "Meja Servis Sensor", icon: Wrench },
      { name: "Layanan Ambil di Toko", icon: CheckCircle2 },
    ],
    highlight: "Showroom wilayah Bali untuk perlengkapan kamera lapangan, stabilizer, dan pengambilan pesanan area Denpasar/Badung.",
  },
];

const CITIES = ["Semua Kota", "Jakarta Pusat", "Jakarta Utara", "Bandung", "Surabaya", "Bali"];

export default function Showrooms() {
  useDocumentTitle("Lokasi Showroom", "Lima showroom resmi Focalpoint.pro di Jakarta, Bandung, Surabaya, dan Bali untuk uji unit dan Click & Collect.");
  const [selectedCity, setSelectedCity] = useState("Semua Kota");
  const [search, setSearch] = useState("");

  const filteredShowrooms = SHOWROOMS_DATA.filter((s) => {
    const matchCity = selectedCity === "Semua Kota" || s.city === selectedCity;
    const matchSearch =
      !search ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.address.toLowerCase().includes(search.toLowerCase()) ||
      s.city.toLowerCase().includes(search.toLowerCase());
    return matchCity && matchSearch;
  });

  return (
    <div className="min-h-screen fp-home-canvas pb-24">
      {/* Header Frosted Glass Bar */}
      <section className="fp-glass-bar py-10 lg:py-14">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12">
          <div className="max-w-3xl">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-ink">
              Showroom Focalpoint.pro
            </h1>
            <p className="mt-3 text-sm sm:text-base text-ink-secondary leading-relaxed max-w-2xl">
              Coba langsung kamera sinema, lensa, gimbal, dan pencahayaan di cabang kami atau ambil pesanan online Anda dengan <strong className="text-ink">Click &amp; Collect</strong>.
            </p>
          </div>

          {/* Filter & Search Bar */}
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0" role="tablist" aria-label="Filter kota cabang">
              {CITIES.map((city) => (
                <button
                  key={city}
                  type="button"
                  role="tab"
                  aria-selected={selectedCity === city}
                  onClick={() => setSelectedCity(city)}
                  className={`rounded-full px-4 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    selectedCity === city
                      ? "bg-ink text-white shadow-xs"
                      : "bg-white/70 border border-white/80 text-ink-secondary hover:bg-white hover:text-ink"
                  }`}
                >
                  {city}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:max-w-xs">
              <label htmlFor="showroom-search" className="sr-only">Cari lokasi cabang</label>
              <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-secondary" aria-hidden="true" />
              <input
                id="showroom-search"
                type="search"
                placeholder="Cari lokasi cabang atau alamat..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-full border border-white/80 bg-white/70 backdrop-blur-md pl-10 pr-4 text-xs font-medium text-ink placeholder:text-ink-secondary/80 focus:border-accent focus:bg-white focus:outline-none transition-all shadow-xs"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Showroom Cards List */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12 mt-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {filteredShowrooms.map((showroom) => (
            <article
              key={showroom.id}
              className="fp-glass-card !p-0 overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-4 border-b border-ink/10 bg-surface-muted px-6 py-4 sm:px-8">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-ink">
                    <Store size={16} className="text-accent-strong" aria-hidden="true" />
                    <span>Showroom &amp; Pengambilan Toko</span>
                  </div>
                  <span className="rounded-full bg-ink px-3 py-1 text-[11px] font-bold text-white">
                    {showroom.city}
                  </span>
                </div>

                {/* Content Details */}
                <div className="p-6 sm:p-8">
                  <h2 className="font-display text-2xl font-bold text-ink tracking-tight">
                    {showroom.name}
                  </h2>
                  <p className="mt-2 text-xs sm:text-sm font-semibold text-accent-strong">
                    {showroom.highlight}
                  </p>

                  <div className="mt-5 space-y-3 text-xs text-ink-secondary">
                    <div className="flex items-start gap-2.5">
                      <MapPin size={16} className="text-ink shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="leading-relaxed">{showroom.address}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Clock size={16} className="text-ink shrink-0" aria-hidden="true" />
                      <span>{showroom.hours}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Phone size={16} className="text-ink shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-ink">{showroom.phone}</span>
                    </div>
                  </div>

                  {/* Facilities Grid */}
                  <div className="mt-6 pt-5 border-t border-ink/10">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary block mb-3">
                      Fasilitas Showroom &amp; Studio QC:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {showroom.facilities.map((fac, idx) => {
                        const Icon = fac.icon;
                        return (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/70 backdrop-blur-md px-3 py-1 text-xs font-semibold text-ink shadow-2xs"
                          >
                            <Icon size={13} className="text-accent-strong" aria-hidden="true" />
                            <span>{fac.name}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="p-6 sm:p-8 pt-0 flex flex-wrap items-center gap-3">
                <a
                  href={`https://wa.me/${showroom.whatsapp.replace(/[^0-9]/g, "")}?text=Halo%20Focalpoint.pro,%20saya%20ingin%20konsultasi%20cinema%20gear%20di%20cabang%20${encodeURIComponent(showroom.name)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fp-btn-glass-primary !py-2.5 !px-5 !text-xs flex-1 sm:flex-initial"
                >
                  <MessageCircle size={14} aria-hidden="true" />
                  <span>Chat WhatsApp Teknisi</span>
                </a>
                <a
                  href={showroom.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fp-btn-glass-secondary !py-2.5 !px-5 !text-xs flex-1 sm:flex-initial"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>Petunjuk Arah Google Maps</span>
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
