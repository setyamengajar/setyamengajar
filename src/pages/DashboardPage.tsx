import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  Radio,
  Search,
  Users,
} from 'lucide-react';
import { usePkl } from '../context/PklContext';
import { PageId } from '../components/Sidebar';
import { formatTimestamp } from '../utils/scoring';

interface DashboardPageProps {
  onSelectStudentForAssessment: (studentId: string) => void;
  onNavigate: (page: PageId) => void;
}

export function DashboardPage({
  onSelectStudentForAssessment,
  onNavigate,
}: DashboardPageProps) {
  const {
    students,
    dudis,
    assessmentsMap,
    logs,
    roster,
    globalSettings,
    lastSyncedAt,
    dataLoading,
  } = usePkl();

  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [dudiFilter, setDudiFilter] = useState('ALL');

  const classNames = useMemo(() => {
    const set = new Set(students.map((s) => s.className));
    return Array.from(set).sort();
  }, [students]);

  const metrics = useMemo(() => {
    const totalStudents = students.length;
    let completeCount = 0;
    let lockedCount = 0;
    let emptyComponentCount = 0;
    const perClass = new Map<string, { total: number; complete: number }>();

    for (const s of students) {
      const a = assessmentsMap.get(s.id);
      const completed = a?.completedCount ?? 0;
      const isComplete = a?.isComplete ?? false;
      if (isComplete) completeCount += 1;
      if (a?.isLocked) lockedCount += 1;
      emptyComponentCount += 6 - completed;

      const cur = perClass.get(s.className) || { total: 0, complete: 0 };
      cur.total += 1;
      if (isComplete) cur.complete += 1;
      perClass.set(s.className, cur);
    }

    const incompleteCount = totalStudents - completeCount;
    const pct = totalStudents > 0 ? Math.round((completeCount / totalStudents) * 1000) / 10 : 0;

    return {
      totalStudents,
      completeCount,
      incompleteCount,
      lockedCount,
      emptyComponentCount,
      completionPct: pct,
      perClass: Array.from(perClass.entries()).sort((a, b) => a[0].localeCompare(b[0])),
    };
  }, [students, assessmentsMap]);

  const activeExaminerCount = useMemo(() => {
    const active = roster.filter((r) => r.isActive && r.role === 'EXAMINER');
    return active.length > 0 ? active.length : globalSettings.targetExaminerCount;
  }, [roster, globalSettings.targetExaminerCount]);

  const filteredIncompleteStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const a = assessmentsMap.get(s.id);
      const isComplete = a?.isComplete ?? false;
      if (isComplete) return false;
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (dudiFilter !== 'ALL' && s.dudiId !== dudiFilter) return false;
      if (q && !s.fullName.toLowerCase().includes(q) && !s.nis.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [students, assessmentsMap, searchQuery, classFilter, dudiFilter]);

  const recentLogs = logs.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Live Status Banner */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm">
          <Radio className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-medium text-slate-900">
            Pembaruan Real-Time Firestore Aktif
          </span>
          <span className="text-slate-400" aria-hidden="true">·</span>
          <span className="text-slate-600">
            Satu lembar nilai bersama untuk seluruh tim penguji
          </span>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          {lastSyncedAt
            ? `Sinkronisasi terakhir: ${lastSyncedAt.toLocaleTimeString('id-ID')}`
            : 'Menunggu sinkronisasi...'}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Siswa Terdaftar</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {dataLoading ? '—' : metrics.totalStudents}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Target kuota: {globalSettings.targetStudentCount} siswa
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Tim Penguji Aktif</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {activeExaminerCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Target: {globalSettings.targetExaminerCount} penguji
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-emerald-700">Penilaian Lengkap (6/6)</div>
          <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {metrics.completeCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.lockedCount} siswa sudah dikunci final
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-red-700">Belum Lengkap (0–5/6)</div>
          <div className="mt-2 text-2xl font-bold text-red-700 tabular-nums">
            {metrics.incompleteCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Perlu input komponen</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-blue-900">Persentase Kelengkapan</div>
          <div className="mt-2 text-2xl font-bold text-blue-900 tabular-nums">
            {metrics.completionPct}%
          </div>
          <div className="mt-2 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-900 rounded-full transition-all"
              style={{ width: `${metrics.completionPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-amber-700">Komponen Masih Kosong</div>
          <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
            {metrics.emptyComponentCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Dari {metrics.totalStudents * 6} total slot nilai
          </div>
        </div>
      </div>

      {/* Per-Class Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Jumlah Siswa & Kelengkapan per Kelas
          </h2>
          <button
            onClick={() => onNavigate('monitoring')}
            className="text-sm font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
          >
            <span>Lihat Monitoring Lengkap</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {metrics.perClass.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500">
            Belum ada data siswa pada mode dataset aktif. Tambahkan atau impor data siswa di menu Data Siswa.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {metrics.perClass.map(([cls, stat]) => {
              const clsPct = stat.total > 0 ? Math.round((stat.complete / stat.total) * 100) : 0;
              return (
                <div
                  key={cls}
                  className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{cls}</span>
                    <span className="text-xs font-mono text-slate-600 tabular-nums">
                      {stat.complete}/{stat.total}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        clsPct === 100 ? 'bg-emerald-600' : 'bg-blue-900'
                      }`}
                      style={{ width: `${clsPct}%` }}
                    />
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {stat.total} siswa · {clsPct}% lengkap
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main 2-Column Split: Incomplete Students + Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Incomplete Students Table */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Daftar Siswa Belum Lengkap ({filteredIncompleteStudents.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Klik "Isi Nilai" untuk langsung melengkapi komponen yang masih kosong.
                </p>
              </div>
              <button
                onClick={() => onNavigate('assessment')}
                className="px-3.5 py-2 bg-blue-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                Buka Lembar Penilaian
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama atau NIS..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
              >
                <option value="ALL">Semua Kelas</option>
                {classNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={dudiFilter}
                onChange={(e) => setDudiFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
              >
                <option value="ALL">Semua DUDI ({dudis.length})</option>
                {dudis.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            {students.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">Belum ada data siswa</p>
                <p className="text-xs text-slate-500">
                  Silakan tambahkan siswa melalui Excel atau aktifkan Data Uji di Pengaturan.
                </p>
              </div>
            ) : filteredIncompleteStudents.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-medium text-slate-900">
                  Seluruh siswa pada filter ini sudah lengkap 6/6 komponen
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">NIS</th>
                    <th className="py-2.5 px-4">Nama Siswa</th>
                    <th className="py-2.5 px-4">Kelas</th>
                    <th className="py-2.5 px-4">DUDI</th>
                    <th className="py-2.5 px-4 text-right">Kelengkapan</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredIncompleteStudents.slice(0, 20).map((student) => {
                    const assessment = assessmentsMap.get(student.id);
                    const count = assessment?.completedCount ?? 0;
                    return (
                      <tr key={student.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {student.nis}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {student.fullName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {student.className}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-[200px] truncate">
                          {student.dudiName}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-700 tabular-nums">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {count}/6
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => onSelectStudentForAssessment(student.id)}
                            className="px-3 py-1.5 bg-blue-900 text-white text-xs font-medium rounded-md hover:bg-blue-800 transition-colors"
                          >
                            Isi Nilai
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {filteredIncompleteStudents.length > 20 && (
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
              <span>
                Menampilkan 20 dari {filteredIncompleteStudents.length} siswa yang belum lengkap.
              </span>
              <button
                onClick={() => onNavigate('assessment')}
                className="font-semibold text-blue-900 hover:underline"
              >
                Lihat semua di Penilaian PKL
              </button>
            </div>
          )}
        </div>

        {/* Recent Audit Activity */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Aktivitas Input Terakhir</h2>
              <p className="text-xs text-slate-500 mt-0.5">Pembaruan nilai kolaboratif terkini</p>
            </div>
            <button
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-blue-900 hover:underline"
            >
              Semua Riwayat
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto">
            {recentLogs.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Belum ada riwayat perubahan nilai.
              </div>
            ) : (
              recentLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 truncate">
                      {log.actorName}
                    </span>
                    <span className="text-slate-500 tabular-nums shrink-0">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700">
                    {log.actionType === 'LOCK' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <Lock className="w-3.5 h-3.5" />
                        Mengunci nilai final {log.studentName}
                      </span>
                    ) : log.actionType === 'UNLOCK' ? (
                      <span className="text-amber-700 font-medium">
                        Membuka kunci nilai {log.studentName}
                      </span>
                    ) : (
                      <span>
                        {log.actionType === 'CREATE' ? 'Mengisi' : 'Mengubah'}{' '}
                        <span className="font-medium">{log.componentName}</span> untuk{' '}
                        <span className="font-medium">{log.studentName}</span>:{' '}
                        <span className="font-mono font-semibold text-blue-900 tabular-nums">
                          {log.previousScore !== null ? `${log.previousScore} → ` : ''}
                          {log.newScore}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    <span>{log.className}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{log.studentNis}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
