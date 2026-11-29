import { useMemo } from 'react';
import { usePkl } from '../context/PklContext';
import { ComponentKey } from '../types/pkl';

interface MonitoringPageProps {
  onSelectStudentForAssessment: (studentId: string) => void;
}

export function MonitoringPage({ onSelectStudentForAssessment }: MonitoringPageProps) {
  const { students, dudis, assessmentsMap, components, roster, logs } = usePkl();

  const componentStats = useMemo(() => {
    return components.map((comp) => {
      let filledCount = 0;
      for (const s of students) {
        const a = assessmentsMap.get(s.id);
        if (a?.components[comp.key as ComponentKey]?.filled) {
          filledCount += 1;
        }
      }
      const pct = students.length > 0 ? Math.round((filledCount / students.length) * 100) : 0;
      return { comp, filledCount, missingCount: students.length - filledCount, pct };
    });
  }, [components, students, assessmentsMap]);

  const roomDistribution = useMemo(() => {
    const rooms = ['Aula Kampus 2', 'Ruang 1 Kampus 1', 'Ruang 2 Kampus 1', 'Online', 'Belum Ditentukan'];
    return rooms.map((room) => {
      const roomDudis = dudis.filter((d) => d.locationRoom === room);
      const roomStudents = students.filter(
        (s) =>
          s.presentationLocation === room ||
          (room === 'Online' && s.presentationMode === 'ONLINE')
      );
      const completeStudents = roomStudents.filter((s) => assessmentsMap.get(s.id)?.isComplete).length;
      return {
        room,
        dudiCount: roomDudis.length,
        studentCount: roomStudents.length,
        completeStudents,
      };
    });
  }, [dudis, students, assessmentsMap]);

  const examinerContribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of logs) {
      if (log.actionType === 'CREATE' || log.actionType === 'UPDATE') {
        counts.set(log.actorName, (counts.get(log.actorName) || 0) + 1);
      }
    }
    return roster.map((r) => ({
      ...r,
      actions: counts.get(r.name) || 0,
    }));
  }, [logs, roster]);

  return (
    <div className="space-y-6">
      {/* Component Fill Rates */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Kelengkapan per Komponen Penilaian (Total {students.length} Siswa)
        </h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-5">
          Memantau komponen mana yang sudah terisi dan mana yang masih memerlukan input penguji.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {componentStats.map(({ comp, filledCount, missingCount, pct }) => (
            <div key={comp.key} className="border border-slate-200 rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">{comp.name}</span>
                <span className="text-xs font-mono text-slate-500">{comp.weight}%</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    pct === 100 ? 'bg-emerald-600' : 'bg-blue-900'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>
                  Terisi: <strong className="text-slate-900">{filledCount}</strong> · Kosong:{' '}
                  <strong className="text-red-700">{missingCount}</strong>
                </span>
                <span className="font-mono font-semibold">{pct}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Room & Examiner Monitoring Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Monitoring Lokasi Presentasi (14 Desember 2026)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Distribusi DUDI dan progres verifikasi tiap ruangan
            </p>
          </div>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Lokasi / Ruang</th>
                <th className="py-2.5 px-4 text-right">Jumlah DUDI</th>
                <th className="py-2.5 px-4 text-right">Siswa</th>
                <th className="py-2.5 px-4 text-right">Lengkap 6/6</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roomDistribution.map((row) => (
                <tr key={row.room}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{row.room}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{row.dudiCount}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {row.studentCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                    {row.completeStudents}/{row.studentCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Aktivitas Tim Penguji Kolaboratif
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seluruh penguji dapat mengisi komponen mana pun secara bersama
            </p>
          </div>
          {examinerContribution.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Belum ada penguji terdaftar di pengaturan.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Kode</th>
                  <th className="py-2.5 px-4">Nama Penguji</th>
                  <th className="py-2.5 px-4">Peran</th>
                  <th className="py-2.5 px-4 text-right">Total Input/Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {examinerContribution.map((person) => (
                  <tr key={person.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{person.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{person.name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {person.role === 'COORDINATOR' ? 'Koordinator' : 'Penguji'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {person.actions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Full Student Progress Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Matriks Kelengkapan Seluruh Siswa ({students.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-2.5 px-4">NIS</th>
                <th className="py-2.5 px-4">Nama Siswa</th>
                <th className="py-2.5 px-4">Kelas</th>
                {components.map((c) => (
                  <th key={c.key} className="py-2.5 px-3 text-center">
                    {c.name.split(' ')[0]}
                  </th>
                ))}
                <th className="py-2.5 px-4 text-right">Progres</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((s) => {
                const a = assessmentsMap.get(s.id);
                const count = a?.completedCount ?? 0;
                return (
                  <tr
                    key={s.id}
                    onClick={() => onSelectStudentForAssessment(s.id)}
                    className="hover:bg-blue-50/40 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono text-slate-600 tabular-nums">{s.nis}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{s.fullName}</td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{s.className}</td>
                    {components.map((c) => {
                      const entry = a?.components[c.key];
                      const filled = entry?.filled ?? false;
                      return (
                        <td
                          key={c.key}
                          className={`py-2.5 px-3 text-center font-mono tabular-nums ${
                            filled ? 'text-emerald-700 font-semibold' : 'text-red-500'
                          }`}
                        >
                          {filled ? entry?.score : '—'}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {count}/6 {a?.isLocked ? '· FINAL' : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
