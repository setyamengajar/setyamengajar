import {
  AssessmentComponentConfig,
  AssessmentStatus,
  COMPONENT_KEYS,
  ComponentKey,
  ComponentScoreEntry,
  DEFAULT_COMPONENTS,
  StudentAssessment,
} from '../types/pkl';

export function createEmptyComponentEntry(): ComponentScoreEntry {
  return {
    score: null,
    note: '',
    filled: false,
    updatedByUid: null,
    updatedByName: null,
    updatedAt: null,
    componentVersion: 0,
  };
}

export function createInitialAssessment(
  studentId: string,
  isTestData: boolean
): Omit<StudentAssessment, 'id' | 'updatedAt'> {
  return {
    studentId,
    version: 1,
    components: {
      dudi: createEmptyComponentEntry(),
      kedisiplinan: createEmptyComponentEntry(),
      laporan: createEmptyComponentEntry(),
      jurnal: createEmptyComponentEntry(),
      video: createEmptyComponentEntry(),
      presentasi: createEmptyComponentEntry(),
    },
    completedCount: 0,
    isComplete: false,
    finalScore: null,
    status: 'BELUM_LENGKAP',
    isLocked: false,
    lockedByUid: null,
    lockedByName: null,
    lockedAt: null,
    lastUnlockReason: null,
    lastUnlockedByName: null,
    lastUnlockedAt: null,
    isTestData,
  };
}

export function validateScoreInput(rawValue: string | number): {
  valid: boolean;
  value: number | null;
  error?: string;
} {
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim().replace(',', '.');
    if (trimmed === '') {
      return { valid: false, value: null, error: 'Nilai wajib diisi (angka 0 sampai 100).' };
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return { valid: false, value: null, error: 'Nilai harus berupa angka yang valid.' };
    }
    if (parsed < 0 || parsed > 100) {
      return { valid: false, value: null, error: 'Nilai harus berada pada rentang 0 sampai 100.' };
    }
    return { valid: true, value: Math.round(parsed * 100) / 100 };
  }

  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue) || rawValue < 0 || rawValue > 100) {
      return { valid: false, value: null, error: 'Nilai harus berada pada rentang 0 sampai 100.' };
    }
    return { valid: true, value: Math.round(rawValue * 100) / 100 };
  }

  return { valid: false, value: null, error: 'Format nilai tidak valid.' };
}

export function validateWeightsTotal(
  components: Pick<AssessmentComponentConfig, 'key' | 'weight'>[]
): { valid: boolean; total: number; error?: string } {
  const total = components.reduce((sum, item) => sum + Number(item.weight || 0), 0);
  const rounded = Math.round(total * 100) / 100;
  if (components.some((c) => !Number.isFinite(c.weight) || c.weight < 0 || c.weight > 100)) {
    return { valid: false, total: rounded, error: 'Bobot tiap komponen harus antara 0% dan 100%.' };
  }
  if (Math.abs(rounded - 100) > 0.001) {
    return {
      valid: false,
      total: rounded,
      error: `Total bobot saat ini ${rounded}%. Total bobot wajib tepat 100%.`,
    };
  }
  return { valid: true, total: 100 };
}

export function calculateAssessmentSummary(
  components: Record<ComponentKey, ComponentScoreEntry>,
  componentConfigs: Pick<AssessmentComponentConfig, 'key' | 'weight'>[] = DEFAULT_COMPONENTS,
  isLocked: boolean = false
): {
  completedCount: number;
  isComplete: boolean;
  finalScore: number | null;
  status: AssessmentStatus;
} {
  let completedCount = 0;
  let weightedSum = 0;

  const weightMap = new Map<ComponentKey, number>();
  for (const cfg of componentConfigs) {
    weightMap.set(cfg.key, cfg.weight);
  }

  for (const key of COMPONENT_KEYS) {
    const entry = components[key];
    // Never treat unfilled or null score as 0
    if (entry && entry.filled && typeof entry.score === 'number' && Number.isFinite(entry.score)) {
      completedCount += 1;
      const weight = weightMap.get(key) ?? 0;
      weightedSum += entry.score * (weight / 100);
    }
  }

  const isComplete = completedCount === 6;

  if (!isComplete) {
    return {
      completedCount,
      isComplete: false,
      finalScore: null,
      status: 'BELUM_LENGKAP',
    };
  }

  const roundedFinal = Math.round(weightedSum * 100) / 100;
  return {
    completedCount: 6,
    isComplete: true,
    finalScore: roundedFinal,
    status: isLocked ? 'FINAL' : 'SEMENTARA',
  };
}

export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return '—';
  }
  return score.toFixed(2).replace('.', ',');
}

export function formatComponentScore(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return 'Belum diisi';
  }
  return Number.isInteger(score) ? String(score) : score.toFixed(2).replace('.', ',');
}

export function nisToStudentId(nis: string): string {
  const cleaned = nis
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `s_${cleaned || 'unknown'}`;
}

export function dudiNameToId(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `d_${cleaned || 'dudi'}`;
}

export function emailToPreInviteId(email: string): string {
  const cleaned = email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
  return `pre_${cleaned}`;
}

export function checkComponentConcurrency(
  serverEntry: ComponentScoreEntry,
  expectedVersion: number
): { ok: true } | { ok: false; latestEntry: ComponentScoreEntry } {
  if (serverEntry.componentVersion !== expectedVersion) {
    return { ok: false, latestEntry: serverEntry };
  }
  return { ok: true };
}

export function getStatusLabel(status: AssessmentStatus): string {
  switch (status) {
    case 'FINAL':
      return 'NILAI AKHIR FINAL';
    case 'SEMENTARA':
      return 'NILAI AKHIR SEMENTARA';
    default:
      return 'BELUM LENGKAP';
  }
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    date = new Date((ts as { seconds: number }).seconds * 1000);
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) date = d;
  }
  if (!date) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
