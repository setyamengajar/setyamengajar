import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { DEFAULT_COMPONENTS, Student, StudentAssessment } from '../types/pkl';
import {
  calculateAssessmentSummary,
  checkComponentConcurrency,
  createInitialAssessment,
  validateScoreInput,
  validateWeightsTotal,
} from './scoring';
import { buildRecapRows } from './exportReports';

describe('PKL Assessment Core Rules & Concurrency (Section P)', () => {
  it('1. Dua penguji mengisi komponen berbeda pada siswa yang sama tanpa konflik', () => {
    const base = createInitialAssessment('s_1001', true);
    // Examiner 1 fills Nilai DUDI (componentVersion 0 -> 1)
    const ex1Check = checkComponentConcurrency(base.components.dudi, 0);
    expect(ex1Check.ok).toBe(true);

    base.components.dudi = {
      score: 90,
      note: 'Nilai DUDI bagus',
      filled: true,
      updatedByUid: 'ex1',
      updatedByName: 'Penguji 1',
      updatedAt: new Date(),
      componentVersion: 1,
    };

    // Examiner 2 simultaneously fills Laporan PKL (componentVersion still 0)
    const ex2Check = checkComponentConcurrency(base.components.laporan, 0);
    expect(ex2Check.ok).toBe(true);
    base.components.laporan = {
      score: 88,
      note: 'Laporan rapi',
      filled: true,
      updatedByUid: 'ex2',
      updatedByName: 'Penguji 2',
      updatedAt: new Date(),
      componentVersion: 1,
    };

    const summary = calculateAssessmentSummary(base.components, DEFAULT_COMPONENTS, false);
    expect(summary.completedCount).toBe(2);
    expect(summary.isComplete).toBe(false);
    expect(summary.finalScore).toBeNull();
  });

  it('2. Dua penguji mengedit komponen yang sama -> konflik terdeteksi agar tidak menimpa diam-diam', () => {
    const base = createInitialAssessment('s_1001', true);
    // Penguji A & B membuka komponen DUDI pada componentVersion = 0
    // Penguji A menyimpan lebih dulu sehingga componentVersion naik menjadi 1
    base.components.dudi = {
      score: 92,
      note: 'Input Penguji A',
      filled: true,
      updatedByUid: 'exA',
      updatedByName: 'Penguji A',
      updatedAt: new Date(),
      componentVersion: 1,
    };

    // Penguji B mencoba menyimpan dengan expectedVersion = 0
    const concurrency = checkComponentConcurrency(base.components.dudi, 0);
    expect(concurrency.ok).toBe(false);
    if (!concurrency.ok) {
      expect(concurrency.latestEntry.score).toBe(92);
      expect(concurrency.latestEntry.updatedByName).toBe('Penguji A');
    }
  });

  it('3. Penguji mengedit nilai yang sebelumnya dimasukkan penguji lain', () => {
    const base = createInitialAssessment('s_1001', true);
    base.components.jurnal = {
      score: 80,
      note: 'Input awal P-01',
      filled: true,
      updatedByUid: 'ex1',
      updatedByName: 'Penguji 1',
      updatedAt: new Date(),
      componentVersion: 1,
    };

    // Penguji 2 membuka pada componentVersion 1 lalu mengedit menjadi 90
    const check = checkComponentConcurrency(base.components.jurnal, 1);
    expect(check.ok).toBe(true);
    base.components.jurnal = {
      score: 90,
      note: 'Diperbarui setelah cek fisik jurnal',
      filled: true,
      updatedByUid: 'ex2',
      updatedByName: 'Penguji 2',
      updatedAt: new Date(),
      componentVersion: 2,
    };
    expect(base.components.jurnal.score).toBe(90);
    expect(base.components.jurnal.updatedByName).toBe('Penguji 2');
  });

  it('4 & 6. Menghitung nilai akhir otomatis (89.40) dan berstatus SEMENTARA saat 6/6 lengkap', () => {
    const base = createInitialAssessment('s_1001', true);
    const sampleScores = {
      dudi: 90,
      kedisiplinan: 85,
      laporan: 88,
      jurnal: 90,
      video: 90,
      presentasi: 92,
    };
    (Object.keys(sampleScores) as Array<keyof typeof sampleScores>).forEach((k) => {
      base.components[k] = {
        score: sampleScores[k],
        note: '',
        filled: true,
        updatedByUid: 'ex1',
        updatedByName: 'Penguji 1',
        updatedAt: new Date(),
        componentVersion: 1,
      };
    });

    const summary = calculateAssessmentSummary(base.components, DEFAULT_COMPONENTS, false);
    expect(summary.completedCount).toBe(6);
    expect(summary.isComplete).toBe(true);
    expect(summary.finalScore).toBe(89.4);
    expect(summary.status).toBe('SEMENTARA');
  });

  it('5. Satu komponen kosong menyebabkan BELUM_LENGKAP dan nilai kosong tidak dianggap 0', () => {
    const base = createInitialAssessment('s_1001', true);
    const partial = {
      dudi: 90,
      kedisiplinan: 85,
      laporan: 88,
      jurnal: 90,
      video: 90,
    };
    (Object.keys(partial) as Array<keyof typeof partial>).forEach((k) => {
      base.components[k] = {
        score: partial[k],
        note: '',
        filled: true,
        updatedByUid: 'ex1',
        updatedByName: 'Penguji 1',
        updatedAt: new Date(),
        componentVersion: 1,
      };
    });

    const summary = calculateAssessmentSummary(base.components, DEFAULT_COMPONENTS, false);
    expect(summary.completedCount).toBe(5);
    expect(summary.isComplete).toBe(false);
    expect(summary.finalScore).toBeNull();
    expect(summary.status).toBe('BELUM_LENGKAP');
  });

  it('7. Koordinator mengunci penilaian lengkap -> status menjadi FINAL', () => {
    const base = createInitialAssessment('s_1001', true);
    (['dudi', 'kedisiplinan', 'laporan', 'jurnal', 'video', 'presentasi'] as const).forEach((k) => {
      base.components[k] = {
        score: 90,
        note: '',
        filled: true,
        updatedByUid: 'ex1',
        updatedByName: 'Penguji 1',
        updatedAt: new Date(),
        componentVersion: 1,
      };
    });
    const summary = calculateAssessmentSummary(base.components, DEFAULT_COMPONENTS, true);
    expect(summary.status).toBe('FINAL');
    expect(summary.finalScore).toBe(90);
  });

  it('8. Validasi skala nilai 0-100 dan total bobot wajib 100%', () => {
    expect(validateScoreInput('105').valid).toBe(false);
    expect(validateScoreInput('-1').valid).toBe(false);
    expect(validateScoreInput('').valid).toBe(false);
    expect(validateScoreInput('89.5').valid).toBe(true);
    expect(validateWeightsTotal(DEFAULT_COMPONENTS).valid).toBe(true);
    expect(
      validateWeightsTotal(
        DEFAULT_COMPONENTS.map((c) => (c.key === 'dudi' ? { ...c, weight: 50 } : c))
      ).valid
    ).toBe(false);
  });

  it('9. Rekapitulasi membedakan BELUM LENGKAP, SEMENTARA, dan FINAL dengan tegas', () => {
    const s1: Student = {
      id: 's_1',
      nis: '1001',
      fullName: 'Siswa Lengkap Final',
      className: 'XII TKJ 1',
      dudiId: 'd1',
      dudiName: 'PT Telkom',
      dudiAddress: '',
      groupNumber: '1',
      attendanceStatus: 'HADIR',
      presentationMode: 'OFFLINE',
      presentationLocation: 'Aula Kampus 2',
      presentationSchedule: '14 Des 2026',
      verificationStatus: 'TERVERIFIKASI',
      coordinatorNotes: '',
      isTestData: true,
    };
    const s2: Student = { ...s1, id: 's_2', nis: '1002', fullName: 'Siswa Belum Lengkap' };

    const a1: StudentAssessment = {
      id: 's_1',
      ...createInitialAssessment('s_1', true),
      completedCount: 6,
      isComplete: true,
      finalScore: 89.4,
      status: 'FINAL',
      isLocked: true,
    };
    const a2: StudentAssessment = {
      id: 's_2',
      ...createInitialAssessment('s_2', true),
      completedCount: 4,
      isComplete: false,
      finalScore: null,
      status: 'BELUM_LENGKAP',
      isLocked: false,
    };

    const map = new Map<string, StudentAssessment>([
      ['s_1', a1],
      ['s_2', a2],
    ]);
    const rows = buildRecapRows([s1, s2], map);
    expect(rows[0].finalScoreDisplay).toBe('89,40');
    expect(rows[0].statusLabel).toBe('NILAI AKHIR FINAL');
    expect(rows[1].finalScoreDisplay).toBe('BELUM LENGKAP');
    expect(rows[1].statusLabel).toBe('BELUM LENGKAP');
  });
});

describe('Firestore Security Rules Invariant Audit', () => {
  it('Menegakkan default-deny, locking terminal, email_verified, dan log immutable di firestore.rules', () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain('allow read, write: if false;');
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain('existing().isLocked == false');
    expect(rules).toContain('incoming().version == existing().version + 1');
    expect(rules).toContain('allow update, delete: if false;');
    expect(rules).toContain('existsAfter(/databases/$(database)/documents/assessment_logs/');
  });
});
