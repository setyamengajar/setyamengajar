export type UserRole = 'COORDINATOR' | 'EXAMINER';

export type ComponentKey =
  | 'dudi'
  | 'kedisiplinan'
  | 'laporan'
  | 'jurnal'
  | 'video'
  | 'presentasi';

export type AttendanceStatus =
  | 'HADIR'
  | 'TIDAK_HADIR'
  | 'IZIN'
  | 'BELUM_DIVERIFIKASI';

export type PresentationMode = 'OFFLINE' | 'ONLINE';

export type VerificationStatus =
  | 'BELUM_DIVERIFIKASI'
  | 'TERVERIFIKASI'
  | 'PERLU_REVISI';

export type AssessmentStatus = 'BELUM_LENGKAP' | 'SEMENTARA' | 'FINAL';

export type LocationRoom =
  | 'Aula Kampus 2'
  | 'Ruang 1 Kampus 1'
  | 'Ruang 2 Kampus 1'
  | 'Online'
  | 'Belum Ditentukan';

export type AuditActionType = 'CREATE' | 'UPDATE' | 'LOCK' | 'UNLOCK';

export type DatasetMode = 'PRODUCTION' | 'TEST';

export interface UserProfile {
  id: string;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  code: string;
  isActive: boolean;
  invitedByUid: string;
  sourceInviteId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RosterEntry {
  id: string;
  name: string;
  code: string;
  role: UserRole;
  isActive: boolean;
}

export interface Dudi {
  id: string;
  name: string;
  address: string;
  locationRoom: LocationRoom;
  sessionDate: string;
  sessionTime: string;
  notes: string;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  nis: string;
  fullName: string;
  className: string;
  dudiId: string;
  dudiName: string;
  dudiAddress: string;
  groupNumber: string;
  attendanceStatus: AttendanceStatus;
  presentationMode: PresentationMode;
  presentationLocation: string;
  presentationSchedule: string;
  verificationStatus: VerificationStatus;
  coordinatorNotes: string;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AssessmentComponentConfig {
  id: ComponentKey;
  key: ComponentKey;
  name: string;
  weight: number;
  order: number;
  description: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface ComponentScoreEntry {
  score: number | null;
  note: string;
  filled: boolean;
  updatedByUid: string | null;
  updatedByName: string | null;
  updatedAt: unknown | null;
  componentVersion: number;
}

export interface StudentAssessment {
  id: string;
  studentId: string;
  version: number;
  components: Record<ComponentKey, ComponentScoreEntry>;
  completedCount: number;
  isComplete: boolean;
  finalScore: number | null;
  status: AssessmentStatus;
  isLocked: boolean;
  lockedByUid: string | null;
  lockedByName: string | null;
  lockedAt: unknown | null;
  lastUnlockReason: string | null;
  lastUnlockedByName: string | null;
  lastUnlockedAt: unknown | null;
  isTestData: boolean;
  updatedAt?: unknown;
}

export interface AssessmentLog {
  id: string;
  studentId: string;
  studentNis: string;
  studentName: string;
  className: string;
  componentKey: ComponentKey | 'SYSTEM_LOCK';
  componentName: string;
  previousScore: number | null;
  newScore: number | null;
  note: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  actionType: AuditActionType;
  reason: string;
  isTestData: boolean;
  createdAt?: unknown;
}

export interface GlobalAppSettings {
  schoolName: string;
  programName: string;
  academicYear: string;
  presentationDate: string;
  targetStudentCount: number;
  targetExaminerCount: number;
  activeDatasetMode: DatasetMode;
  isAssessmentOpen: boolean;
  updatedByUid: string;
  updatedAt?: unknown;
}

export const BOOTSTRAPPED_COORDINATOR_EMAIL = 'setyamengajar@gmail.com';

export const COMPONENT_KEYS: ComponentKey[] = [
  'dudi',
  'kedisiplinan',
  'laporan',
  'jurnal',
  'video',
  'presentasi',
];

export const DEFAULT_COMPONENTS: Omit<AssessmentComponentConfig, 'updatedByUid' | 'updatedAt'>[] = [
  {
    id: 'dudi',
    key: 'dudi',
    name: 'Nilai DUDI',
    weight: 40,
    order: 1,
    description: 'Penilaian kompetensi dan sikap kerja langsung dari pembimbing industri/DUDI.',
  },
  {
    id: 'kedisiplinan',
    key: 'kedisiplinan',
    name: 'Kedisiplinan dan Kehadiran',
    weight: 10,
    order: 2,
    description: 'Kepatuhan tata tertib, kehadiran PKL, dan kehadiran pada verifikasi akhir.',
  },
  {
    id: 'laporan',
    key: 'laporan',
    name: 'Laporan PKL',
    weight: 20,
    order: 3,
    description: 'Kelengkapan struktur, sistematika penulisan, dan isi teknis laporan PKL.',
  },
  {
    id: 'jurnal',
    key: 'jurnal',
    name: 'Jurnal PKL',
    weight: 10,
    order: 4,
    description: 'Konsistensi catatan kegiatan harian dan pengesahan pembimbing.',
  },
  {
    id: 'video',
    key: 'video',
    name: 'Video Kegiatan PKL',
    weight: 5,
    order: 5,
    description: 'Dokumentasi visual kegiatan praktik kerja di lokasi DUDI.',
  },
  {
    id: 'presentasi',
    key: 'presentasi',
    name: 'Presentasi',
    weight: 15,
    order: 6,
    description: 'Penguasaan materi teknis, komunikasi, dan tanya jawab saat sidang verifikasi.',
  },
];

export const DEFAULT_GLOBAL_SETTINGS: Omit<GlobalAppSettings, 'updatedByUid' | 'updatedAt'> = {
  schoolName: 'SMK Negeri 1 Doko',
  programName: 'Teknik Komputer dan Jaringan (TKJ)',
  academicYear: '2026/2027',
  presentationDate: '2026-12-14',
  targetStudentCount: 133,
  targetExaminerCount: 8,
  activeDatasetMode: 'PRODUCTION',
  isAssessmentOpen: true,
};

export const ROOM_OPTIONS: LocationRoom[] = [
  'Aula Kampus 2',
  'Ruang 1 Kampus 1',
  'Ruang 2 Kampus 1',
  'Online',
  'Belum Ditentukan',
];

export const CLASS_OPTIONS = [
  'XII TKJ 1',
  'XII TKJ 2',
  'XII TKJ 3',
  'XII TKJ 4',
];
