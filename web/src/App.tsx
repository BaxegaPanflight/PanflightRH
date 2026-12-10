import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import { RequireAuth, RequireRole } from './components/Guards'
import Layout from './components/Layout'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import MyProfile from './pages/MyProfile'
import Users from './pages/admin/Users'
import OrgStructure from './pages/admin/OrgStructure'
import Settings from './pages/admin/Settings'
import AuditLogs from './pages/admin/AuditLogs'
import DataImports from './pages/admin/DataImports'
import DataImportDetail from './pages/admin/DataImportDetail'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route element={<RequireAuth><Layout /></RequireAuth>}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/my-profile" element={<MyProfile />} />
            <Route path="/admin/users" element={<RequireRole roles={['ti']}><Users /></RequireRole>} />
            <Route path="/admin/org-structure" element={<RequireRole roles={['ti']}><OrgStructure /></RequireRole>} />
            <Route path="/admin/data-imports" element={<RequireRole roles={['ti']}><DataImports /></RequireRole>} />
            <Route path="/admin/data-imports/:id" element={<RequireRole roles={['ti']}><DataImportDetail /></RequireRole>} />
            <Route path="/admin/settings"element={<RequireRole roles={['ti']}><Settings /></RequireRole>} />
            <Route path="/admin/audit-logs" element={<RequireRole roles={['ti', 'diretoria']}><AuditLogs /></RequireRole>} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
