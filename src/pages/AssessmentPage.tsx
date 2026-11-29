import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { usePkl } from '../context/PklContext';
import {
  ConcurrencyConflictError,
  lockStudentAssessment,
  saveComponentScore,
  unlockStudentAssessment,
  updateStudentAttendance,
} from '../services/firestoreService';
import {
  AssessmentComponentConfig,
  AttendanceStatus,
  ComponentScoreEntry,
  Student,
} from '../types/pkl';
import {
  createInitialAssessment,
  formatComponentScore,
  formatScore,
  formatTimestamp,
  validateScoreInput,
} from '../utils/scoring';

interface AssessmentPageProps {
  initialStudentId: string | null;
}

export function AssessmentPage({ initialStudentId }: AssessmentPageProps) {
  const { students, dudis, assessmentsMap, components, userProfile } = usePkl();

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(initialStudentId);
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [dudiFilter, setDudiFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'INCOMPLETE' | 'SEMENTARA' | 'FINAL'>('ALL');

  // Score modal state
  const [editingComponent, setEditingComponent] = useState<AssessmentComponentConfig | null>(null);
  const [scoreInput, setScoreInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [expectedCompVersion, setExpectedCompVersion] = useState(0);
  const [modalError, setModalError] = useState<string | null>(null);
  const [conflictLatest, setConflictLatest] = useState<ComponentScoreEntry | null>(null);
  const [savingScore, setSavingScore] = useState(false);

  // Lock / Unlock modal state
  const [showLockConfirm, setShowLockConfirm] = useState(false);
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [lockProcessing, setLockProcessing] = useState(false);

  useEffect(() => {
    if (initialStudentId) {
      setSelectedStudentId(initialStudentId);
    }
  }, [initialStudentId]);

  const classOptions = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.className))).sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const a = assessmentsMap.get(s.id);
      const status = a?.status ?? 'BELUM_LENGKAP';
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (dudiFilter !== 'ALL' && s.dudiId !== dudiFilter) return false;
      if (statusFilter === 'INCOMPLETE' && status !== 'BELUM_LENGKAP') return false;
      if (statusFilter === 'SEMENTARA' && status !== 'SEMENTARA') return false;
      if (statusFilter === 'FINAL' && status !== 'FINAL') return false;
      if (q && !s.fullName.toLowerCase().includes(q) && !s.nis.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [students, assessmentsMap, searchQuery, classFilter, dudiFilter, statusFilter]);

  const activeStudent: Student | null = useMemo(() => {
    if (selectedStudentId) {
      const found = students.find((s) => s.id === selectedStudentId);
      if (found) return found;
    }
    return filteredStudents[0] || students[0] || null;
  }, [selectedStudentId, students, filteredStudents]);

  const activeAssessment = useMemo(() => {
    if (!activeStudent) return null;
    const found = assessmentsMap.get(activeStudent.id);
    if (found) return found;
    return {
      id: activeStudent.id,
      ...createInitialAssessment(activeStudent.id, activeStudent.isTestData),
    };
  }, [activeStudent, assessmentsMap]);

  const openScoreModal = (comp: AssessmentComponentConfig) => {
    if (!activeAssessment) return;
    if (activeAssessment.isLocked) {
      setActionFeedback({
        type: 'error',
        text: 'Penilaian sudah dikunci oleh Koordinator. Hubungi Koordinator jika diperlukan pembukaan kunci.',
      });
      return;
    }
    const entry = activeAssessment.components[comp.key];
    setEditingComponent(comp);
    setScoreInput(entry.filled && entry.score !== null ? String(entry.score) : '');
    setNoteInput(entry.note || '');
    setExpectedCompVersion(entry.componentVersion);
    setModalError(null);
    setConflictLatest(null);
  };

  const handleLoadLatestIntoModal = () => {
    if (!editingComponent || !activeAssessment) return;
    const latest = conflictLatest || activeAssessment.components[editingComponent.key];
    setScoreInput(latest.filled && latest.score !== null ? String(latest.score) : '');
    setNoteInput(latest.note || '');
    setExpectedCompVersion(latest.componentVersion);
    setConflictLatest(null);
    setModalError(null);
  };

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudent || !editingComponent || !userProfile) return;

    const validation = validateScoreInput(scoreInput);
    if (!validation.valid) {
      setModalError(validation.error || 'Nilai harus angka 0 sampai 100.');
      return;
    }

    setSavingScore(true);
    setModalError(null);
    try {
      await saveComponentScore({
        student: activeStudent,
        componentKey: editingComponent.key,
        componentConfig: editingComponent,
        allComponents: components,
        rawScore: scoreInput,
        note: noteInput,
        expectedComponentVersion: expectedCompVersion,
        actor: userProfile,
      });
      setEditingComponent(null);
      setActionFeedback({
        type: 'success',
        text: `Nilai ${editingComponent.name} untuk ${activeStudent.fullName} berhasil disimpan dan disinkronkan real-time.`,
      });
    } catch (err) {
      if (err instanceof ConcurrencyConflictError) {
        setConflictLatest(err.latestEntry);
        setModalError(err.message);
      } else {
        setModalError(err instanceof Error ? err.message : 'Gagal menyimpan nilai.');
      }
    } finally {
      setSavingScore(false);
    }
  };

  const handleConfirmLock = async () => {
    if (!activeStudent || !userProfile) return;
    setLockProcessing(true);
    try {
      await lockStudentAssessment({ student: activeStudent, actor: userProfile });
      setShowLockConfirm(false);
      setActionFeedback({
        type: 'success',
        text: `Nilai akhir ${activeStudent.fullName} telah dikunci menjadi NILAI AKHIR FINAL.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunci nilai.',
      });
      setShowLockConfirm(false);
    } finally {
      setLockProcessing(false);
    }
  };

  const handleConfirmUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudent || !userProfile) return;
    setLockProcessing(true);
    try {
      await unlockStudentAssessment({
        student: activeStudent,
        reason: unlockReason,
        actor: userProfile,
      });
      setShowUnlockModal(false);
      setUnlockReason('');
      setActionFeedback({
        type: 'success',
        text: `Kunci penilaian ${activeStudent.fullName} dibuka kembali dengan alasan tercatat di audit log.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuka kunci penilaian.',
      });
    } finally {
      setLockProcessing(false);
    }
  };

  const handleAttendanceChange = async (status: AttendanceStatus) => {
    if (!activeStudent) return;
    try {
      await updateStudentAttendance(activeStudent.id, status);
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status kehadiran.',
      });
    }
  };

  const progressPct = activeAssessment
    ? Math.round((activeAssessment.completedCount / 6) * 100)
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Shared Student Directory */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col lg:max-h-[calc(100vh-140px)]">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Siswa ({filteredStudents.length})
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              Total: {students.length}
            </span>
          </div>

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

          <div className="grid grid-cols-2 gap-2">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Kelas</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'INCOMPLETE' | 'SEMENTARA' | 'FINAL')
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Status</option>
              <option value="INCOMPLETE">Belum Lengkap</option>
              <option value="SEMENTARA">Lengkap (Sementara)</option>
              <option value="FINAL">Terkunci (Final)</option>
            </select>
          </div>

          <select
            value={dudiFilter}
            onChange={(e) => setDudiFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua DUDI ({dudis.length})</option>
            {dudis.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="divide-y divide-slate-100 overflow-y-auto flex-1 max-h-[340px] lg:max-h-none">
          {filteredStudents.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Tidak ada siswa sesuai pencarian atau filter.
            </div>
          ) : (
            filteredStudents.map((s) => {
              const a = assessmentsMap.get(s.id);
              const count = a?.completedCount ?? 0;
              const isSelected = activeStudent?.id === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setSelectedStudentId(s.id);
                    setActionFeedback(null);
                  }}
                  className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-3 ${
                    isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {s.fullName}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      <span className="font-mono tabular-nums">{s.nis}</span> · {s.className} ·{' '}
                      {s.dudiName}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div
                      className={`text-xs font-mono font-semibold tabular-nums ${
                        a?.isLocked
                          ? 'text-emerald-700'
                          : count === 6
                          ? 'text-blue-900'
                          : 'text-amber-700'
                      }`}
                    >
                      {count}/6
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {a?.isLocked ? 'Final' : count === 6 ? 'Lengkap' : 'Proses'}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Column: Single Collaborative Assessment Sheet */}
      <div className="lg:col-span-8 space-y-5">
        {actionFeedback && (
          <div
            className={`p-4 rounded-xl border text-sm flex items-start justify-between gap-3 ${
              actionFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{actionFeedback.text}</span>
            <button
              onClick={() => setActionFeedback(null)}
              className="p-0.5 hover:opacity-70"
              aria-label="Tutup pesan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!activeStudent || !activeAssessment ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">Belum ada data siswa</p>
            <p className="text-sm text-slate-500">
              Tambahkan atau impor data siswa pada menu Data Siswa untuk mulai melakukan penilaian.
            </p>
          </div>
        ) : (
          <>
            {/* Student Header + Final Score & Lock Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-slate-500">
                    <span className="font-mono tabular-nums">NIS {activeStudent.nis}</span> ·{' '}
                    {activeStudent.className} · Kelompok {activeStudent.groupNumber || '—'}
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">{activeStudent.fullName}</h2>
                  <div className="text-sm text-slate-600">
                    {activeStudent.dudiName}
                    {activeStudent.dudiAddress ? ` · ${activeStudent.dudiAddress}` : ''}
                  </div>
                  <div className="text-xs text-slate-500">
                    Presentasi {activeStudent.presentationMode} ·{' '}
                    {activeStudent.presentationLocation} · {activeStudent.presentationSchedule}
                  </div>
                </div>

                {/* Attendance Quick Selector */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600">
                    Kehadiran Presentasi
                  </label>
                  <select
                    value={activeStudent.attendanceStatus}
                    onChange={(e) =>
                      void handleAttendanceChange(e.target.value as AttendanceStatus)
                    }
                    className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-900"
                  >
                    <option value="BELUM_DIVERIFIKASI">Belum Diverifikasi</option>
                    <option value="HADIR">Hadir</option>
                    <option value="IZIN">Izin</option>
                    <option value="TIDAK_HADIR">Tidak Hadir</option>
                  </select>
                </div>
              </div>

              {/* Completeness & Final Score Bar */}
              <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div className="md:col-span-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700">Kelengkapan Komponen</span>
                    <span
                      className={`font-mono tabular-nums ${
                        activeAssessment.isComplete ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {activeAssessment.completedCount}/6 ·{' '}
                      {activeAssessment.isComplete ? 'LENGKAP' : 'BELUM LENGKAP'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        activeAssessment.isComplete ? 'bg-emerald-600' : 'bg-blue-900'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="md:col-span-4 md:border-l md:border-slate-200 md:pl-5">
                  <div className="text-xs font-medium text-slate-500">
                    {activeAssessment.isLocked
                      ? 'NILAI AKHIR FINAL'
                      : activeAssessment.isComplete
                      ? 'NILAI AKHIR SEMENTARA'
                      : 'STATUS NILAI AKHIR'}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        activeAssessment.isLocked
                          ? 'text-emerald-700'
                          : activeAssessment.isComplete
                          ? 'text-blue-900'
                          : 'text-red-700'
                      }`}
                    >
                      {activeAssessment.isComplete
                        ? formatScore(activeAssessment.finalScore)
                        : 'BELUM LENGKAP'}
                    </span>
                  </div>
                  {activeAssessment.isLocked && activeAssessment.lockedByName && (
                    <div className="text-[11px] text-emerald-700 mt-0.5">
                      Dikunci oleh {activeAssessment.lockedByName} ·{' '}
                      {formatTimestamp(activeAssessment.lockedAt)}
                    </div>
                  )}
                  {!activeAssessment.isLocked && activeAssessment.lastUnlockReason && (
                    <div className="text-[11px] text-amber-700 mt-0.5">
                      Pernah dibuka kembali: {activeAssessment.lastUnlockReason}
                    </div>
                  )}
                </div>

                <div className="md:col-span-3 flex justify-end">
                  {userProfile?.role === 'COORDINATOR' ? (
                    activeAssessment.isLocked ? (
                      <button
                        onClick={() => setShowUnlockModal(true)}
                        className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700 transition-colors"
                      >
                        <Unlock className="w-4 h-4" />
                        <span>Buka Kunci</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => setShowLockConfirm(true)}
                        disabled={!activeAssessment.isComplete}
                        className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <Lock className="w-4 h-4" />
                        <span>Kunci Nilai Final</span>
                      </button>
                    )
                  ) : (
                    <div className="text-xs text-slate-500 text-right">
                      {activeAssessment.isLocked ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                          <Lock className="w-4 h-4" />
                          Nilai Final Terkunci
                        </span>
                      ) : (
                        <span>Menunggu verifikasi Koordinator</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 6 Collaborative Components Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {components.map((comp) => {
                const entry = activeAssessment.components[comp.key];
                const isFilled = entry?.filled ?? false;
                return (
                  <div
                    key={comp.key}
                    className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                      isFilled ? 'border-slate-200' : 'border-red-200 bg-red-50/20'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-medium text-slate-500 tabular-nums">
                            Komponen {comp.order} · Bobot {comp.weight}%
                          </div>
                          <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                            {comp.name}
                          </h3>
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`text-2xl font-bold font-mono tabular-nums ${
                              isFilled ? 'text-blue-900' : 'text-red-700 text-base'
                            }`}
                          >
                            {isFilled ? formatComponentScore(entry.score) : 'Kosong'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        {isFilled ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Terisi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Belum Terisi
                          </span>
                        )}
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-600 truncate">
                          {isFilled
                            ? `Oleh ${entry.updatedByName || 'Penguji'}`
                            : 'Siap diisi penguji mana pun'}
                        </span>
                      </div>

                      {isFilled && Boolean(entry.updatedAt) && (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          <span>Diperbarui {formatTimestamp(entry.updatedAt)}</span>
                        </div>
                      )}

                      {entry?.note && (
                        <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                          Catatan: {entry.note}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={() => openScoreModal(comp)}
                      disabled={activeAssessment.isLocked}
                      className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                        activeAssessment.isLocked
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : isFilled
                          ? 'bg-white border border-blue-900 text-blue-900 hover:bg-blue-50'
                          : 'bg-blue-900 text-white hover:bg-blue-800'
                      }`}
                    >
                      {activeAssessment.isLocked ? (
                        <>
                          <Lock className="w-4 h-4" />
                          <span>Terkunci</span>
                        </>
                      ) : isFilled ? (
                        <>
                          <Edit3 className="w-4 h-4" />
                          <span>EDIT NILAI</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          <span>INPUT NILAI</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Modal Input / Edit Komponen */}
      {editingComponent && activeStudent && userProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  {activeStudent.fullName} · Bobot {editingComponent.weight}%
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  {editingComponent.name}
                </h3>
              </div>
              <button
                onClick={() => setEditingComponent(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Tutup form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
                {conflictLatest && (
                  <button
                    type="button"
                    onClick={handleLoadLatestIntoModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-300 rounded-md font-semibold text-red-800 hover:bg-red-100"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Muat Nilai Terbaru ({conflictLatest.score ?? 'Kosong'})
                  </button>
                )}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveScore(e)} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Nilai Komponen (0 – 100)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  required
                  autoFocus
                  value={scoreInput}
                  onChange={(e) => setScoreInput(e.target.value)}
                  placeholder="Contoh: 88 atau 88.5"
                  className="w-full px-4 py-3 text-lg font-mono font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Catatan Penguji (Opsional)
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Tambahkan catatan verifikasi bila diperlukan..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-700">
                <UserCheck className="w-4 h-4 text-blue-900 shrink-0" />
                <span>
                  Penguji aktif: <span className="font-semibold">{userProfile.name}</span> (
                  {userProfile.code})
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingComponent(null)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  BATAL
                </button>
                <button
                  type="submit"
                  disabled={savingScore || Boolean(conflictLatest)}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingScore ? 'Menyimpan...' : 'SIMPAN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Lock Modal */}
      {showLockConfirm && activeStudent && activeAssessment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Konfirmasi Penguncian Nilai Final</h3>
            <p className="text-sm text-slate-600">
              Anda akan mengunci nilai akhir untuk{' '}
              <span className="font-semibold text-slate-900">{activeStudent.fullName}</span>{' '}
              dengan nilai akhir{' '}
              <span className="font-mono font-bold text-emerald-700 tabular-nums">
                {formatScore(activeAssessment.finalScore)}
              </span>
              . Setelah dikunci, penguji tidak dapat mengubah nilai komponen sampai dibuka kembali
              oleh Koordinator.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setShowLockConfirm(false)}
                className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                onClick={() => void handleConfirmLock()}
                disabled={lockProcessing}
                className="px-4 py-2 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-50"
              >
                {lockProcessing ? 'Mengunci...' : 'Ya, Kunci Nilai Final'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unlock Modal with Mandatory Reason */}
      {showUnlockModal && activeStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Buka Kunci Penilaian</h3>
            <p className="text-sm text-slate-600">
              Pembukaan kunci penilaian untuk{' '}
              <span className="font-semibold text-slate-900">{activeStudent.fullName}</span> wajib
              disertai alasan yang akan tercatat permanen pada audit log.
            </p>
            <form onSubmit={(e) => void handleConfirmUnlock(e)} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Alasan Pembukaan Kunci (minimal 5 karakter)
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  placeholder="Contoh: Perbaikan nilai DUDI berdasarkan dokumen revisi dari pembimbing industri."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowUnlockModal(false);
                    setUnlockReason('');
                  }}
                  className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={lockProcessing || unlockReason.trim().length < 5}
                  className="px-4 py-2 text-sm font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50"
                >
                  {lockProcessing ? 'Memproses...' : 'Buka Kunci Penilaian'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
