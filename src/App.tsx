import { Route, Routes } from 'react-router-dom';
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute';
import AppLayout from './layouts/AppLayout';
import DashboardPage from './pages/DashboardPage';
import CustomerDetailsPage from './pages/CustomerDetailsPage';
import CustomersPage from './pages/CustomersPage';
import ExpensesPage from './pages/ExpensesPage';
import InventoryPage from './pages/InventoryPage';
import InvoicePage from './pages/InvoicePage';
import OrderDetailsPage from './pages/OrderDetailsPage';
import OrderFormPage from './pages/OrderFormPage';
import OrdersPage from './pages/OrdersPage';
import PurchaseDetailsPage from './pages/PurchaseDetailsPage';
import PurchaseFormPage from './pages/PurchaseFormPage';
import PurchaseInvoicePage from './pages/PurchaseInvoicePage';
import PurchasesPage from './pages/PurchasesPage';
import ProductDetailsPage from './pages/ProductDetailsPage';
import ProductsPage from './pages/ProductsPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';
import SocialComposePage from './pages/SocialComposePage';
import SocialPage from './pages/SocialPage';
import SocialPostPage from './pages/SocialPostPage';
import SupplierDetailsPage from './pages/SupplierDetailsPage';
import SuppliersPage from './pages/SuppliersPage';
import LoginPage from './pages/LoginPage';
import SetupPage from './pages/SetupPage';
import { NotFoundPage } from './pages/StatusPages';

export default function App() {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup" element={<SetupPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="products/:id" element={<ProductDetailsPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/new" element={<OrderFormPage />} />
          <Route path="orders/:id" element={<OrderDetailsPage />} />
          <Route path="orders/:id/edit" element={<OrderFormPage />} />
          <Route path="orders/:id/invoice" element={<InvoicePage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="customers/:id" element={<CustomerDetailsPage />} />
          <Route path="purchases" element={<PurchasesPage />} />
          <Route path="purchases/new" element={<PurchaseFormPage />} />
          <Route path="purchases/:id" element={<PurchaseDetailsPage />} />
          <Route path="purchases/:id/edit" element={<PurchaseFormPage />} />
          <Route path="purchases/:id/invoice" element={<PurchaseInvoicePage />} />
          <Route path="suppliers" element={<SuppliersPage />} />
          <Route path="suppliers/:id" element={<SupplierDetailsPage />} />
          <Route path="expenses" element={<ExpensesPage />} />
          <Route path="social" element={<SocialPage />} />
          <Route path="social/new" element={<SocialComposePage />} />
          <Route path="social/:id" element={<SocialPostPage />} />
          <Route path="social/:id/edit" element={<SocialComposePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="reports" element={<ReportsPage />} />
          </Route>
          {/* Phase 2 routes (Meta integrations) are added here. */}
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
