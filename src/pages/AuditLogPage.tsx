import { useMemo, useState } from 'react';
import { History, Lock, Search, Unlock } from 'lucide-react';
import { usePkl } from '../context/PklContext';
import { AuditActionType } from '../types/pkl';
import { formatTimestamp } from '../utils/scoring';

export function AuditLogPage() {
  const { logs, components } = usePkl();

  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'ALL' | AuditActionType>('ALL');
  const [componentFilter, setComponentFilter] = useState('ALL');

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'ALL' && log.actionType !== actionFilter) return false;
      if (componentFilter !== 'ALL' && log.componentKey !== componentFilter) return false;
      if (
        q &&
        !log.studentName.toLowerCase().includes(q) &&
        !log.studentNis.toLowerCase().includes(q) &&
        !log.actorName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, searchQuery, actionFilter, componentFilter]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Audit Log Perubahan Nilai & Penguncian ({filteredLogs.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seluruh riwayat bersifat permanen dan tidak dapat diubah atau dihapus oleh penguji.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari siswa, NIS, atau nama penguji..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as 'ALL' | AuditActionType)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Tindakan</option>
            <option value="CREATE">CREATE (Input Baru)</option>
            <option value="UPDATE">UPDATE (Perubahan Nilai)</option>
            <option value="LOCK">LOCK (Penguncian Final)</option>
            <option value="UNLOCK">UNLOCK (Pembukaan Kunci)</option>
          </select>

          <select
            value={componentFilter}
            onChange={(e) => setComponentFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Komponen</option>
            {components.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
            <option value="SYSTEM_LOCK">Penguncian / Pembukaan Kunci</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700">Belum ada catatan audit log</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Pengubah</th>
                  <th className="py-3 px-4">Siswa</th>
                  <th className="py-3 px-4">Komponen</th>
                  <th className="py-3 px-4">Tindakan</th>
                  <th className="py-3 px-4 text-right">Nilai Lama</th>
                  <th className="py-3 px-4 text-right">Nilai Baru</th>
                  <th className="py-3 px-4">Catatan / Alasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{log.actorName}</div>
                      <div className="text-[11px] text-slate-500">
                        {log.actorRole === 'COORDINATOR' ? 'Koordinator' : 'Penguji'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{log.studentName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {log.studentNis} · {log.className}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {log.componentName}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {log.actionType === 'LOCK' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <Lock className="w-3.5 h-3.5" />
                          LOCK
                        </span>
                      ) : log.actionType === 'UNLOCK' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Unlock className="w-3.5 h-3.5" />
                          UNLOCK
                        </span>
                      ) : (
                        <span
                          className={`font-semibold ${
                            log.actionType === 'CREATE' ? 'text-blue-900' : 'text-slate-700'
                          }`}
                        >
                          {log.actionType}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                      {log.previousScore !== null ? log.previousScore : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                      {log.newScore !== null ? log.newScore : '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs">
                      {log.reason || log.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
