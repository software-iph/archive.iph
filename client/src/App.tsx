import type { ReactElement } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Navbar from './components/Navbar';
import ArchivePage from './pages/archive/ArchivePage';
import ArchiveUsers from './pages/archive/ArchiveUsers';
import ArchiveLog from './pages/archive/ArchiveLog';

function App() {
  const isAuthenticated = !!localStorage.getItem('token');
  const signedIn = (page: ReactElement) => (isAuthenticated ? page : <Navigate to="/login" />);

  return (
    <Router>
      <div dir="rtl" className="min-h-screen bg-slate-50 text-slate-900 font-sans">
        {isAuthenticated && <Navbar />}
        <main className={isAuthenticated ? 'pt-16' : ''}>
          <Routes>
            <Route path="/login" element={!isAuthenticated ? <Login /> : <Navigate to="/" />} />
            <Route path="/" element={signedIn(<ArchivePage />)} />
            <Route path="/users" element={signedIn(<ArchiveUsers />)} />
            <Route path="/log" element={signedIn(<ArchiveLog />)} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
