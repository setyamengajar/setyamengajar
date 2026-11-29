import {
  Activity,
  ClipboardCheck,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { UserRole } from '../types/pkl';

export type PageId =
  | 'dashboard'
  | 'students'
  | 'assessment'
  | 'monitoring'
  | 'recap'
  | 'history'
  | 'settings';

interface SidebarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  role: UserRole;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
  coordinatorOnly?: boolean;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Data Siswa', icon: Users },
  { id: 'assessment', label: 'Penilaian PKL', icon: ClipboardCheck },
  { id: 'monitoring', label: 'Monitoring', icon: Activity },
  { id: 'recap', label: 'Rekapitulasi', icon: FileSpreadsheet },
  { id: 'history', label: 'Riwayat Perubahan', icon: History },
  { id: 'settings', label: 'Pengaturan', icon: Settings, coordinatorOnly: true },
];

export function Sidebar({
  activePage,
  onNavigate,
  role,
  isOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.coordinatorOnly || role === 'COORDINATOR'
  );

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="px-5 py-5 border-b border-slate-200 flex items-center justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-blue-950 tracking-tight">
            PKL Assessment
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            TKJ SMKN 1 Doko · 2026/2027
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navigasi Utama">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
        <div className="font-medium text-slate-700">Verifikasi Akhir PKL</div>
        <div>Tanggal Sidang: 14 Des 2026</div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 no-print">{navContent}</aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
