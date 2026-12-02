import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../../../auth/AuthContext";
import { normalizeRole } from "../../../components/layout/internalNav";

/**
 * Tautan "Lihat detail" ke halaman subsistem asal.
 * Hanya dirender bila role pengguna yang sedang login berhak mengakses tujuan tersebut.
 */
export default function MisDetailLink({ to, roles = [], label = "Lihat detail" }) {
  const { role } = useAuth();
  const normRole = normalizeRole(role);

  if (!to) return null;
  if (roles.length > 0 && !roles.includes(normRole)) {
    return null;
  }

  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 text-xs font-semibold text-accent-strong hover:text-accent hover:underline whitespace-nowrap"
    >
      <span>{label}</span>
      <ArrowRight size={13} aria-hidden="true" />
    </Link>
  );
}
