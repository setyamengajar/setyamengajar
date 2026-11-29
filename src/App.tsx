import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageId, Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PklProvider, usePkl } from './context/PklContext';
import { AssessmentPage } from './pages/AssessmentPage';
import { AuditLogPage } from './pages/AuditLogPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { RecapPage } from './pages/RecapPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudentsPage } from './pages/StudentsPage';

function MainShell() {
  const {
    firebaseUser,
    userProfile,
    authLoading,
    activeDatasetMode,
    lastSyncedAt,
    logout,
  } = usePkl();

  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900">
            Memuat PKL Assessment & Verification System...
          </div>
          <div className="text-xs text-slate-500">Memverifikasi sesi dan hak akses pengguna</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <LoginPage />;
  }

  const handleOpenStudentAssessment = (studentId: string) => {
    setSelectedStudentId(studentId);
    setActivePage('assessment');
  };

  const handleNavigate = (page: PageId) => {
    if (page === 'settings' && userProfile.role !== 'COORDINATOR') {
      setActivePage('dashboard');
      return;
    }
    setActivePage(page);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        role={userProfile.role}
        isOpenMobile={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activePage={activePage}
          userProfile={userProfile}
          activeDatasetMode={activeDatasetMode}
          lastSyncedAt={lastSyncedAt}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onLogout={() => void logout()}
        />

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardPage
              onSelectStudentForAssessment={handleOpenStudentAssessment}
              onNavigate={handleNavigate}
            />
          )}
          {activePage === 'students' && (
            <StudentsPage onSelectStudentForAssessment={handleOpenStudentAssessment} />
          )}
          {activePage === 'assessment' && (
            <AssessmentPage initialStudentId={selectedStudentId} />
          )}
          {activePage === 'monitoring' && (
            <MonitoringPage onSelectStudentForAssessment={handleOpenStudentAssessment} />
          )}
          {activePage === 'recap' && <RecapPage />}
          {activePage === 'history' && <AuditLogPage />}
          {activePage === 'settings' && <SettingsPage />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PklProvider>
        <MainShell />
      </PklProvider>
    </ErrorBoundary>
  );
}
