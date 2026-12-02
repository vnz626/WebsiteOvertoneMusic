import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowLeft,
  RotateCcw,
  Loader2,
  Stethoscope,
  Wrench,
  Settings2,
  Store,
  ShieldAlert,
  BookOpen,
  ChevronDown,
  MessageCircle,
  ThumbsUp,
} from "lucide-react";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { formatDateTime } from "../../utils/format";
import { CfScaleButtons, CfBar, ReasoningTrace, formatCf } from "../../components/es/EsShared";
import useDocumentTitle from "../../hooks/useDocumentTitle";

const ACTION_META = {
  SELF_FIX: { label: "Bisa diperbaiki sendiri", Icon: Wrench },
  SETTING_CHANGE: { label: "Ubah pengaturan", Icon: Settings2 },
  SERVICE: { label: "Perlu servis di showroom", Icon: Store },
  RMA_CANDIDATE: { label: "Kandidat klaim garansi", Icon: ShieldAlert },
};

function DiagnosisCard({ d, rank, sessionCode }) {
  const navigate = useNavigate();
  const [showArticle, setShowArticle] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const meta = ACTION_META[d.action_type] || ACTION_META.SELF_FIX;

  return (
    <article className="fp-glass-card !p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-secondary flex items-center gap-1.5">
            <meta.Icon size={14} className="text-accent-strong" aria-hidden="true" />
            {rank === 0 ? "Kemungkinan terbesar" : `Kemungkinan ke-${rank + 1}`} · {meta.label}
          </p>
          <h3 className="mt-1 font-display text-lg font-bold text-ink">{d.title}</h3>
        </div>
        <div className="sm:w-48 shrink-0">
          <p className="text-[11px] text-ink-secondary mb-1">Certainty factor</p>
          <CfBar cf={d.cf} />
        </div>
      </div>

      <p className="text-sm text-ink-secondary leading-relaxed max-w-[70ch]">{d.description}</p>

      {d.solution_steps?.length > 0 && (
        <div>
          <p className="text-xs font-bold text-ink mb-1.5">Langkah yang disarankan</p>
          <ol className="list-decimal pl-5 space-y-1 text-sm text-ink max-w-[70ch]">
            {d.solution_steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      )}

      {d.reasoning_path?.length > 0 && (
        <div className="rounded-xl bg-ink/[0.04] px-4 py-3">
          <p className="text-[11px] font-bold text-ink mb-1">Jalur penalaran</p>
          <ul className="space-y-0.5 font-mono text-[11px] text-ink-secondary">
            {d.reasoning_path.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {d.kms_article && (
        <div className="rounded-xl border border-ink/10">
          <button
            type="button"
            onClick={() => setShowArticle((v) => !v)}
            aria-expanded={showArticle}
            className="w-full flex items-center justify-between gap-2 px-4 py-3 text-xs font-bold text-ink"
          >
            <span className="flex items-center gap-1.5">
              <BookOpen size={14} className="text-accent-strong" aria-hidden="true" />
              Panduan KMS: {d.kms_article.title}
            </span>
            <ChevronDown size={15} className={`transition-transform ${showArticle ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          {showArticle && (
            <div className="border-t border-ink/10 px-4 py-3 text-sm text-ink-secondary whitespace-pre-wrap leading-relaxed max-w-[70ch]">
              {(d.kms_article.content || d.kms_article.excerpt || "").replace(/^### /gm, "")}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {(d.action_type === "SELF_FIX" || d.action_type === "SETTING_CHANGE") &&
          (feedback ? (
            <p className="text-xs font-semibold text-ink-secondary">
              {feedback === "yes"
                ? "Senang masalahnya teratasi."
                : "Coba diagnosis lain di bawah, atau hubungi staf di halaman Bantuan."}
            </p>
          ) : (
            <>
              <span className="text-xs font-semibold text-ink mr-1">Masalah teratasi?</span>
              <button type="button" onClick={() => setFeedback("yes")} className="fp-btn-glass-secondary !py-1.5 !px-3.5 !text-xs">
                <ThumbsUp size={13} aria-hidden="true" /> Ya
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedback("no");
                  navigate("/help#bantuan");
                }}
                className="fp-btn-glass-secondary !py-1.5 !px-3.5 !text-xs"
              >
                Hubungi staf
              </button>
            </>
          ))}
        {d.action_type === "SERVICE" && (
          <Link to="/offline-stores" className="fp-btn-glass-primary !py-2 !text-xs">
            <Store size={14} aria-hidden="true" /> Jadwalkan servis di showroom
          </Link>
        )}
        {d.action_type === "RMA_CANDIDATE" && (
          <button
            type="button"
            onClick={() => navigate(`/returns?es_session=${encodeURIComponent(sessionCode)}`)}
            className="fp-btn-glass-primary !py-2 !text-xs !bg-accent hover:!bg-accent-hover"
          >
            <ShieldAlert size={14} aria-hidden="true" /> Ajukan Klaim Garansi
          </button>
        )}
      </div>
    </article>
  );
}

export default function GearTroubleshooter() {
  useDocumentTitle("Cek Masalah Gear", "Sistem pakar diagnostik kendala kamera, lensa, gimbal, dan audio produksi Focalpoint.pro.");
  const [entries, setEntries] = useState([]);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [stage, setStage] = useState("entry"); // entry | question | result
  const [answers, setAnswers] = useState({}); // {kode: cf}
  const [history, setHistory] = useState([]); // urutan kode yang dijawab (untuk tombol kembali)
  const [labels, setLabels] = useState({});
  const [question, setQuestion] = useState(null);
  const [progress, setProgress] = useState({ asked: 0, max: 8 });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const { user, role } = useAuth();
  const isCustomer = Boolean(user) && role === "user";
  const [pastSessions, setPastSessions] = useState([]);
  const [loadingPast, setLoadingPast] = useState(false);
  const [fromHistory, setFromHistory] = useState(false);

  function loadPast() {
    if (!isCustomer) return;
    setLoadingPast(true);
    api
      .get("/es/troubleshoot/history")
      .then((res) => setPastSessions(res.data?.data || []))
      .catch(() => setPastSessions([]))
      .finally(() => setLoadingPast(false));
  }

  useEffect(loadPast, [isCustomer]);

  async function openPast(code) {
    setBusy(true);
    try {
      const res = await api.get(`/es/troubleshoot/history/${code}`);
      setResult(res.data);
      setFromHistory(true);
      setStage("result");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      toast.error("Gagal membuka riwayat diagnosis");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    document.title = "Gear Troubleshooter — Focalpoint Pro";
    api
      .get("/es/troubleshoot/entries")
      .then((res) => setEntries(res.data?.data || []))
      .catch(() => toast.error("Gagal memuat daftar keluhan"))
      .finally(() => setLoadingEntries(false));
  }, []);

  async function advance(nextAnswers) {
    setBusy(true);
    try {
      const res = await api.post("/es/troubleshoot/next", { answers: nextAnswers });
      setProgress({ asked: res.data.asked_count, max: res.data.max_questions });
      if (res.data.done) {
        await finish(nextAnswers);
      } else {
        setQuestion(res.data.question);
        setLabels((prev) => ({ ...prev, [res.data.question.fact_code]: res.data.question.label }));
        setStage("question");
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal memproses jawaban");
    } finally {
      setBusy(false);
    }
  }

  async function finish(finalAnswers) {
    const res = await api.post("/es/troubleshoot/result", { answers: finalAnswers });
    setResult(res.data);
    setFromHistory(false);
    setStage("result");
    setQuestion(null);
    loadPast();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function chooseEntry(fact) {
    const next = { [fact.fact_code]: 1.0 };
    setAnswers(next);
    setHistory([fact.fact_code]);
    setLabels({ [fact.fact_code]: fact.label });
    advance(next);
  }

  function answer(cf) {
    if (!question || busy) return;
    const next = { ...answers, [question.fact_code]: cf };
    setAnswers(next);
    setHistory((h) => [...h, question.fact_code]);
    advance(next);
  }

  function goBack() {
    if (busy) return;
    if (history.length <= 1) {
      restart();
      return;
    }
    const last = history[history.length - 1];
    const next = { ...answers };
    delete next[last];
    setHistory((h) => h.slice(0, -1));
    setAnswers(next);
    advance(next);
  }

  function restart() {
    setStage("entry");
    setAnswers({});
    setHistory([]);
    setQuestion(null);
    setResult(null);
    setFromHistory(false);
    setProgress({ asked: 0, max: 8 });
  }

  const answeredList = history.filter((c) => answers[c] !== undefined);

  return (
    <div className="min-h-screen fp-home-canvas pb-24 px-4 sm:px-6 lg:px-12 pt-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">
            Gear Troubleshooter
          </h1>
          <p className="mt-1 text-sm text-ink-secondary max-w-[65ch]">
            Kenapa gear saya bermasalah? Pilih keluhan utama, jawab beberapa pertanyaan, dan sistem pakar akan
            menelusuri penyebabnya beserta langkah perbaikan.
          </p>
        </header>

        {stage === "entry" && (
          <section className="fp-glass-card !p-6">
            <h2 className="font-display text-base font-bold text-ink mb-4">Apa keluhan utamanya?</h2>
            {loadingEntries ? (
              <div className="py-10 text-center text-xs text-ink-secondary">
                <Loader2 size={20} className="mx-auto mb-2 animate-spin" aria-hidden="true" />
                Memuat daftar keluhan...
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {entries.map((f) => (
                  <button
                    key={f.fact_code}
                    type="button"
                    disabled={busy}
                    onClick={() => chooseEntry(f)}
                    className="text-left rounded-2xl border border-ink/10 bg-white/80 px-4 py-3 hover:border-accent hover:bg-white transition-colors disabled:opacity-60"
                  >
                    <span className="block text-sm font-semibold text-ink">{f.label}</span>
                    <span className="block text-[11px] text-ink-secondary mt-0.5">{f.category}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {stage === "entry" && isCustomer && (
          <section className="fp-glass-card !p-6" aria-label="Riwayat diagnosis">
            <h2 className="font-display text-base font-bold text-ink mb-1">Riwayat Diagnosis Anda</h2>
            <p className="text-xs text-ink-secondary mb-4">Hasil pengecekan sebelumnya tersimpan di akun Anda.</p>
            {loadingPast ? (
              <p className="py-4 text-xs text-ink-secondary">Memuat riwayat...</p>
            ) : pastSessions.length === 0 ? (
              <p className="py-2 text-xs text-ink-secondary">Belum ada riwayat. Hasil diagnosis akan muncul di sini setelah Anda menyelesaikan pengecekan.</p>
            ) : (
              <ul className="divide-y divide-ink/10">
                {pastSessions.map((h) => (
                  <li key={h.session_code}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openPast(h.session_code)}
                      className="flex w-full items-start justify-between gap-4 py-3 text-left hover:bg-white/60 disabled:opacity-60"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">
                          {h.top_diagnosis || "Penyebab belum bisa disimpulkan"}
                          {h.top_cf_pct !== null && h.top_cf_pct !== undefined && (
                            <span className="ml-2 font-mono text-xs font-medium text-ink-secondary">{h.top_cf_pct}%</span>
                          )}
                        </span>
                        <span className="block text-[11px] text-ink-secondary mt-0.5 truncate">
                          Gejala: {h.symptoms?.length ? h.symptoms.join(", ") : "-"}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-[11px] text-ink-secondary">
                        <span className="block">{formatDateTime(h.created_at)}</span>
                        <span className="block font-mono">{h.session_code}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {stage === "question" && question && (
          <section className="fp-glass-card !p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 text-xs text-ink-secondary">
              <button type="button" onClick={goBack} disabled={busy} className="inline-flex items-center gap-1 font-semibold hover:text-ink">
                <ArrowLeft size={14} aria-hidden="true" /> Kembali
              </button>
              <span className="tabular-nums">
                Pertanyaan {progress.asked + 1} dari maks. {progress.max}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-ink/10 overflow-hidden">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${Math.min(100, ((progress.asked + 1) / progress.max) * 100)}%` }}
              />
            </div>
            <div>
              <p className="text-xs font-semibold text-ink-secondary">{question.category}</p>
              <h2 className="mt-1 font-display text-xl font-bold text-ink">{question.question_text}</h2>
            </div>
            <CfScaleButtons name={question.question_text} value={undefined} onChange={answer} />
            {busy && (
              <p className="text-xs text-ink-secondary flex items-center gap-1.5">
                <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Menalar...
              </p>
            )}
            {answeredList.length > 0 && (
              <div className="border-t border-ink/10 pt-4">
                <p className="text-[11px] font-bold text-ink mb-1.5">Jawaban Anda</p>
                <ul className="flex flex-wrap gap-1.5">
                  {answeredList.map((c) => (
                    <li key={c} className="rounded-full bg-white/80 border border-ink/10 px-2.5 py-1 text-[11px] text-ink">
                      {labels[c] || c}: <span className="tabular-nums font-semibold">{answers[c] > 0 ? formatCf(answers[c]) : "tidak"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {stage === "result" && result && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-secondary">
                Kode sesi <span className="font-mono font-semibold text-ink">{result.session_code}</span>
              </p>
              <button type="button" onClick={restart} className="fp-btn-glass-secondary !py-2 !text-xs">
                {fromHistory ? <ArrowLeft size={14} aria-hidden="true" /> : <RotateCcw size={14} aria-hidden="true" />}{" "}
                {fromHistory ? "Kembali ke riwayat" : "Mulai ulang"}
              </button>
            </div>

            {result.status === "INCONCLUSIVE" ? (
              <section className="fp-glass-card !p-6 text-center space-y-3">
                <Stethoscope size={28} className="mx-auto text-accent-strong" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-ink">Penyebab belum bisa disimpulkan</h2>
                <p className="text-sm text-ink-secondary max-w-[55ch] mx-auto">
                  Jawaban Anda belum memenuhi aturan mana pun dengan keyakinan yang cukup. Spesialis kami bisa membantu
                  menelusuri lebih lanjut.
                </p>
                <Link
                  to="/help#bantuan"
                  className="fp-btn-glass-primary !py-2.5 !text-xs inline-flex"
                >
                  <MessageCircle size={14} aria-hidden="true" /> Hubungi staf
                </Link>
              </section>
            ) : (
              <div className="space-y-4">
                {result.diagnoses.map((d, i) => (
                  <DiagnosisCard key={d.code} d={d} rank={i} sessionCode={result.session_code} />
                ))}
              </div>
            )}

            {result.hypotheses?.length > 0 && (
              <p className="text-xs text-ink-secondary">
                Hipotesis antara yang terbentuk:{" "}
                {result.hypotheses.map((h) => `${h.label} (${formatCf(h.cf)})`).join(" · ")}
              </p>
            )}

            <div className="fp-glass-card !p-0 overflow-hidden">
              <ReasoningTrace trace={result.trace} />
            </div>

            <p className="text-[11px] text-ink-secondary">
              Fakta dengan CF di bawah {formatCf(result.threshold)} dianggap tidak aktif. Hasil ini adalah panduan awal,
              bukan pengganti pemeriksaan teknisi.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
