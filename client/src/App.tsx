import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { GuestOnly, RequireCustomer, RequireStaff } from './auth/guards';
import { Loading } from './components/ui';
import { PortalLayout } from './layouts/PortalLayout';
import { NotFound } from './features/auth/AccessStates';
import { AcceptInvite, CreateAccount, ForgotPassword, ResetPassword } from './features/auth/AccountFlows';
import { SignIn } from './features/auth/SignIn';
import { Compare } from './features/catalog/Compare';
import { Discover } from './features/catalog/Discover';
import { About, HowItWorks, Help, LocationPage } from './features/catalog/InfoPages';
import { Inquiry } from './features/catalog/Inquiry';
import { InventorySearch } from './features/catalog/InventorySearch';
import { VehicleDetails } from './features/catalog/VehicleDetails';
import { Account } from './features/garage/Account';
import { Garage } from './features/garage/Garage';
import { Notifications } from './features/garage/Notifications';
import { Saved } from './features/garage/Saved';
import { ApplicationDetails } from './features/purchase/ApplicationDetails';
import { Delivery } from './features/purchase/Delivery';
import { Documents } from './features/purchase/Documents';
import { FinanceApplication } from './features/purchase/FinanceApplication';
import { PurchaseOptions } from './features/purchase/PurchaseOptions';
import { ReviewPurchase } from './features/purchase/ReviewPurchase';
import { TradeIn } from './features/tradein/TradeIn';
import { TradeInDetails } from './features/tradein/TradeInDetails';

// The staff workspace is a separate bundle. It is only downloaded after the staff guard passes.
const StaffRoutes = lazy(() => import('./features/staff/StaffRoutes'));

const router = createBrowserRouter([
  // Customer portal ------------------------------------------------------------
  {
    element: <PortalLayout />,
    children: [
      { index: true, element: <Discover /> },
      { path: 'inventory', element: <InventorySearch /> },
      { path: 'cars/:stockId', element: <VehicleDetails /> },
      { path: 'cars/:stockId/inquire', element: <Inquiry /> },
      { path: 'compare', element: <Compare /> },
      { path: 'how-it-works', element: <HowItWorks /> },
      { path: 'help', element: <Help /> },
      { path: 'about', element: <About /> },
      { path: 'location', element: <LocationPage /> },
      { path: 'trade-in', element: <TradeIn /> },
      {
        element: <RequireCustomer />,
        children: [
          { path: 'garage', element: <Garage /> },
          { path: 'saved', element: <Saved /> },
          { path: 'notifications', element: <Notifications /> },
          { path: 'account', element: <Account /> },
          { path: 'buy/:stockId', element: <PurchaseOptions /> },
          { path: 'garage/applications/:ref', element: <ApplicationDetails /> },
          { path: 'garage/applications/:ref/finance', element: <FinanceApplication /> },
          { path: 'garage/applications/:ref/review', element: <ReviewPurchase /> },
          { path: 'garage/applications/:ref/documents', element: <Documents /> },
          { path: 'garage/applications/:ref/delivery', element: <Delivery /> },
          { path: 'garage/trade-ins/:ref', element: <TradeInDetails /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
  // Authentication ---------------------------------------------------------------
  { path: 'sign-in', element: <GuestOnly><SignIn /></GuestOnly> },
  { path: 'create-account', element: <GuestOnly><CreateAccount /></GuestOnly> },
  { path: 'forgot-password', element: <ForgotPassword /> },
  { path: 'reset-password', element: <ResetPassword /> },
  { path: 'staff/invite/:token', element: <AcceptInvite /> },
  // Staff workspace ----------------------------------------------------------------
  {
    path: 'staff/*',
    element: (
      <RequireStaff>
        <Suspense fallback={<Loading label="Opening workspace" />}>
          <StaffRoutes />
        </Suspense>
      </RequireStaff>
    ),
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}

