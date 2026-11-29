import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Lock, Printer } from 'lucide-react';
import { usePkl } from '../context/PklContext';
import { lockStudentAssessment } from '../services/firestoreService';
import { buildRecapRows, exportRecapExcel, exportRecapPdf } from '../utils/exportReports';

type ExportScope = 'ALL' | 'CLASS' | 'DUDI' | 'STATUS' | 'STUDENT';

export function RecapPage() {
  const { students, dudis, assessmentsMap, userProfile } = usePkl();
  const isCoordinator = userProfile?.role === 'COORDINATOR';

  const [scope, setScope] = useState<ExportScope>('ALL');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedDudiId, setSelectedDudiId] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<'BELUM_LENGKAP' | 'SEMENTARA' | 'FINAL'>(
    'FINAL'
  );
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [lockingBatch, setLockingBatch] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const classOptions = useMemo(
    () => Array.from(new Set(students.map((s) => s.className))).sort(),
    [students]
  );

  const filteredStudents = useMemo(() => {
    if (scope === 'CLASS' && selectedClass) {
      return students.filter((s) => s.className === selectedClass);
    }
    if (scope === 'DUDI' && selectedDudiId) {
      return students.filter((s) => s.dudiId === selectedDudiId);
    }
    if (scope === 'STATUS') {
      return students.filter((s) => {
        const status = assessmentsMap.get(s.id)?.status ?? 'BELUM_LENGKAP';
        return status === selectedStatus;
      });
    }
    if (scope === 'STUDENT' && selectedStudentId) {
      return students.filter((s) => s.id === selectedStudentId);
    }
    return students;
  }, [
    scope,
    selectedClass,
    selectedDudiId,
    selectedStatus,
    selectedStudentId,
    students,
    assessmentsMap,
  ]);

  const rows = useMemo(
    () => buildRecapRows(filteredStudents, assessmentsMap),
    [filteredStudents, assessmentsMap]
  );

  const filterMeta = useMemo(() => {
    if (scope === 'CLASS' && selectedClass) {
      return { filterDescription: `Kelas ${selectedClass}`, filenameSuffix: selectedClass };
    }
    if (scope === 'DUDI' && selectedDudiId) {
      const d = dudis.find((x) => x.id === selectedDudiId);
      return {
        filterDescription: `DUDI ${d?.name || selectedDudiId}`,
        filenameSuffix: d?.name || 'DUDI',
      };
    }
    if (scope === 'STATUS') {
      const label =
        selectedStatus === 'FINAL'
          ? 'Nilai Akhir Final'
          : selectedStatus === 'SEMENTARA'
          ? 'Nilai Akhir Sementara'
          : 'Belum Lengkap';
      return { filterDescription: `Status: ${label}`, filenameSuffix: selectedStatus };
    }
    if (scope === 'STUDENT' && selectedStudentId) {
      const s = students.find((x) => x.id === selectedStudentId);
      return {
        filterDescription: `Siswa: ${s?.fullName || selectedStudentId}`,
        filenameSuffix: s?.nis || 'Siswa',
      };
    }
    return { filterDescription: 'Semua Siswa', filenameSuffix: 'Semua_Siswa' };
  }, [scope, selectedClass, selectedDudiId, selectedStatus, selectedStudentId, dudis, students]);

  const unlockableCompleteStudents = useMemo(
    () =>
      filteredStudents.filter((s) => {
        const a = assessmentsMap.get(s.id);
        return a && a.isComplete && !a.isLocked;
      }),
    [filteredStudents, assessmentsMap]
  );

  const handleBatchLock = async () => {
    if (!userProfile || unlockableCompleteStudents.length === 0) return;
    setLockingBatch(true);
    setFeedback(null);
    let count = 0;
    try {
      for (const st of unlockableCompleteStudents) {
        await lockStudentAssessment({ student: st, actor: userProfile });
        count += 1;
      }
      setFeedback(`${count} siswa berstatus lengkap 6/6 berhasil dikunci sebagai NILAI AKHIR FINAL.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal mengunci sebagian data.');
    } finally {
      setLockingBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50 text-sm text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Filter & Export Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Filter & Ekspor Rekapitulasi Nilai
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Nilai akhir final hanya ditampilkan untuk siswa yang sudah lengkap 6/6 dan dikunci Koordinator.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isCoordinator && unlockableCompleteStudents.length > 0 && (
              <button
                onClick={() => void handleBatchLock()}
                disabled={lockingBatch}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {lockingBatch
                    ? 'Mengunci...'
                    : `Kunci Semua Lengkap (${unlockableCompleteStudents.length})`}
                </span>
              </button>
            )}

            <button
              onClick={() => exportRecapExcel(rows, filterMeta)}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-blue-900 text-white rounded-lg hover:bg-blue-800 disabled:opacity-40"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Ekspor Excel (.xlsx)</span>
            </button>

            <button
              onClick={() => exportRecapPdf(rows, filterMeta)}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-800 text-white rounded-lg hover:bg-slate-900 disabled:opacity-40"
            >
              <FileText className="w-4 h-4" />
              <span>Ekspor PDF</span>
            </button>

            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Cakupan Data</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as ExportScope)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">1. Semua Siswa</option>
              <option value="CLASS">2. Berdasarkan Kelas</option>
              <option value="DUDI">3. Berdasarkan DUDI</option>
              <option value="STATUS">4. Berdasarkan Status Kelengkapan</option>
              <option value="STUDENT">5. Per Siswa</option>
            </select>
          </div>

          {scope === 'CLASS' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Pilih Kelas</label>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Kelas --</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'DUDI' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Pilih DUDI</label>
              <select
                value={selectedDudiId}
                onChange={(e) => setSelectedDudiId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih DUDI --</option>
                {dudis.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'STATUS' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Pilih Status</label>
              <select
                value={selectedStatus}
                onChange={(e) =>
                  setSelectedStatus(e.target.value as 'BELUM_LENGKAP' | 'SEMENTARA' | 'FINAL')
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="FINAL">NILAI AKHIR FINAL (Terkunci)</option>
                <option value="SEMENTARA">NILAI AKHIR SEMENTARA (Belum Dikunci)</option>
                <option value="BELUM_LENGKAP">BELUM LENGKAP</option>
              </select>
            </div>
          )}

          {scope === 'STUDENT' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Pilih Siswa</label>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Siswa --</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nis} — {s.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Printable Recap Sheet */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">
            LEMBAR REKAPITULASI NILAI PKL — TKJ SMK NEGERI 1 DOKO
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Tahun Pelajaran 2026/2027 · {filterMeta.filterDescription} · Total: {rows.length} siswa
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <th className="py-2.5 px-3 text-center">No</th>
                <th className="py-2.5 px-3">NIS</th>
                <th className="py-2.5 px-3">Nama</th>
                <th className="py-2.5 px-3">Kelas</th>
                <th className="py-2.5 px-3">DUDI</th>
                <th className="py-2.5 px-2.5 text-right">DUDI</th>
                <th className="py-2.5 px-2.5 text-right">Disiplin</th>
                <th className="py-2.5 px-2.5 text-right">Laporan</th>
                <th className="py-2.5 px-2.5 text-right">Jurnal</th>
                <th className="py-2.5 px-2.5 text-right">Video</th>
                <th className="py-2.5 px-2.5 text-right">Presentasi</th>
                <th className="py-2.5 px-3 text-right">Nilai Akhir</th>
                <th className="py-2.5 px-3">Status Penilaian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-slate-500">
                    Tidak ada data pada filter yang dipilih.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.nis} className="hover:bg-slate-50">
                    <td className="py-2 px-3 text-center font-mono tabular-nums">{r.no}</td>
                    <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">{r.nis}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{r.fullName}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{r.className}</td>
                    <td className="py-2 px-3 max-w-[180px] truncate">{r.dudiName}</td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">{r.dudiScore}</td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                      {r.kedisiplinanScore}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                      {r.laporanScore}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                      {r.jurnalScore}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">{r.videoScore}</td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                      {r.presentasiScore}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                      {r.finalScoreDisplay}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          r.statusLabel === 'NILAI AKHIR FINAL'
                            ? 'text-emerald-700'
                            : r.statusLabel === 'NILAI AKHIR SEMENTARA'
                            ? 'text-blue-900'
                            : 'text-red-700'
                        }`}
                      >
                        {r.statusLabel}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
