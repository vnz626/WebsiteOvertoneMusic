import axios from "axios";

// Role staf internal: saat sesi habis diarahkan ke portal internal, bukan login pelanggan.
const INTERNAL_ROLES = [
  "super_admin", "admin", "manager", "finance", "warehouse_staff", "warehouse",
  "store_staff", "promoter", "staff", "executive",
];

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Token kedaluwarsa / tidak valid -> bersihkan sesi dan kembali ke halaman login.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const storedRole = localStorage.getItem("role");
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      localStorage.removeItem("role");
      const path = window.location.pathname;
      if (!path.startsWith("/login") && !path.startsWith("/internal/portal")) {
        window.location.replace(INTERNAL_ROLES.includes(storedRole) ? "/internal/portal" : "/login");
      }
    }
    return Promise.reject(error);
  }
);

export default api;
