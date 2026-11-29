import { AlertCircle, LogIn, ShieldCheck } from 'lucide-react';
import { usePkl } from '../context/PklContext';

export function LoginPage() {
  const { signInWithGoogle, authLoading, authError, unauthorizedEmail, firebaseUser, logout } =
    usePkl();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-900">
            <ShieldCheck className="w-4 h-4" />
            <span>TKJ SMK NEGERI 1 DOKO · TP 2026/2027</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            PKL Assessment & Verification System
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sistem penilaian kolaboratif real-time untuk verifikasi akhir PKL 133 siswa oleh tim 8
            penguji dan koordinator.
          </p>
        </div>

        {authError && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 flex items-start gap-3 text-sm text-red-800">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
            <div>{authError}</div>
          </div>
        )}

        {unauthorizedEmail && (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 space-y-3 text-sm text-amber-900">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <p className="font-semibold">Akses Belum Terdaftar</p>
                <p className="mt-1 text-amber-800">
                  Akun Google <span className="font-mono font-medium">{unauthorizedEmail}</span>{' '}
                  belum terdaftar dalam daftar penguji. Pendaftaran publik dinonaktifkan; hubungi
                  Koordinator PKL untuk mendaftarkan email Anda.
                </p>
              </div>
            </div>
            {firebaseUser && (
              <button
                onClick={() => void logout()}
                className="w-full py-2 px-3 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
              >
                Ganti Akun Google
              </button>
            )}
          </div>
        )}

        <div className="space-y-4">
          <button
            onClick={() => void signInWithGoogle()}
            disabled={authLoading}
            className="w-full flex items-center justify-center gap-3 py-3.5 px-5 bg-blue-900 text-white text-base font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <LogIn className="w-5 h-5" />
            <span>{authLoading ? 'Memverifikasi Akses...' : 'Masuk dengan Akun Google'}</span>
          </button>

          <div className="pt-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
            <p className="font-medium text-slate-700">Ketentuan Akses Sistem:</p>
            <p>· Hanya akun Koordinator dan 8 Penguji terdaftar yang dapat mengakses data.</p>
            <p>· Seluruh perubahan nilai tercatat otomatis beserta identitas dan waktu.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
