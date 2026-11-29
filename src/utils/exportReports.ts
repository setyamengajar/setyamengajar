import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Student, StudentAssessment } from '../types/pkl';
import { formatComponentScore, formatScore, getStatusLabel } from './scoring';

export interface RecapRow {
  no: number;
  nis: string;
  fullName: string;
  className: string;
  dudiName: string;
  dudiScore: string;
  kedisiplinanScore: string;
  laporanScore: string;
  jurnalScore: string;
  videoScore: string;
  presentasiScore: string;
  finalScoreDisplay: string;
  statusLabel: string;
  rawStatus: StudentAssessment['status'];
  completedCount: number;
}

export function buildRecapRows(
  students: Student[],
  assessmentsMap: Map<string, StudentAssessment>
): RecapRow[] {
  return students.map((student, index) => {
    const assessment = assessmentsMap.get(student.id);
    const comps = assessment?.components;
    const isComplete = assessment?.isComplete ?? false;
    const isLocked = assessment?.isLocked ?? false;
    const status = assessment?.status ?? 'BELUM_LENGKAP';

    // Never show final score if incomplete; distinguish SEMENTARA vs FINAL clearly
    const finalScoreDisplay =
      isComplete && assessment?.finalScore !== null && assessment?.finalScore !== undefined
        ? formatScore(assessment.finalScore)
        : 'BELUM LENGKAP';

    const statusLabel = isLocked
      ? 'NILAI AKHIR FINAL'
      : isComplete
      ? 'NILAI AKHIR SEMENTARA'
      : 'BELUM LENGKAP';

    return {
      no: index + 1,
      nis: student.nis,
      fullName: student.fullName,
      className: student.className,
      dudiName: student.dudiName,
      dudiScore: formatComponentScore(comps?.dudi?.filled ? comps.dudi.score : null),
      kedisiplinanScore: formatComponentScore(
        comps?.kedisiplinan?.filled ? comps.kedisiplinan.score : null
      ),
      laporanScore: formatComponentScore(comps?.laporan?.filled ? comps.laporan.score : null),
      jurnalScore: formatComponentScore(comps?.jurnal?.filled ? comps.jurnal.score : null),
      videoScore: formatComponentScore(comps?.video?.filled ? comps.video.score : null),
      presentasiScore: formatComponentScore(
        comps?.presentasi?.filled ? comps.presentasi.score : null
      ),
      finalScoreDisplay,
      statusLabel: statusLabel || getStatusLabel(status),
      rawStatus: status,
      completedCount: assessment?.completedCount ?? 0,
    };
  });
}

