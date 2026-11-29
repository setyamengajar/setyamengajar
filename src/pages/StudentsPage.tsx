import { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { usePkl } from '../context/PklContext';
import {
  bulkImportStudentsWithDudi,
  createOrUpdateDudi,
  createStudentWithAssessment,
  deleteDudiRecord,
  deleteStudentAndAssessment,
  updateStudentRecord,
} from '../services/firestoreService';
import {
  AttendanceStatus,
  CLASS_OPTIONS,
  Dudi,
  LocationRoom,
  PresentationMode,
  ROOM_OPTIONS,
  Student,
  VerificationStatus,
} from '../types/pkl';
import {
  downloadStudentImportTemplate,
  ParsedStudentImportRow,
  parseStudentImportExcel,
} from '../utils/exportReports';

interface StudentsPageProps {
  onSelectStudentForAssessment: (studentId: string) => void;
}

export function StudentsPage({ onSelectStudentForAssessment }: StudentsPageProps) {
  const { students, dudis, userProfile, activeDatasetMode } = usePkl();
  const isCoordinator = userProfile?.role === 'COORDINATOR';
  const isTestData = activeDatasetMode === 'TEST';

  const [activeTab, setActiveTab] = useState<'students' | 'dudi'>('students');
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [dudiFilter, setDudiFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | PresentationMode>('ALL');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Student Modal
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [studentForm, setStudentForm] = useState({
    nis: '',
    fullName: '',
    className: 'XII TKJ 1',
    dudiId: '',
    groupNumber: '',
    attendanceStatus: 'BELUM_DIVERIFIKASI' as AttendanceStatus,
    presentationMode: 'OFFLINE' as PresentationMode,
    presentationLocation: 'Aula Kampus 2',
    presentationSchedule: '14 Des 2026 · 08:00 WIB',
    verificationStatus: 'BELUM_DIVERIFIKASI' as VerificationStatus,
    coordinatorNotes: '',
  });
  const [savingStudent, setSavingStudent] = useState(false);

  // Delete confirmation
  const [deleteTargetStudent, setDeleteTargetStudent] = useState<Student | null>(null);
  const [deleteTargetDudi, setDeleteTargetDudi] = useState<Dudi | null>(null);

  // Excel Import Preview
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<ParsedStudentImportRow[] | null>(null);
  const [importing, setImporting] = useState(false);

  // DUDI Modal
  const [editingDudi, setEditingDudi] = useState<Dudi | null>(null);
  const [showDudiModal, setShowDudiModal] = useState(false);
  const [dudiForm, setDudiForm] = useState({
    name: '',
    address: '',
    locationRoom: 'Aula Kampus 2' as LocationRoom,
    sessionDate: '2026-12-14',
    sessionTime: '08:00 - 15:00 WIB',
    notes: '',
  });
  const [savingDudi, setSavingDudi] = useState(false);

  const classOptions = useMemo(() => {
    const set = new Set([...CLASS_OPTIONS, ...students.map((s) => s.className)]);
    return Array.from(set).sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (dudiFilter !== 'ALL' && s.dudiId !== dudiFilter) return false;
      if (modeFilter !== 'ALL' && s.presentationMode !== modeFilter) return false;
      if (q && !s.fullName.toLowerCase().includes(q) && !s.nis.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [students, searchQuery, classFilter, dudiFilter, modeFilter]);

  const openAddStudentModal = () => {
    const firstDudi = dudis[0];
    setEditingStudent(null);
    setStudentForm({
      nis: '',
      fullName: '',
      className: 'XII TKJ 1',
      dudiId: firstDudi?.id || '',
      groupNumber: '',
      attendanceStatus: 'BELUM_DIVERIFIKASI',
      presentationMode: 'OFFLINE',
      presentationLocation: firstDudi?.locationRoom || 'Aula Kampus 2',
      presentationSchedule: '14 Des 2026 · 08:00 WIB',
      verificationStatus: 'BELUM_DIVERIFIKASI',
      coordinatorNotes: '',
    });
    setShowStudentModal(true);
  };

  const openEditStudentModal = (student: Student) => {
    setEditingStudent(student);
    setStudentForm({
      nis: student.nis,
      fullName: student.fullName,
      className: student.className,
      dudiId: student.dudiId,
      groupNumber: student.groupNumber,
      attendanceStatus: student.attendanceStatus,
      presentationMode: student.presentationMode,
      presentationLocation: student.presentationLocation,
      presentationSchedule: student.presentationSchedule,
      verificationStatus: student.verificationStatus,
      coordinatorNotes: student.coordinatorNotes,
    });
    setShowStudentModal(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenDudi = dudis.find((d) => d.id === studentForm.dudiId);
    if (!chosenDudi) {
      setFeedback({
        type: 'error',
        text: 'Silakan pilih atau buat data DUDI terlebih dahulu sebelum menyimpan siswa.',
      });
      return;
    }

    setSavingStudent(true);
    setFeedback(null);
    try {
      const payload = {
        nis: studentForm.nis.trim(),
        fullName: studentForm.fullName.trim(),
        className: studentForm.className.trim(),
        dudiId: chosenDudi.id,
        dudiName: chosenDudi.name,
        dudiAddress: chosenDudi.address,
        groupNumber: studentForm.groupNumber.trim(),
        attendanceStatus: studentForm.attendanceStatus,
        presentationMode: studentForm.presentationMode,
        presentationLocation: studentForm.presentationLocation.trim(),
        presentationSchedule: studentForm.presentationSchedule.trim(),
        verificationStatus: studentForm.verificationStatus,
        coordinatorNotes: studentForm.coordinatorNotes.trim(),
        isTestData,
      };

      if (editingStudent) {
        await updateStudentRecord(editingStudent.id, payload, students);
        setFeedback({ type: 'success', text: `Data siswa ${payload.fullName} berhasil diperbarui.` });
      } else {
        await createStudentWithAssessment(payload, students);
        setFeedback({ type: 'success', text: `Siswa ${payload.fullName} berhasil ditambahkan.` });
      }
      setShowStudentModal(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data siswa.',
      });
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async () => {
    if (!deleteTargetStudent) return;
    try {
      await deleteStudentAndAssessment(deleteTargetStudent.id);
      setFeedback({
        type: 'success',
        text: `Siswa ${deleteTargetStudent.fullName} berhasil dihapus.`,
      });
      setDeleteTargetStudent(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus siswa.',
      });
    }
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    try {
      const rows = await parseStudentImportExcel(file);
      setImportPreview(rows);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membaca file Excel.',
      });
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!importPreview) return;
    setImporting(true);
    setFeedback(null);
    try {
      const res = await bulkImportStudentsWithDudi({
        rows: importPreview,
        existingStudents: students,
        existingDudis: dudis,
        isTestData,
      });
      setImportPreview(null);
      setFeedback({
        type: 'success',
        text: `Berhasil mengimpor ${res.importedCount} siswa dan membuat ${res.createdDudiCount} DUDI baru.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengimpor data Excel.',
      });
    } finally {
      setImporting(false);
    }
  };

  const openAddDudiModal = () => {
    setEditingDudi(null);
    setDudiForm({
      name: '',
      address: '',
      locationRoom: 'Aula Kampus 2',
      sessionDate: '2026-12-14',
      sessionTime: '08:00 - 15:00 WIB',
      notes: '',
    });
    setShowDudiModal(true);
  };

  const openEditDudiModal = (dudi: Dudi) => {
    setEditingDudi(dudi);
    setDudiForm({
      name: dudi.name,
      address: dudi.address,
      locationRoom: dudi.locationRoom,
      sessionDate: dudi.sessionDate || '2026-12-14',
      sessionTime: dudi.sessionTime || '08:00 - 15:00 WIB',
      notes: dudi.notes || '',
    });
    setShowDudiModal(true);
  };

  const handleSaveDudi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDudi(true);
    setFeedback(null);
    try {
      await createOrUpdateDudi(
        {
          name: dudiForm.name.trim(),
          address: dudiForm.address.trim(),
          locationRoom: dudiForm.locationRoom,
          sessionDate: dudiForm.sessionDate,
          sessionTime: dudiForm.sessionTime.trim(),
          notes: dudiForm.notes.trim(),
          isTestData,
        },
        editingDudi?.id
      );
      setShowDudiModal(false);
      setFeedback({
        type: 'success',
        text: `Data DUDI ${dudiForm.name} berhasil disimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data DUDI.',
      });
    } finally {
      setSavingDudi(false);
    }
  };

  const handleDeleteDudi = async () => {
    if (!deleteTargetDudi) return;
    const usedByStudents = students.some((s) => s.dudiId === deleteTargetDudi.id);
    if (usedByStudents) {
      setFeedback({
        type: 'error',
        text: `DUDI ${deleteTargetDudi.name} masih memiliki siswa terdaftar dan tidak dapat dihapus.`,
      });
      setDeleteTargetDudi(null);
      return;
    }
    try {
      await deleteDudiRecord(deleteTargetDudi.id);
      setFeedback({ type: 'success', text: `DUDI ${deleteTargetDudi.name} berhasil dihapus.` });
      setDeleteTargetDudi(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus DUDI.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-start justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} aria-label="Tutup notifikasi">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation tabs + Coordinator Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            onClick={() => setActiveTab('students')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              activeTab === 'students'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Siswa ({students.length})
          </button>
          <button
            onClick={() => setActiveTab('dudi')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              activeTab === 'dudi'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar DUDI & Ruang ({dudis.length})
          </button>
        </div>

        {isCoordinator && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={downloadStudentImportTemplate}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Download className="w-4 h-4" />
              <span>Template Excel</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => void handleExcelFileSelect(e)}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
            >
              <Upload className="w-4 h-4" />
              <span>Impor Excel Siswa</span>
            </button>

            {activeTab === 'students' ? (
              <button
                onClick={openAddStudentModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Siswa</span>
              </button>
            ) : (
              <button
                onClick={openAddDudiModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah DUDI</span>
              </button>
            )}
          </div>
        )}
      </div>

      {activeTab === 'students' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari NIS atau nama siswa..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Kelas</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={dudiFilter}
              onChange={(e) => setDudiFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua DUDI ({dudis.length})</option>
              {dudis.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as 'ALL' | PresentationMode)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Mode Presentasi</option>
              <option value="OFFLINE">Offline (Tatap Muka)</option>
              <option value="ONLINE">Online (Daring)</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            {filteredStudents.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Tidak ada data siswa yang cocok dengan filter.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">NIS</th>
                    <th className="py-3 px-4">Nama Lengkap</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4">DUDI & Alamat</th>
                    <th className="py-3 px-4">Kelompok</th>
                    <th className="py-3 px-4">Presentasi & Lokasi</th>
                    <th className="py-3 px-4">Status Verifikasi</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {s.nis}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{s.fullName}</td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{s.className}</td>
                      <td className="py-3 px-4 max-w-[240px]">
                        <div className="font-medium text-slate-800 truncate">{s.dudiName}</div>
                        {s.dudiAddress && (
                          <div className="text-xs text-slate-500 truncate">{s.dudiAddress}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                        {s.groupNumber || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <div className="font-semibold">
                          {s.presentationMode} · {s.presentationLocation || '—'}
                        </div>
                        <div className="text-slate-500">{s.presentationSchedule || '14 Des 2026'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            s.verificationStatus === 'TERVERIFIKASI'
                              ? 'text-emerald-700'
                              : s.verificationStatus === 'PERLU_REVISI'
                              ? 'text-red-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {s.verificationStatus.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          onClick={() => onSelectStudentForAssessment(s.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 rounded-md hover:bg-blue-100"
                        >
                          Nilai
                        </button>
                        {isCoordinator && (
                          <>
                            <button
                              onClick={() => openEditStudentModal(s)}
                              className="p-1.5 text-slate-500 hover:text-blue-900 rounded-md hover:bg-slate-100"
                              title="Edit Siswa"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setDeleteTargetStudent(s)}
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                              title="Hapus Siswa"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pembagian Ruang & Jadwal DUDI (14 Desember 2026)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aula Kampus 2 (17 DUDI) · Ruang 1 & Ruang 2 Kampus 1 (18 DUDI) · Mode Online
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            {dudis.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Belum ada data DUDI. Tambahkan DUDI terlebih dahulu atau impor siswa dari Excel.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama DUDI</th>
                    <th className="py-3 px-4">Alamat</th>
                    <th className="py-3 px-4">Lokasi Presentasi</th>
                    <th className="py-3 px-4">Tanggal & Waktu</th>
                    <th className="py-3 px-4 text-right">Siswa</th>
                    {isCoordinator && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {dudis.map((d) => {
                    const count = students.filter((s) => s.dudiId === d.id).length;
                    return (
                      <tr key={d.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-medium text-slate-900 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>{d.name}</span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{d.address || '—'}</td>
                        <td className="py-3 px-4 font-medium text-blue-900 whitespace-nowrap">
                          {d.locationRoom}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {d.sessionDate} · {d.sessionTime || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{count}</td>
                        {isCoordinator && (
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            <button
                              onClick={() => openEditDudiModal(d)}
                              className="p-1.5 text-slate-500 hover:text-blue-900 rounded-md hover:bg-slate-100"
                              title="Edit DUDI"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setDeleteTargetDudi(d)}
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                              title="Hapus DUDI"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Siswa */}
      {showStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingStudent ? 'Edit Data Siswa PKL' : 'Tambah Siswa PKL Baru'}
              </h3>
              <button onClick={() => setShowStudentModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveStudent(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NIS *</label>
                  <input
                    type="text"
                    required
                    value={studentForm.nis}
                    onChange={(e) => setStudentForm({ ...studentForm, nis: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kelas *
                  </label>
                  <select
                    value={studentForm.className}
                    onChange={(e) => setStudentForm({ ...studentForm, className: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {classOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={studentForm.fullName}
                  onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    DUDI Mitra *
                  </label>
                  <select
                    required
                    value={studentForm.dudiId}
                    onChange={(e) => {
                      const d = dudis.find((x) => x.id === e.target.value);
                      setStudentForm({
                        ...studentForm,
                        dudiId: e.target.value,
                        presentationLocation: d?.locationRoom || studentForm.presentationLocation,
                      });
                    }}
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
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor Kelompok
                  </label>
                  <input
                    type="text"
                    value={studentForm.groupNumber}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, groupNumber: e.target.value })
                    }
                    placeholder="Contoh: KLP-01"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mode Presentasi
                  </label>
                  <select
                    value={studentForm.presentationMode}
                    onChange={(e) =>
                      setStudentForm({
                        ...studentForm,
                        presentationMode: e.target.value as PresentationMode,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="OFFLINE">OFFLINE</option>
                    <option value="ONLINE">ONLINE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lokasi Presentasi
                  </label>
                  <input
                    type="text"
                    value={studentForm.presentationLocation}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, presentationLocation: e.target.value })
                    }
                    placeholder="Aula Kampus 2 / Ruang 1"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jadwal Presentasi
                  </label>
                  <input
                    type="text"
                    value={studentForm.presentationSchedule}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, presentationSchedule: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Kehadiran
                  </label>
                  <select
                    value={studentForm.attendanceStatus}
                    onChange={(e) =>
                      setStudentForm({
                        ...studentForm,
                        attendanceStatus: e.target.value as AttendanceStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="BELUM_DIVERIFIKASI">Belum Diverifikasi</option>
                    <option value="HADIR">Hadir</option>
                    <option value="IZIN">Izin</option>
                    <option value="TIDAK_HADIR">Tidak Hadir</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Verifikasi
                  </label>
                  <select
                    value={studentForm.verificationStatus}
                    onChange={(e) =>
                      setStudentForm({
                        ...studentForm,
                        verificationStatus: e.target.value as VerificationStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="BELUM_DIVERIFIKASI">Belum Diverifikasi</option>
                    <option value="TERVERIFIKASI">Terverifikasi</option>
                    <option value="PERLU_REVISI">Perlu Revisi</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Koordinator
                </label>
                <textarea
                  rows={2}
                  value={studentForm.coordinatorNotes}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, coordinatorNotes: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="px-5 py-2 text-sm font-semibold bg-blue-900 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingStudent ? 'Menyimpan...' : 'Simpan Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit DUDI */}
      {showDudiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingDudi ? 'Edit Data DUDI' : 'Tambah DUDI Mitra'}
              </h3>
              <button onClick={() => setShowDudiModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveDudi(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama DUDI *
                </label>
                <input
                  type="text"
                  required
                  value={dudiForm.name}
                  onChange={(e) => setDudiForm({ ...dudiForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
                <input
                  type="text"
                  value={dudiForm.address}
                  onChange={(e) => setDudiForm({ ...dudiForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lokasi Presentasi
                  </label>
                  <select
                    value={dudiForm.locationRoom}
                    onChange={(e) =>
                      setDudiForm({ ...dudiForm, locationRoom: e.target.value as LocationRoom })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {ROOM_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Waktu Sidang
                  </label>
                  <input
                    type="text"
                    value={dudiForm.sessionTime}
                    onChange={(e) => setDudiForm({ ...dudiForm, sessionTime: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDudiModal(false)}
                  className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingDudi}
                  className="px-5 py-2 text-sm font-semibold bg-blue-900 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingDudi ? 'Menyimpan...' : 'Simpan DUDI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Impor Excel */}
      {importPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Pratinjau Impor Excel ({importPreview.length} Siswa)
                </h3>
                <p className="text-xs text-slate-500">
                  Periksa data sebelum disimpan ke database ({isTestData ? 'Mode Data Uji' : 'Mode Produksi'}).
                </p>
              </div>
              <button onClick={() => setImportPreview(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">NIS</th>
                    <th className="py-2 px-3">Nama Lengkap</th>
                    <th className="py-2 px-3">Kelas</th>
                    <th className="py-2 px-3">DUDI</th>
                    <th className="py-2 px-3">Mode / Lokasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importPreview.slice(0, 50).map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-mono">{row.nis}</td>
                      <td className="py-2 px-3 font-medium">{row.fullName}</td>
                      <td className="py-2 px-3">{row.className}</td>
                      <td className="py-2 px-3">{row.dudiName}</td>
                      <td className="py-2 px-3">
                        {row.presentationMode} · {row.presentationLocation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setImportPreview(null)}
                className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                onClick={() => void handleConfirmExcelImport()}
                disabled={importing}
                className="px-5 py-2 text-sm font-semibold bg-blue-900 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50"
              >
                {importing ? 'Mengimpor...' : `Konfirmasi Impor (${importPreview.length} Siswa)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmations */}
      {deleteTargetStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Hapus Data Siswa?</h3>
            <p className="text-sm text-slate-600">
              Siswa <span className="font-semibold">{deleteTargetStudent.fullName}</span> (NIS{' '}
              {deleteTargetStudent.nis}) beserta lembar penilaiannya akan dihapus permanen.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setDeleteTargetStudent(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                onClick={() => void handleDeleteStudent()}
                className="px-4 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTargetDudi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Hapus Data DUDI?</h3>
            <p className="text-sm text-slate-600">
              Apakah Anda yakin ingin menghapus DUDI{' '}
              <span className="font-semibold">{deleteTargetDudi.name}</span>?
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setDeleteTargetDudi(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                onClick={() => void handleDeleteDudi()}
                className="px-4 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
