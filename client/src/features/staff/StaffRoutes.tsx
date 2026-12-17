import { Route, Routes } from 'react-router-dom';
import { RequirePermission } from '../../auth/guards';
import StaffLayout from '../../layouts/StaffLayout';
import { ApplicationReview } from './ApplicationReview';
import { Applications } from './Applications';
import { AuditHistory } from './AuditHistory';
import { Inquiries } from './Inquiries';
import { InventoryManagement } from './InventoryManagement';
import { Overview } from './Overview';
import { Reports } from './Reports';
import { TradeInReview } from './TradeInReview';
import { TradeIns } from './TradeIns';
import { Users } from './Users';
import { VehicleEditor } from './VehicleEditor';
import { WorkspaceSettings } from './WorkspaceSettings';

/** Staff workspace routes. Mounted only behind <RequireStaff>; each tool is also gated by permission. */
export default function StaffRoutes() {
  return (
    <Routes>
      <Route element={<StaffLayout />}>
        <Route index element={<Overview />} />
        <Route path="inventory" element={<RequirePermission permission="inventory.view"><InventoryManagement /></RequirePermission>} />
        <Route path="inventory/new" element={<RequirePermission permission="inventory.edit"><VehicleEditor /></RequirePermission>} />
        <Route path="inventory/:stockId" element={<RequirePermission permission="inventory.view"><VehicleEditor /></RequirePermission>} />
        <Route path="inquiries" element={<RequirePermission permission="inquiries.view"><Inquiries /></RequirePermission>} />
        <Route path="applications" element={<RequirePermission permission="applications.view"><Applications /></RequirePermission>} />
        <Route path="applications/:ref" element={<RequirePermission permission="applications.view"><ApplicationReview /></RequirePermission>} />
        <Route path="trade-ins" element={<RequirePermission permission="tradeins.view"><TradeIns /></RequirePermission>} />
        <Route path="trade-ins/:ref" element={<RequirePermission permission="tradeins.view"><TradeInReview /></RequirePermission>} />
        <Route path="users" element={<RequirePermission permission="staff.manage"><Users /></RequirePermission>} />
        <Route path="reports" element={<RequirePermission permission="reports.view"><Reports /></RequirePermission>} />
        <Route path="audit" element={<RequirePermission permission="audit.read"><AuditHistory /></RequirePermission>} />
        <Route path="settings" element={<RequirePermission permission="settings.manage"><WorkspaceSettings /></RequirePermission>} />
        <Route path="*" element={<div className="card"><h1 className="h2">Not found</h1><p className="silver">This workspace page doesn’t exist.</p></div>} />
      </Route>
    </Routes>
  );
}