export function exportRecapExcel(
  rows: RecapRow[],
  meta: { filterDescription: string; filenameSuffix: string }
): void {
  const sheetRows = rows.map((r) => ({
    Nomor: r.no,
    NIS: r.nis,
    Nama: r.fullName,
    Kelas: r.className,
    DUDI: r.dudiName,
    'Nilai DUDI': r.dudiScore,
    Kedisiplinan: r.kedisiplinanScore,
    'Laporan PKL': r.laporanScore,
    'Jurnal PKL': r.jurnalScore,
    'Video PKL': r.videoScore,
    Presentasi: r.presentasiScore,
    'Nilai Akhir': r.finalScoreDisplay,
    'Status Penilaian': r.statusLabel,
  }));

  const worksheet = XLSX.utils.json_to_sheet(sheetRows);
  worksheet['!cols'] = [
    { wch: 7 },
    { wch: 15 },
    { wch: 28 },
    { wch: 12 },
    { wch: 28 },
    { wch: 12 },
    { wch: 13 },
    { wch: 13 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Nilai PKL');

  const metaSheet = XLSX.utils.aoa_to_sheet([
    ['PKL ASSESSMENT & VERIFICATION SYSTEM'],
    ['TKJ SMK NEGERI 1 DOKO — Tahun Pelajaran 2026/2027'],
    ['Filter Laporan', meta.filterDescription],
    ['Tanggal Ekspor', new Date().toLocaleString('id-ID')],
    ['Jumlah Data', rows.length],
  ]);
  XLSX.utils.book_append_sheet(workbook, metaSheet, 'Informasi');

  const safeSuffix = meta.filenameSuffix.replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(workbook, `Rekap_PKL_TKJ_${safeSuffix}.xlsx`);
}

export function exportRecapPdf(
  rows: RecapRow[],
  meta: { filterDescription: string; filenameSuffix: string }
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('REKAPITULASI NILAI VERIFIKASI PKL — TKJ SMK NEGERI 1 DOKO', 14, 14);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Tahun Pelajaran 2026/2027  |  Filter: ${meta.filterDescription}  |  Dicetak: ${new Date().toLocaleString('id-ID')}`,
    14,
    20
  );

  autoTable(doc, {
    startY: 25,
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.1,
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    head: [
      [
        'No',
        'NIS',
        'Nama Siswa',
        'Kelas',
        'DUDI',
        'DUDI',
        'Disiplin',
        'Laporan',
        'Jurnal',
        'Video',
        'Presentasi',
        'Nilai Akhir',
        'Status Penilaian',
      ],
    ],
    body: rows.map((r) => [
      String(r.no),
      r.nis,
      r.fullName,
      r.className,
      r.dudiName,
      r.dudiScore,
      r.kedisiplinanScore,
      r.laporanScore,
      r.jurnalScore,
      r.videoScore,
      r.presentasiScore,
      r.finalScoreDisplay,
      r.statusLabel,
    ]),
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 22 },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right' },
      11: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const safeSuffix = meta.filenameSuffix.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Rekap_PKL_TKJ_${safeSuffix}.pdf`);
}

export function downloadStudentImportTemplate(): void {
  const sampleRows = [
    {
      NIS: '261001',
      'Nama Lengkap': 'Ahmad Fauzi Pratama',
      Kelas: 'XII TKJ 1',
      DUDI: 'PT Telkom Indonesia Witel Blitar',
      'Alamat DUDI': 'Jl. Panglima Sudirman No. 12, Blitar',
      'Nomor Kelompok': 'KLP-01',
      'Mode Presentasi': 'OFFLINE',
      'Lokasi Presentasi': 'Aula Kampus 2',
      'Jadwal Presentasi': '14 Des 2026 · 08:00 WIB',
    },
    {
      NIS: '261002',
      'Nama Lengkap': 'Siti Rahmawati',
      Kelas: 'XII TKJ 2',
      DUDI: 'CV Jaringan Nusantara',
      'Alamat DUDI': 'Jl. Ahmad Yani No. 45, Malang',
      'Nomor Kelompok': 'KLP-02',
      'Mode Presentasi': 'ONLINE',
      'Lokasi Presentasi': 'Online',
      'Jadwal Presentasi': '14 Des 2026 · 09:30 WIB',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 14 },
    { wch: 32 },
    { wch: 34 },
    { wch: 16 },
    { wch: 16 },
    { wch: 22 },
    { wch: 24 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Siswa_PKL');
  XLSX.writeFile(wb, 'Template_Impor_Siswa_PKL_TKJ_SMKN1_Doko.xlsx');
}

export interface ParsedStudentImportRow {
  nis: string;
  fullName: string;
  className: string;
  dudiName: string;
  dudiAddress: string;
  groupNumber: string;
  presentationMode: 'OFFLINE' | 'ONLINE';
  presentationLocation: string;
  presentationSchedule: string;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeCell(val: unknown, maxLen: number): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export async function parseStudentImportExcel(
  file: File
): Promise<ParsedStudentImportRow[]> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Ukuran file Excel maksimal 2 MB.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File Excel tidak memiliki sheet yang dapat dibaca.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });

  if (rawJson.length === 0) {
    throw new Error('Sheet Excel kosong. Gunakan template yang tersedia.');
  }
  if (rawJson.length > 500) {
    throw new Error('Maksimal 500 baris siswa per impor Excel.');
  }

  const parsed: ParsedStudentImportRow[] = [];
  for (let idx = 0; idx < rawJson.length; idx++) {
    const rawRow = rawJson[idx];
    const normalized = new Map<string, string>();

    for (const [k, v] of Object.entries(rawRow)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      normalized.set(k.trim().toLowerCase(), sanitizeCell(v, 250));
    }

    const nis = normalized.get('nis') || '';
    const fullName = normalized.get('nama lengkap') || normalized.get('nama') || '';
    const className = normalized.get('kelas') || '';
    const dudiName = normalized.get('dudi') || normalized.get('nama dudi') || '';
    const dudiAddress = normalized.get('alamat dudi') || '';
    const groupNumber = normalized.get('nomor kelompok') || normalized.get('kelompok') || '';
    const modeRaw = (normalized.get('mode presentasi') || 'OFFLINE').toUpperCase();
    const presentationMode: 'OFFLINE' | 'ONLINE' = modeRaw === 'ONLINE' ? 'ONLINE' : 'OFFLINE';
    const presentationLocation =
      normalized.get('lokasi presentasi') ||
      (presentationMode === 'ONLINE' ? 'Online' : 'Belum Ditentukan');
    const presentationSchedule =
      normalized.get('jadwal presentasi') || '14 Des 2026';

    if (!nis || !fullName || !className || !dudiName) {
      throw new Error(
        `Baris ${idx + 2} tidak lengkap: kolom NIS, Nama Lengkap, Kelas, dan DUDI wajib diisi.`
      );
    }

    parsed.push({
      nis: nis.slice(0, 30),
      fullName: fullName.slice(0, 120),
      className: className.slice(0, 30),
      dudiName: dudiName.slice(0, 150),
      dudiAddress: dudiAddress.slice(0, 250),
      groupNumber: groupNumber.slice(0, 30),
      presentationMode,
      presentationLocation: presentationLocation.slice(0, 120),
      presentationSchedule: presentationSchedule.slice(0, 80),
    });
  }

  return parsed;
}
