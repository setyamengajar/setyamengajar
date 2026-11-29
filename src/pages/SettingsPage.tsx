import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Plus,
  Save,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { usePkl } from '../context/PklContext';
import {
  clearTestDataset,
  deleteUserRecord,
  inviteOrCreateUser,
  seedTestDataset133,
  updateComponentWeights,
  updateGlobalSettings,
  updateUserAccess,
} from '../services/firestoreService';
import {
  AssessmentComponentConfig,
  DatasetMode,
  UserProfile,
  UserRole,
} from '../types/pkl';
import { validateWeightsTotal } from '../utils/scoring';

export function SettingsPage() {
  const {
    userProfile,
    managedUsers,
    components,
    globalSettings,
    assessmentsMap,
    testStudentsCount,
    prodStudentsCount,
  } = usePkl();

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // 1. User Management State
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    role: 'EXAMINER' as UserRole,
    code: 'P-01',
    isActive: true,
  });
  const [savingUser, setSavingUser] = useState(false);

  // 2. Component Weights State
  const [weightDraft, setWeightDraft] = useState<AssessmentComponentConfig[]>(components);
  const [savingWeights, setSavingWeights] = useState(false);

  useEffect(() => {
    setWeightDraft(components);
  }, [components]);

  // 3. Global Settings & Dataset Isolation State
  const [settingsForm, setSettingsForm] = useState(globalSettings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [seedingTest, setSeedingTest] = useState(false);
  const [clearingTest, setClearingTest] = useState(false);

  useEffect(() => {
    setSettingsForm(globalSettings);
  }, [globalSettings]);

  // Deduplicate users by email (preferring claimed UID doc over pre_ doc)
  const consolidatedUsers = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of managedUsers) {
      const key = u.email.toLowerCase();
      const existing = map.get(key);
      if (!existing || (!u.id.startsWith('pre_') && existing.id.startsWith('pre_'))) {
        map.set(key, u);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [managedUsers]);

  if (userProfile?.role !== 'COORDINATOR') {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-2">
        <Shield className="w-8 h-8 text-red-700 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Akses Terbatas Koordinator</h2>
        <p className="text-sm text-slate-600">
          Pengaturan akun penguji, bobot komponen, dan konfigurasi sistem hanya dapat diakses oleh
          Koordinator PKL.
        </p>
      </div>
    );
  }

  const weightValidation = validateWeightsTotal(weightDraft);

  const handleOpenAddUser = () => {
    const nextNum = consolidatedUsers.filter((u) => u.role === 'EXAMINER').length + 1;
    setEditingUser(null);
    setUserForm({
      name: '',
      email: '',
      role: 'EXAMINER',
      code: `P-${String(nextNum).padStart(2, '0')}`,
      isActive: true,
    });
    setShowInviteModal(true);
  };

  const handleOpenEditUser = (user: UserProfile) => {
    setEditingUser(user);
    setUserForm({
      name: user.name,
      email: user.email,
      role: user.role,
      code: user.code,
      isActive: user.isActive,
    });
    setShowInviteModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setFeedback(null);
    try {
      if (editingUser) {
        await updateUserAccess(userProfile.uid, editingUser.id, {
          name: userForm.name,
          role: userForm.role,
          code: userForm.code,
          isActive: userForm.isActive,
        });
        setFeedback({ type: 'success', text: `Akun ${userForm.name} berhasil diperbarui.` });
      } else {
        await inviteOrCreateUser(userProfile.uid, userForm);
        setFeedback({
          type: 'success',
          text: `Akun ${userForm.name} (${userForm.email}) berhasil didaftarkan.`,
        });
      }
      setShowInviteModal(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan akun pengguna.',
      });
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u: UserProfile) => {
    if (u.uid === userProfile.uid) {
      setFeedback({ type: 'error', text: 'Anda tidak dapat menghapus akun Anda sendiri.' });
      return;
    }
    try {
      await deleteUserRecord(userProfile.uid, u.id);
      setFeedback({ type: 'success', text: `Akses akun ${u.name} dihapus.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus akun.',
      });
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightValidation.valid) {
      setFeedback({ type: 'error', text: weightValidation.error || 'Total bobot harus 100%.' });
      return;
    }
    setSavingWeights(true);
    setFeedback(null);
    try {
      await updateComponentWeights(
        userProfile.uid,
        weightDraft,
        Array.from(assessmentsMap.values())
      );
      setFeedback({
        type: 'success',
        text: 'Bobot komponen berhasil disimpan dan nilai akhir sementara telah dihitung ulang.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan bobot.',
      });
    } finally {
      setSavingWeights(false);
    }
  };

  const handleSaveGlobalSettings = async (modeOverride?: DatasetMode) => {
    setSavingSettings(true);
    setFeedback(null);
    try {
      const next = {
        schoolName: settingsForm.schoolName,
        programName: settingsForm.programName,
        academicYear: settingsForm.academicYear,
        presentationDate: settingsForm.presentationDate,
        targetStudentCount: Number(settingsForm.targetStudentCount),
        targetExaminerCount: Number(settingsForm.targetExaminerCount),
        activeDatasetMode: modeOverride || settingsForm.activeDatasetMode,
        isAssessmentOpen: settingsForm.isAssessmentOpen,
      };
      await updateGlobalSettings(userProfile.uid, next);
      setFeedback({
        type: 'success',
        text: modeOverride
          ? `Mode dataset aktif diubah ke ${modeOverride === 'TEST' ? 'DATA UJI' : 'PRODUKSI'}.`
          : 'Pengaturan sistem berhasil disimpan.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSeed133Test = async () => {
    setSeedingTest(true);
    setFeedback(null);
    try {
      const res = await seedTestDataset133(userProfile);
      await handleSaveGlobalSettings('TEST');
      setFeedback({
        type: 'success',
        text: `Berhasil membuat ${res.studentsCreated} siswa uji dan ${res.dudisCreated} DUDI uji (terisolasi dari data produksi).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat data uji.',
      });
    } finally {
      setSeedingTest(false);
    }
  };

  const handleClearTest = async () => {
    setClearingTest(true);
    setFeedback(null);
    try {
      const count = await clearTestDataset(userProfile);
      await handleSaveGlobalSettings('PRODUCTION');
      setFeedback({
        type: 'success',
        text: `${count} data siswa uji telah dibersihkan dan mode kembali ke PRODUKSI.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus data uji.',
      });
    } finally {
      setClearingTest(false);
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
          <button onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Manajemen Akun 8 Penguji & Koordinator */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Manajemen Akun Koordinator & 8 Penguji
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pendaftaran publik dinonaktifkan. Hanya email Google yang didaftarkan di sini yang dapat login.
            </p>
          </div>
          <button
            onClick={handleOpenAddUser}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-800"
          >
            <UserPlus className="w-4 h-4" />
            <span>Daftarkan Penguji</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Kode</th>
                <th className="py-3 px-4">Nama Lengkap</th>
                <th className="py-3 px-4">Email Google</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {consolidatedUsers.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700">
                    {u.code}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900">{u.name}</td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">{u.email}</td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    {u.role === 'COORDINATOR' ? (
                      <span className="text-blue-900">COORDINATOR</span>
                    ) : (
                      <span className="text-slate-700">EXAMINER</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {!u.isActive ? (
                      <span className="text-red-700 font-semibold">Nonaktif</span>
                    ) : u.uid ? (
                      <span className="text-emerald-700 font-semibold">Aktif · Terverifikasi</span>
                    ) : (
                      <span className="text-amber-700 font-semibold">Menunggu Login Pertama</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    <button
                      onClick={() => handleOpenEditUser(u)}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    {u.uid !== userProfile.uid && (
                      <button
                        onClick={() => void handleDeleteUser(u)}
                        className="p-1.5 text-slate-400 hover:text-red-700"
                        title="Hapus akun"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Bobot 6 Komponen Penilaian */}
      <form
        onSubmit={(e) => void handleSaveWeights(e)}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Konfigurasi Komponen & Bobot Penilaian
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Total bobot keenam komponen wajib tepat 100%.
            </p>
          </div>
          <div
            className={`text-sm font-mono font-bold tabular-nums ${
              weightValidation.valid ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            Total Bobot: {weightValidation.total}%
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {weightDraft.map((comp, idx) => (
            <div key={comp.key} className="border border-slate-200 rounded-lg p-4 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                {comp.order}. {comp.name}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={comp.weight}
                  onChange={(e) => {
                    const next = [...weightDraft];
                    next[idx] = { ...comp, weight: Number(e.target.value) };
                    setWeightDraft(next);
                  }}
                  className="w-24 px-3 py-2 text-sm font-mono font-semibold border border-slate-300 rounded-lg tabular-nums"
                />
                <span className="text-sm text-slate-500">%</span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!weightValidation.valid || savingWeights}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{savingWeights ? 'Menyimpan...' : 'Simpan Bobot Komponen'}</span>
          </button>
        </div>
      </form>

      {/* 3. Isolasi Data Uji vs Produksi & Pengaturan Umum */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-900" />
            <h2 className="text-base font-semibold text-slate-900">
              Pemisahan Data Uji & Data Produksi
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Data uji disimpan dengan penanda terpisah sehingga tidak pernah tercampur dengan data
            produksi resmi siswa TKJ SMKN 1 Doko.
          </p>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
              <div className="text-slate-500">Data Produksi</div>
              <div className="text-lg font-bold font-mono text-slate-900 tabular-nums mt-0.5">
                {prodStudentsCount} siswa
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
              <div className="text-slate-500">Data Uji Simulasi</div>
              <div className="text-lg font-bold font-mono text-amber-700 tabular-nums mt-0.5">
                {testStudentsCount} siswa
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void handleSaveGlobalSettings('PRODUCTION')}
              disabled={savingSettings}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border ${
                globalSettings.activeDatasetMode === 'PRODUCTION'
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Aktifkan Mode Produksi
            </button>
            <button
              type="button"
              onClick={() => void handleSaveGlobalSettings('TEST')}
              disabled={savingSettings}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border ${
                globalSettings.activeDatasetMode === 'TEST'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Aktifkan Mode Data Uji
            </button>
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void handleSeed133Test()}
              disabled={seedingTest}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-slate-800 text-white rounded-lg hover:bg-slate-900 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{seedingTest ? 'Membuat 133 Data Uji...' : 'Buat 133 Siswa & 35 DUDI Uji'}</span>
            </button>
            {testStudentsCount > 0 && (
              <button
                type="button"
                onClick={() => void handleClearTest()}
                disabled={clearingTest}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{clearingTest ? 'Menghapus...' : 'Hapus Semua Data Uji'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Pengaturan Identitas & Sidang</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Sekolah
              </label>
              <input
                type="text"
                value={settingsForm.schoolName}
                onChange={(e) => setSettingsForm({ ...settingsForm, schoolName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tahun Pelajaran
              </label>
              <input
                type="text"
                value={settingsForm.academicYear}
                onChange={(e) => setSettingsForm({ ...settingsForm, academicYear: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Sidang Presentasi
              </label>
              <input
                type="date"
                value={settingsForm.presentationDate}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, presentationDate: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Kuota Siswa
              </label>
              <input
                type="number"
                value={settingsForm.targetStudentCount}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    targetStudentCount: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => void handleSaveGlobalSettings()}
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Pengaturan</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal Tambah / Edit Akun Penguji */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingUser ? 'Edit Akun Penguji' : 'Daftarkan Akun Penguji Baru'}
              </h3>
              <button onClick={() => setShowInviteModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveUser(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap Guru / Penguji *
                </label>
                <input
                  type="text"
                  required
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Google Terdaftar *
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingUser)}
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  placeholder="guru.tkj@gmail.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode Penguji *
                  </label>
                  <input
                    type="text"
                    required
                    value={userForm.code}
                    onChange={(e) => setUserForm({ ...userForm, code: e.target.value })}
                    placeholder="P-01"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Role *</label>
                  <select
                    value={userForm.role}
                    onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="EXAMINER">EXAMINER (Penguji)</option>
                    <option value="COORDINATOR">COORDINATOR</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={userForm.isActive}
                  onChange={(e) => setUserForm({ ...userForm, isActive: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>Akun Aktif</span>
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-5 py-2 text-sm font-semibold bg-blue-900 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingUser ? 'Menyimpan...' : 'Simpan Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
