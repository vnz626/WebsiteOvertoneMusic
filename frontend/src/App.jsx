import { lazy, Suspense } from "react";
import { Route, Routes, Navigate, useLocation } from "react-router-dom";
import HeroNavbar from "./components/hero/HeroNavbar";
import Footer from "./components/layout/Footer";
import ScrollToTop from "./components/layout/ScrollToTop";
import ProtectedRoute from "./auth/ProtectedRoute";
import Home from "./pages/customer/Home";

import "./styles/globals.css";

// Layout internal & halaman sekunder dimuat lazy untuk menjaga initial bundle publik ramping
const InternalLayout = lazy(() => import("./components/layout/InternalLayout"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Login = lazy(() => import("./pages/Login"));
const InternalLogin = lazy(() => import("./pages/InternalLogin"));
const Register = lazy(() => import("./pages/Register"));
const NotificationsInbox = lazy(() => import("./pages/notifications/Inbox"));

// Public & Customer Pages
const Catalog = lazy(() => import("./pages/customer/Catalog"));
const ProductDetail = lazy(() => import("./pages/customer/ProductDetail"));
const Checkout = lazy(() => import("./pages/customer/Checkout"));
const MyOrders = lazy(() => import("./pages/customer/MyOrders"));
const OrderTracking = lazy(() => import("./pages/customer/OrderTracking"));
const Knowledge = lazy(() => import("./pages/customer/Knowledge"));
const Wishlist = lazy(() => import("./pages/customer/Wishlist"));
const Cart = lazy(() => import("./pages/customer/Cart"));
const Showrooms = lazy(() => import("./pages/customer/Showrooms"));
const CustomerReturns = lazy(() => import("./pages/customer/CustomerReturns"));
const GearTroubleshooter = lazy(() => import("./pages/customer/GearTroubleshooter"));

// Warehouse Pages
const WarehouseInventory = lazy(() => import("./pages/warehouse/Inventory"));
const WarehousePO = lazy(() => import("./pages/warehouse/PurchaseOrders"));
const WarehouseDelivery = lazy(() => import("./pages/warehouse/DeliveryOrders"));
const WarehouseLogs = lazy(() => import("./pages/warehouse/InventoryLogs"));
const WarehouseReturns = lazy(() => import("./pages/warehouse/WarehouseReturns"));
const WarehouseTransfers = lazy(() => import("./pages/warehouse/WarehouseTransfers"));

// Manager & MIS Pages
const ManagerPoApproval = lazy(() => import("./pages/manager/PoApproval"));
const ManagerCatalog = lazy(() => import("./pages/manager/ManagerCatalog"));
const ManagerSuppliers = lazy(() => import("./pages/manager/ManagerSuppliers"));
const ManagerBundles = lazy(() => import("./pages/manager/ManagerBundles"));
const StaffShiftRecap = lazy(() => import("./pages/manager/StaffShiftRecap"));
const MISDashboard = lazy(() => import("./pages/MIS/Dashboard"));
const MisRingkasan = lazy(() => import("./pages/MIS/MisRingkasan"));
const MisOas = lazy(() => import("./pages/MIS/MisOas"));
const MisKms = lazy(() => import("./pages/MIS/MisKms"));
const MisDss = lazy(() => import("./pages/MIS/MisDss"));
const MisEs = lazy(() => import("./pages/MIS/MisEs"));
const ProductAnalytics = lazy(() => import("./pages/MIS/ProductAnalytics"));

// Store Staff & POS Pages
const StoreClickAndCollect = lazy(() => import("./pages/store/ClickAndCollect"));
const StoreReturns = lazy(() => import("./pages/store/StoreReturns"));
const ShowroomPOS = lazy(() => import("./pages/store/ShowroomPOS"));
const StoreStockLookup = lazy(() => import("./pages/store/StoreStockLookup"));
const StoreTickets = lazy(() => import("./pages/store/StoreTickets"));

// DSS Subsystem (Decision Support System)
const SmartRestockDSS = lazy(() => import("./pages/dss/SmartRestockDSS"));
const MyAhpAssessment = lazy(() => import("./pages/dss/MyAhpAssessment"));

// Finance Pages
const FinanceReports = lazy(() => import("./pages/finance/FinanceReports"));
const FinancePoPayments = lazy(() => import("./pages/finance/FinancePoPayments"));
const FinanceRefunds = lazy(() => import("./pages/finance/FinanceRefunds"));
const FinanceTransactions = lazy(() => import("./pages/finance/FinanceTransactions"));

// Super Admin & SOP Pages
const AdminKmsManager = lazy(() => import("./pages/admin/KmsManager"));
const EsRuleManager = lazy(() => import("./pages/admin/EsRuleManager"));
const UserManagement = lazy(() => import("./pages/admin/UserManagement"));
const AuditLogs = lazy(() => import("./pages/admin/AuditLogs"));
const InternalSopPortal = lazy(() => import("./pages/internal/InternalSopPortal"));

// OAS - Otomasi Kantor
const OasApprovalCenter = lazy(() => import("./pages/oas/ApprovalCenter"));
const OasMyLeave = lazy(() => import("./pages/oas/MyLeave"));
const OasLeaveApproval = lazy(() => import("./pages/oas/LeaveApproval"));
const OasScheduleCalendar = lazy(() => import("./pages/oas/ScheduleCalendar"));
const OasMySchedule = lazy(() => import("./pages/oas/MySchedule"));
const OasMemos = lazy(() => import("./pages/oas/Memos"));
const OasTasks = lazy(() => import("./pages/oas/Tasks"));
const OasDocuments = lazy(() => import("./pages/oas/Documents"));
const OasOutbox = lazy(() => import("./pages/oas/Outbox"));

// Executive Information System (EIS)
const ExecutiveOverview = lazy(() => import("./pages/executive/ExecutiveOverview"));
const ExecutiveDrilldown = lazy(() => import("./pages/executive/ExecutiveDrilldown"));
const ExecutiveAlerts = lazy(() => import("./pages/executive/ExecutiveAlerts"));
const ExecutiveTargets = lazy(() => import("./pages/executive/ExecutiveTargets"));

function PageFallback() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-5" aria-busy="true" aria-label="Memuat halaman">
      <div className="h-8 w-56 skeleton rounded-sm" />
      <div className="h-4 w-80 max-w-full skeleton rounded-sm" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
        <div className="h-24 skeleton rounded-md border border-line" />
        <div className="h-24 skeleton rounded-md border border-line" />
        <div className="h-24 skeleton rounded-md border border-line" />
        <div className="h-24 skeleton rounded-md border border-line" />
      </div>
      <div className="h-64 skeleton rounded-md border border-line" />
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const isInternalRoute = [
    "/admin",
    "/manager",
    "/finance",
    "/warehouse",
    "/dashboard/warehouse",
    "/store",
    "/internal/notifications",
    "/internal",
    "/executive",
    "/oas",
  ].some((prefix) => location.pathname.startsWith(prefix));

  const isHomeRoute = location.pathname === "/";

  return (
    <div
      className={`flex min-h-screen flex-col antialiased font-sans ${
        isInternalRoute ? "bg-canvas text-ink" : "fp-home-canvas text-ink"
      }`}
    >
      <ScrollToTop />
      {!isInternalRoute && !isHomeRoute && (
        <>
          <HeroNavbar solid />
          <div className="h-[68px] shrink-0" aria-hidden="true" />
        </>
      )}
      <main id="main-content" className="flex-1">
        <Suspense fallback={<PageFallback />}>
          <Routes>
            {/* Publik */}
            <Route path="/" element={<Home />} />
            <Route path="/products" element={<Catalog />} />
            <Route path="/products/:id" element={<ProductDetail />} />
            <Route path="/offline-stores" element={<Showrooms />} />
            <Route path="/showrooms" element={<Navigate to="/offline-stores" replace />} />
            <Route path="/showroom" element={<Navigate to="/offline-stores" replace />} />
            <Route path="/troubleshoot" element={<GearTroubleshooter />} />
            <Route path="/help" element={<Knowledge />} />
            <Route path="/track" element={<OrderTracking isGuest={true} />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            {/* Internal Portal Login */}
            <Route path="/internal/portal" element={<InternalLogin />} />

            {/* Notifikasi (Semua pengguna login) */}
            <Route
              path="/notifications"
              element={
                <ProtectedRoute>
                  <NotificationsInbox />
                </ProtectedRoute>
              }
            />

            {/* Customer */}
            <Route
              path="/checkout"
              element={
                <ProtectedRoute roles={["user", "customer", "store_staff", "super_admin"]}>
                  <Checkout />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <ProtectedRoute roles={["user", "customer", "store_staff", "super_admin"]}>
                  <MyOrders />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders/:invoice"
              element={
                <ProtectedRoute roles={["user", "customer", "store_staff", "super_admin"]}>
                  <OrderTracking />
                </ProtectedRoute>
              }
            />
            <Route
              path="/returns"
              element={
                <ProtectedRoute roles={["user", "customer", "store_staff", "super_admin"]}>
                  <CustomerReturns />
                </ProtectedRoute>
              }
            />
            <Route path="/cart" element={<Cart />} />
            <Route
              path="/wishlist"
              element={
                <ProtectedRoute roles={["user", "customer", "super_admin"]}>
                  <Wishlist />
                </ProtectedRoute>
              }
            />

            {/* ======================================================== */}
            {/* INTERNAL DASHBOARDS (WRAPPED IN Clean InternalLayout)      */}
            {/* ======================================================== */}
            <Route element={<InternalLayout />}>
              {/* Role 7: Owner / Executive — Executive Information System (EIS) */}
              {[
                ["/executive", <ExecutiveOverview key="o" />],
                ["/executive/drilldown", <ExecutiveDrilldown key="d" />],
                ["/executive/alerts", <ExecutiveAlerts key="a" />],
                ["/executive/targets", <ExecutiveTargets key="t" />],
              ].map(([path, page]) => (
                <Route
                  key={path}
                  path={path}
                  element={<ProtectedRoute roles={["executive", "super_admin"]}>{page}</ProtectedRoute>}
                />
              ))}

              {/* Role 4: Warehouse Staff */}
              <Route path="/warehouse" element={<Navigate to="/warehouse/inventory" replace />} />
              <Route path="/dashboard/warehouse" element={<Navigate to="/warehouse/inventory" replace />} />
              <Route
                path="/warehouse/inventory"
                element={
                  <ProtectedRoute roles={["warehouse_staff", "warehouse", "super_admin", "admin", "manager", "store_staff", "promoter", "staff"]}>
                    <WarehouseInventory />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/warehouse/po"
                element={
                  <ProtectedRoute roles={["warehouse_staff", "warehouse", "super_admin", "admin"]}>
                    <WarehousePO />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/warehouse/orders"
                element={
                  <ProtectedRoute roles={["warehouse_staff", "warehouse", "super_admin", "admin"]}>
                    <WarehouseDelivery />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/warehouse/logs"
                element={
                  <ProtectedRoute roles={["warehouse_staff", "warehouse", "super_admin", "admin"]}>
                    <WarehouseLogs />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/warehouse/returns"
                element={
                  <ProtectedRoute roles={["warehouse_staff", "warehouse", "super_admin", "admin"]}>
                    <WarehouseReturns />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/warehouse/transfers"
                element={
                  <ProtectedRoute roles={["warehouse_staff", "warehouse", "super_admin", "admin"]}>
                    <WarehouseTransfers />
                  </ProtectedRoute>
                }
              />

              {/* Role 5: Store Staff */}
              <Route path="/store" element={<Navigate to="/store/pos" replace />} />
              <Route
                path="/store/pos"
                element={
                  <ProtectedRoute roles={["store_staff", "super_admin"]}>
                    <ShowroomPOS />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/store/stock-lookup"
                element={
                  <ProtectedRoute roles={["store_staff", "super_admin", "manager", "staff"]}>
                    <StoreStockLookup />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/store/returns"
                element={
                  <ProtectedRoute roles={["store_staff", "staff", "promoter", "super_admin", "admin", "manager"]}>
                    <StoreReturns />
                  </ProtectedRoute>
                }
              />
              <Route path="/store/catalog" element={<Navigate to="/store/stock-lookup" replace />} />
              <Route
                path="/store/pickups"
                element={
                  <ProtectedRoute roles={["store_staff", "super_admin"]}>
                    <StoreClickAndCollect />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/store/tickets"
                element={
                  <ProtectedRoute roles={["store_staff", "manager", "super_admin"]}>
                    <StoreTickets />
                  </ProtectedRoute>
                }
              />

              {/* Role 2: Manager */}
              <Route
                path="/manager/catalog"
                element={
                  <ProtectedRoute roles={["manager", "super_admin"]}>
                    <ManagerCatalog />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/suppliers"
                element={
                  <ProtectedRoute roles={["manager", "super_admin"]}>
                    <ManagerSuppliers />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/bundles"
                element={
                  <ProtectedRoute roles={["manager", "super_admin"]}>
                    <ManagerBundles />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/shifts"
                element={
                  <ProtectedRoute roles={["manager", "super_admin"]}>
                    <StaffShiftRecap />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dss/penilaian-ahp"
                element={
                  <ProtectedRoute roles={["manager", "warehouse_staff", "finance", "super_admin"]}>
                    <MyAhpAssessment />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/dss"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "admin"]}>
                    <SmartRestockDSS />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/po"
                element={
                  <ProtectedRoute roles={["manager", "super_admin"]}>
                    <ManagerPoApproval />
                  </ProtectedRoute>
                }
              />
              {/* MIS Lintas Subsistem: /manager/mis/* dan padanannya di /admin/mis/* */}
              <Route
                path="/manager/mis"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management", "finance"]}>
                    <MisRingkasan />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/mis/tps"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management", "finance"]}>
                    <MISDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/mis/oas"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisOas />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/mis/kms"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisKms />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/mis/dss"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisDss />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/mis/es"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisEs />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/mis/products/:id"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management", "finance"]}>
                    <ProductAnalytics />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/mis"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management", "finance"]}>
                    <MisRingkasan />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/mis/tps"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management", "finance"]}>
                    <MISDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/mis/oas"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisOas />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/mis/kms"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisKms />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/mis/dss"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisDss />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/mis/es"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management"]}>
                    <MisEs />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/mis/products/:id"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "owner", "management", "finance"]}>
                    <ProductAnalytics />
                  </ProtectedRoute>
                }
              />

              {/* Role 3: Finance Controller */}
              <Route
                path="/finance/dashboard"
                element={
                  <ProtectedRoute roles={["finance", "super_admin", "manager"]}>
                    <FinanceReports />
                  </ProtectedRoute>
                }
              />
              <Route path="/finance/laporan" element={<Navigate to="/finance/dashboard" replace />} />
              <Route path="/finance/pnl" element={<Navigate to="/finance/dashboard" replace />} />
              <Route
                path="/finance/po"
                element={
                  <ProtectedRoute roles={["finance", "super_admin", "manager"]}>
                    <FinancePoPayments />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/finance/refunds"
                element={
                  <ProtectedRoute roles={["finance", "super_admin", "manager"]}>
                    <FinanceRefunds />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/finance/transactions"
                element={
                  <ProtectedRoute roles={["finance", "super_admin", "manager"]}>
                    <FinanceTransactions />
                  </ProtectedRoute>
                }
              />

              {/* Role 1: Super Admin */}
              <Route path="/admin/dashboard" element={<Navigate to="/admin/users" replace />} />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute roles={["super_admin"]}>
                    <UserManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/kms"
                element={
                  <ProtectedRoute roles={["super_admin", "admin", "manager"]}>
                    <AdminKmsManager />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/es-rules"
                element={
                  <ProtectedRoute roles={["super_admin"]}>
                    <EsRuleManager />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/audit-logs"
                element={
                  <ProtectedRoute roles={["super_admin"]}>
                    <AuditLogs />
                  </ProtectedRoute>
                }
              />

              {/* SOP & Panduan Kerja Operasional Internal (KMS) */}
              <Route
                path="/warehouse/sop"
                element={
                  <ProtectedRoute roles={["warehouse_staff", "warehouse", "super_admin", "admin"]}>
                    <InternalSopPortal />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/store/sop"
                element={
                  <ProtectedRoute roles={["store_staff", "staff", "promoter", "super_admin", "admin"]}>
                    <InternalSopPortal />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/sop"
                element={
                  <ProtectedRoute roles={["manager", "super_admin", "admin"]}>
                    <InternalSopPortal />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/finance/sop"
                element={
                  <ProtectedRoute roles={["finance", "super_admin", "admin", "manager"]}>
                    <InternalSopPortal />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/sop"
                element={
                  <ProtectedRoute roles={["super_admin", "admin"]}>
                    <InternalSopPortal />
                  </ProtectedRoute>
                }
              />

              {/* OAS - Otomasi Kantor */}
              <Route
                path="/oas/persetujuan"
                element={
                  <ProtectedRoute roles={["super_admin", "manager", "finance", "warehouse_staff", "warehouse", "store_staff", "promoter", "staff"]}>
                    <OasApprovalCenter />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/pengajuan"
                element={
                  <ProtectedRoute roles={["manager", "finance", "warehouse_staff", "warehouse", "store_staff", "promoter", "staff"]}>
                    <OasMyLeave />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/persetujuan-izin"
                element={
                  <ProtectedRoute roles={["super_admin", "manager"]}>
                    <OasLeaveApproval />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/jadwal"
                element={
                  <ProtectedRoute roles={["super_admin", "manager"]}>
                    <OasScheduleCalendar />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/jadwal-saya"
                element={
                  <ProtectedRoute roles={["store_staff", "promoter", "staff"]}>
                    <OasMySchedule />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/memo"
                element={
                  <ProtectedRoute roles={["super_admin", "manager", "finance", "warehouse_staff", "warehouse", "store_staff", "promoter", "staff", "executive"]}>
                    <OasMemos />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/tugas"
                element={
                  <ProtectedRoute roles={["super_admin", "manager", "finance", "warehouse_staff", "warehouse", "store_staff", "promoter", "staff"]}>
                    <OasTasks />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/dokumen"
                element={
                  <ProtectedRoute roles={["super_admin", "manager", "finance", "warehouse_staff", "warehouse", "store_staff", "promoter", "staff"]}>
                    <OasDocuments />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/oas/outbox"
                element={
                  <ProtectedRoute roles={["super_admin"]}>
                    <OasOutbox />
                  </ProtectedRoute>
                }
              />

              {/* Pusat Notifikasi Internal Staf */}
              <Route
                path="/internal/notifications"
                element={
                  <ProtectedRoute roles={["super_admin", "admin", "manager", "finance", "warehouse_staff", "warehouse", "store_staff", "promoter", "staff", "executive"]}>
                    <NotificationsInbox />
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* 404 Not Found */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!isInternalRoute && <Footer />}
    </div>
  );
}
