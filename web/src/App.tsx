import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import { RequireAuth, RequireRole } from './components/Guards'
import Layout from './components/Layout'
import Login from './pages/Login'
import Careers from './pages/Careers'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import MyProfile from './pages/MyProfile'
import Users from './pages/admin/Users'
import OrgStructure from './pages/admin/OrgStructure'
import Settings from './pages/admin/Settings'
import AuditLogs from './pages/admin/AuditLogs'
import DataImports from './pages/admin/DataImports'
import DataImportDetail from './pages/admin/DataImportDetail'
import JobPositions from './pages/admin/JobPositions'
import EmployeeList from './pages/employees/EmployeeList'
import EmployeeForm from './pages/employees/EmployeeForm'
import EmployeeDetail from './pages/employees/EmployeeDetail'
import Termination from './pages/employees/Termination'
import TerminationReasons from './pages/employees/TerminationReasons'
import JobOpenings from './pages/recruitment/JobOpenings'
import JobOpeningForm from './pages/recruitment/JobOpeningForm'
import JobOpeningDetail from './pages/recruitment/JobOpeningDetail'
import ApplicationDetail from './pages/recruitment/ApplicationDetail'
import Courses from './pages/trainings/Courses'
import CourseEditor from './pages/trainings/CourseEditor'
import LearningPaths from './pages/trainings/LearningPaths'
import Assignments from './pages/trainings/Assignments'
import MyTrainings from './pages/trainings/MyTrainings'
import TrainingPlayer from './pages/trainings/TrainingPlayer'
import Assessment from './pages/trainings/Assessment'
import MyCertificates from './pages/trainings/MyCertificates'
import Certificate from './pages/trainings/Certificate'
import EpiItems from './pages/epi/EpiItems'
import EpiStock from './pages/epi/EpiStock'
import NewDelivery from './pages/epi/NewDelivery'
import Deliveries from './pages/epi/Deliveries'
import EmployeeEpi from './pages/epi/EmployeeEpi'
import Expirations from './pages/epi/Expirations'
import Turnover from './pages/turnover/Turnover'
import TurnoverDetail from './pages/turnover/TurnoverDetail'
import ExecutiveReport from './pages/reports/ExecutiveReport'
import PrintCodes from './pages/epi/PrintCodes'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/trabalhe-conosco" element={<Careers />} />
          <Route element={<RequireAuth><Layout /></RequireAuth>}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/my-profile" element={<MyProfile />} />
            <Route path="/admin/users" element={<RequireRole roles={['ti']}><Users /></RequireRole>} />
            <Route path="/admin/org-structure" element={<RequireRole roles={['ti', 'rh']}><OrgStructure /></RequireRole>} />
            <Route path="/admin/data-imports" element={<RequireRole roles={['ti']}><DataImports /></RequireRole>} />
            <Route path="/admin/data-imports/:id" element={<RequireRole roles={['ti']}><DataImportDetail /></RequireRole>} />
            <Route path="/admin/job-positions" element={<RequireRole roles={['ti', 'rh']}><JobPositions /></RequireRole>} />
            <Route path="/employees" element={<RequireRole roles={['ti', 'diretoria', 'rh', 'gestor']}><EmployeeList /></RequireRole>} />
            <Route path="/employees/new" element={<RequireRole roles={['ti', 'rh']}><EmployeeForm /></RequireRole>} />
            <Route path="/employees/:id" element={<EmployeeDetail />} />
            <Route path="/employees/:id/edit" element={<RequireRole roles={['ti', 'rh']}><EmployeeForm /></RequireRole>} />
            <Route path="/employees/:id/termination" element={<RequireRole roles={['ti', 'rh']}><Termination /></RequireRole>} />
            <Route path="/termination-reasons" element={<RequireRole roles={['ti', 'rh']}><TerminationReasons /></RequireRole>} />
            <Route path="/recruitment/job-openings" element={<RequireRole roles={['ti', 'diretoria', 'rh']}><JobOpenings /></RequireRole>} />
            <Route path="/recruitment/job-openings/new" element={<RequireRole roles={['ti', 'rh']}><JobOpeningForm /></RequireRole>} />
            <Route path="/recruitment/job-openings/:id" element={<RequireRole roles={['ti', 'diretoria', 'rh']}><JobOpeningDetail /></RequireRole>} />
            <Route path="/recruitment/job-openings/:id/edit" element={<RequireRole roles={['ti', 'rh']}><JobOpeningForm /></RequireRole>} />
            <Route path="/recruitment/applications/:id" element={<RequireRole roles={['ti', 'diretoria', 'rh']}><ApplicationDetail /></RequireRole>} />
            <Route path="/trainings/courses" element={<RequireRole roles={['ti', 'rh']}><Courses /></RequireRole>} />
            <Route path="/trainings/courses/new" element={<RequireRole roles={['ti', 'rh']}><CourseEditor /></RequireRole>} />
            <Route path="/trainings/courses/:id/edit" element={<RequireRole roles={['ti', 'rh']}><CourseEditor /></RequireRole>} />
            <Route path="/trainings/learning-paths" element={<RequireRole roles={['ti', 'rh']}><LearningPaths /></RequireRole>} />
            <Route path="/trainings/assignments" element={<RequireRole roles={['ti', 'rh', 'diretoria']}><Assignments /></RequireRole>} />
            <Route path="/trainings/team" element={<RequireRole roles={['gestor', 'ti', 'diretoria', 'rh']}><Assignments manage={false} /></RequireRole>} />
            <Route path="/my-trainings" element={<MyTrainings />} />
            <Route path="/my-trainings/:assignmentId" element={<TrainingPlayer />} />
            <Route path="/my-trainings/:assignmentId/assessment" element={<Assessment />} />
            <Route path="/my-certificates" element={<MyCertificates />} />
            <Route path="/certificates/:id" element={<Certificate />} />
            <Route path="/epi/items" element={<RequireRole roles={['ti', 'rh']}><EpiItems /></RequireRole>} />
            <Route path="/epi/stock" element={<RequireRole roles={['ti', 'rh', 'diretoria']}><EpiStock /></RequireRole>} />
            <Route path="/epi/deliveries/new" element={<RequireRole roles={['ti', 'rh']}><NewDelivery /></RequireRole>} />
            <Route path="/epi/deliveries" element={<RequireRole roles={['ti', 'rh', 'diretoria']}><Deliveries /></RequireRole>} />
            <Route path="/epi/expirations" element={<RequireRole roles={['ti', 'rh', 'diretoria', 'gestor']}><Expirations /></RequireRole>} />
            <Route path="/epi/employee/:employeeId" element={<EmployeeEpi />} />
            <Route path="/my-epis" element={<EmployeeEpi />} />
            <Route path="/turnover" element={<RequireRole roles={['ti', 'diretoria', 'rh', 'gestor']}><Turnover /></RequireRole>} />
            <Route path="/turnover/:employeeId" element={<RequireRole roles={['ti', 'diretoria', 'rh', 'gestor']}><TurnoverDetail /></RequireRole>} />
            <Route path="/reports/executive" element={<RequireRole roles={['ti', 'diretoria', 'rh']}><ExecutiveReport /></RequireRole>} />
            <Route path="/epi/codes" element={<RequireRole roles={['ti', 'rh']}><PrintCodes /></RequireRole>} />
            <Route path="/admin/settings" element={<RequireRole roles={['ti']}><Settings /></RequireRole>} />
            <Route path="/admin/audit-logs" element={<RequireRole roles={['ti', 'diretoria']}><AuditLogs /></RequireRole>} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
