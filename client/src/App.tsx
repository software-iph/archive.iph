import type { ReactElement } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { dir } from './i18n';
import { currentUser, homePath } from './api';
import Login from './pages/Login';
import Navbar from './components/Navbar';
import ArchivePage from './pages/archive/ArchivePage';
import ArchiveUsers from './pages/archive/ArchiveUsers';
import ArchiveLog from './pages/archive/ArchiveLog';
import ArchiveSummary from './pages/archive/ArchiveSummary';
import Dashboard from './pages/codes/Dashboard';
import CodeGenerator from './pages/codes/CodeGenerator';
import Requests from './pages/codes/Requests';
import RequestDetail from './pages/codes/RequestDetail';
import Notifications from './pages/Notifications';
import AdminPanel from './pages/codes/AdminPanel';
import CompanyLevel from './pages/codes/admin/CompanyLevel';
import DepartmentDivision from './pages/codes/admin/DepartmentDivision';
import DocumentTypes from './pages/codes/admin/DocumentTypes';
import Users from './pages/codes/admin/Users';

function App() {
  const isAuthenticated = !!localStorage.getItem('token');
  const user = currentUser();
  const isAdmin = user?.role === 'ADMIN';
  const canCode = !!user?.canCode || isAdmin;

  const signedIn = (page: ReactElement) => (isAuthenticated ? page : <Navigate to="/login" />);
  // Coding pages: admins and people with a department; others go to the archive (the server checks too).
  const coding = (page: ReactElement) => (!isAuthenticated ? <Navigate to="/login" /> : canCode ? page : <Navigate to="/archive" />);
  // The workflow pages: also Document Control, who may have no department.
  const flow = (page: ReactElement) => (!isAuthenticated ? <Navigate to="/login" /> : canCode || user?.documentControl ? page : <Navigate to="/archive" />);
  const adminOnly = (page: ReactElement) => (!isAuthenticated ? <Navigate to="/login" /> : isAdmin ? page : <Navigate to={homePath()} />);

  return (
    <Router>
      <div dir={dir} className="min-h-screen bg-paper text-text font-sans">
        {isAuthenticated && <Navbar />}
        <main className={isAuthenticated ? 'pt-[calc(59px+env(safe-area-inset-top))] md:pt-[calc(111px+env(safe-area-inset-top))] pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0' : ''}>
          <Routes>
            <Route path="/login" element={!isAuthenticated ? <Login /> : <Navigate to={homePath()} />} />
            <Route path="/" element={isAuthenticated ? <Navigate to={homePath()} /> : <Navigate to="/login" />} />

            {/* Coding system */}
            <Route path="/codes" element={coding(<Dashboard />)} />
            <Route path="/codes/new" element={coding(<CodeGenerator />)} />
            <Route path="/codes/requests" element={flow(<Requests />)} />
            <Route path="/codes/requests/:id" element={flow(<RequestDetail />)} />
            <Route path="/admin" element={adminOnly(<AdminPanel />)} />
            <Route path="/admin/company-level" element={adminOnly(<CompanyLevel />)} />
            <Route path="/admin/department-division" element={adminOnly(<DepartmentDivision />)} />
            <Route path="/admin/document-types" element={adminOnly(<DocumentTypes />)} />
            <Route path="/admin/users" element={adminOnly(<Users />)} />

            {/* Mail archive */}
            <Route path="/notifications" element={signedIn(<Notifications />)} />
            <Route path="/archive" element={signedIn(<ArchivePage />)} />
            <Route path="/archive/summary" element={signedIn(<ArchiveSummary />)} />
            <Route path="/archive/users" element={isAdmin ? <Navigate to="/admin/users" replace /> : signedIn(<ArchiveUsers />)} />
            <Route path="/archive/log" element={signedIn(<ArchiveLog />)} />

            {/* Old addresses (bookmarks, old links) */}
            <Route path="/generate" element={<Navigate to="/codes/new" replace />} />
            <Route path="/summary" element={<Navigate to="/archive/summary" replace />} />
            <Route path="/users" element={<Navigate to="/archive/users" replace />} />
            <Route path="/log" element={<Navigate to="/archive/log" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
