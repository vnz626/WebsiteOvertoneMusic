import { useCallback, useEffect, useState } from "react";
import api from "../../api";

const APPROVER_ROLES = ["super_admin", "admin", "manager", "finance", "warehouse_staff", "store_staff"];

/** Jumlah item Pusat Persetujuan untuk lencana sidebar; disegarkan saat pindah halaman dan tiap menit. */
export default function useApprovalCount(role, pathname) {
  const [count, setCount] = useState(0);
  const enabled = APPROVER_ROLES.includes(role);

  const refresh = useCallback(() => {
    if (!enabled) {
      setCount(0);
      return;
    }
    api
      .get("/oas/approvals/count")
      .then((res) => setCount(res.data?.total || 0))
      .catch(() => setCount(0));
  }, [enabled]);

  useEffect(() => {
    refresh();
  }, [refresh, pathname]);

  useEffect(() => {
    const timer = setInterval(refresh, 60000);
    window.addEventListener("fp:approvals-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("fp:approvals-changed", refresh);
    };
  }, [refresh]);

  return count;
}
