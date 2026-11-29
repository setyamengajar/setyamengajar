import { LogOut, Menu, Radio } from 'lucide-react';
import { DatasetMode, UserProfile } from '../types/pkl';
import { PageId } from './Sidebar';

interface TopBarProps {
  activePage: PageId;
  userProfile: UserProfile;
  activeDatasetMode: DatasetMode;
  lastSyncedAt: Date | null;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
}

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard Penilaian PKL',
  students: 'Data Siswa, DUDI & Jadwal Presentasi',
  assessment: 'Lembar Penilaian Kolaboratif PKL',
  monitoring: 'Monitoring Progres Penilaian',
  recap: 'Rekapitulasi & Ekspor Laporan',
  history: 'Riwayat Perubahan & Audit Log',
  settings: 'Pengaturan Sistem & Hak Akses',
};

export function TopBar({
  activePage,
  userProfile,
  activeDatasetMode,
  lastSyncedAt,
  onOpenMobileMenu,
  onLogout,
}: TopBarProps) {
  return (
    <header className="bg-white border-b border-slate-200 px-4 lg:px-8 py-3.5 flex items-center justify-between gap-4 shrink-0 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
          aria-label="Buka menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-base lg:text-lg font-semibold text-slate-900 truncate">
            {PAGE_TITLES[activePage]}
          </h1>
          <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <Radio className="w-3.5 h-3.5" />
              Sinkron Real-Time
            </span>
            {lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Pembaruan {lastSyncedAt.toLocaleTimeString('id-ID')}
                </span>
              </>
            )}
            {activeDatasetMode === 'TEST' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 font-semibold">Mode Data Uji</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <div className="hidden sm:block text-right">
          <div className="text-sm font-medium text-slate-900 whitespace-nowrap">
            {userProfile.name}
          </div>
          <div className="text-xs text-slate-500 whitespace-nowrap">
            {userProfile.role === 'COORDINATOR' ? 'Koordinator PKL' : 'Penguji PKL'} ·{' '}
            <span className="font-mono">{userProfile.code}</span>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar</span>
        </button>
      </div>
    </header>
  );
}
