import type { ReactElement } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Navbar from './components/Navbar';
import ArchivePage from './pages/archive/ArchivePage';
import ArchiveUsers from './pages/archive/ArchiveUsers';
import ArchiveLog from './pages/archive/ArchiveLog';
import ArchiveSummary from './pages/archive/ArchiveSummary';

function App() {
  const isAuthenticated = !!localStorage.getItem('token');
  const signedIn = (page: ReactElement) => (isAuthenticated ? page : <Navigate to="/login" />);

  return (
    <Router>
      <div dir="rtl" className="min-h-screen bg-paper text-text font-sans">
        {isAuthenticated && <Navbar />}
        <main className={isAuthenticated ? 'pt-[calc(59px+env(safe-area-inset-top))] md:pt-[calc(67px+env(safe-area-inset-top))] pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0' : ''}>
          <Routes>
            <Route path="/login" element={!isAuthenticated ? <Login /> : <Navigate to="/" />} />
            <Route path="/" element={signedIn(<ArchivePage />)} />
            <Route path="/users" element={signedIn(<ArchiveUsers />)} />
            <Route path="/log" element={signedIn(<ArchiveLog />)} />
            <Route path="/summary" element={signedIn(<ArchiveSummary />)} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
