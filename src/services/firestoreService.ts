import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AssessmentComponentConfig,
  BOOTSTRAPPED_COORDINATOR_EMAIL,
  ComponentKey,
  ComponentScoreEntry,
  DEFAULT_COMPONENTS,
  DEFAULT_GLOBAL_SETTINGS,
  Dudi,
  GlobalAppSettings,
  LocationRoom,
  RosterEntry,
  Student,
  StudentAssessment,
  UserProfile,
  UserRole,
} from '../types/pkl';
import {
  calculateAssessmentSummary,
  createInitialAssessment,
  dudiNameToId,
  emailToPreInviteId,
  nisToStudentId,
  validateScoreInput,
  validateWeightsTotal,
} from '../utils/scoring';

export class ConcurrencyConflictError extends Error {
  public latestEntry: ComponentScoreEntry;
  public latestVersion: number;
  constructor(message: string, latestEntry: ComponentScoreEntry, latestVersion: number) {
    super(message);
    this.name = 'ConcurrencyConflictError';
    this.latestEntry = latestEntry;
    this.latestVersion = latestVersion;
  }
}

export class BusinessRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BusinessRuleError';
  }
}

export async function resolveOrClaimUserProfile(firebaseUser: User): Promise<UserProfile | null> {
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const uid = firebaseUser.uid;
  const userDocRef = doc(db, 'users', uid);

  try {
    const existingSnap = await getDoc(userDocRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data() as Omit<UserProfile, 'id'>;
      return { id: existingSnap.id, ...data };
    }

    // Check pre-invited record by deterministic pre_ ID
    const preId = emailToPreInviteId(email);
    const preDocRef = doc(db, 'users', preId);
    let preSnap = null;
    try {
      preSnap = await getDoc(preDocRef);
    } catch {
      preSnap = null;
    }

    if (preSnap && preSnap.exists()) {
      const preData = preSnap.data() as Omit<UserProfile, 'id'>;
      if (!preData.isActive) {
        return { id: preId, ...preData };
      }
      const claimedData: Omit<UserProfile, 'id'> = {
        uid,
        name: preData.name || firebaseUser.displayName || email.split('@')[0],
        email,
        role: preData.role,
        code: preData.code,
        isActive: true,
        invitedByUid: preData.invitedByUid,
        sourceInviteId: preId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDocRef, claimedData);
      return { id: uid, ...claimedData };
    }

    // Bootstrapped Coordinator auto-claim
    if (email === BOOTSTRAPPED_COORDINATOR_EMAIL && firebaseUser.emailVerified) {
      const coordData: Omit<UserProfile, 'id'> = {
        uid,
        name: firebaseUser.displayName || 'Koordinator PKL TKJ',
        email,
        role: 'COORDINATOR',
        code: 'KOOR',
        isActive: true,
        invitedByUid: uid,
        sourceInviteId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDocRef, coordData);
      return { id: uid, ...coordData };
    }

    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function ensureInitialCoordinatorSetup(
  coordinatorUid: string,
  coordinatorProfile: UserProfile
): Promise<void> {
  try {
    const compSnap = await getDocs(collection(db, 'assessment_components'));
    if (compSnap.empty) {
      const batch = writeBatch(db);
      for (const comp of DEFAULT_COMPONENTS) {
        batch.set(doc(db, 'assessment_components', comp.id), {
          ...comp,
          updatedByUid: coordinatorUid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    const settingsRef = doc(db, 'app_settings', 'global');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        ...DEFAULT_GLOBAL_SETTINGS,
        updatedByUid: coordinatorUid,
        updatedAt: serverTimestamp(),
      });
    }

    const rosterRef = doc(db, 'app_settings', 'roster');
    const rosterSnap = await getDoc(rosterRef);
    if (!rosterSnap.exists()) {
      const initialRoster: RosterEntry[] = [
        {
          id: coordinatorProfile.id,
          name: coordinatorProfile.name,
          code: coordinatorProfile.code,
          role: coordinatorProfile.role,
          isActive: coordinatorProfile.isActive,
        },
      ];
      await setDoc(rosterRef, {
        examiners: initialRoster,
        updatedByUid: coordinatorUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_settings/global');
  }
}

export async function syncExaminerRoster(coordinatorUid: string): Promise<void> {
  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    const byEmail = new Map<string, UserProfile>();
    usersSnap.forEach((docSnap) => {
      const data = docSnap.data() as Omit<UserProfile, 'id'>;
      const email = (data.email || '').toLowerCase();
      const existing = byEmail.get(email);
      // Prefer claimed UID doc over pre_ doc
      if (!existing || (!docSnap.id.startsWith('pre_') && existing.id.startsWith('pre_'))) {
        byEmail.set(email, { id: docSnap.id, ...data });
      }
    });

    const roster: RosterEntry[] = Array.from(byEmail.values())
      .slice(0, 30)
      .map((u) => ({
        id: u.id,
        name: u.name,
        code: u.code,
        role: u.role,
        isActive: u.isActive,
      }));

    await setDoc(doc(db, 'app_settings', 'roster'), {
      examiners: roster,
      updatedByUid: coordinatorUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_settings/roster');
  }
}

export async function inviteOrCreateUser(
  coordinatorUid: string,
  payload: {
    name: string;
    email: string;
    role: UserRole;
    code: string;
    isActive: boolean;
  }
): Promise<void> {
  const normalizedEmail = payload.email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new BusinessRuleError('Alamat email Google tidak valid.');
  }
  const preId = emailToPreInviteId(normalizedEmail);
  try {
    await setDoc(doc(db, 'users', preId), {
      uid: '',
      name: payload.name.trim(),
      email: normalizedEmail,
      role: payload.role,
      code: payload.code.trim().toUpperCase(),
      isActive: payload.isActive,
      invitedByUid: coordinatorUid,
      sourceInviteId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Also update claimed UID doc if user already signed in
    const claimedSnap = await getDocs(
      query(collection(db, 'users'), where('email', '==', normalizedEmail))
    );
    const batch = writeBatch(db);
    let hasClaimedUpdates = false;
    claimedSnap.forEach((d) => {
      if (!d.id.startsWith('pre_')) {
        hasClaimedUpdates = true;
        batch.update(d.ref, {
          name: payload.name.trim(),
          role: payload.role,
          code: payload.code.trim().toUpperCase(),
          isActive: payload.isActive,
          updatedAt: serverTimestamp(),
        });
      }
    });
    if (hasClaimedUpdates) {
      await batch.commit();
    }

    await syncExaminerRoster(coordinatorUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${preId}`);
  }
}

export async function updateUserAccess(
  coordinatorUid: string,
  userDocId: string,
  updates: { name: string; role: UserRole; code: string; isActive: boolean }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userDocId), {
      name: updates.name.trim(),
      role: updates.role,
      code: updates.code.trim().toUpperCase(),
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
    await syncExaminerRoster(coordinatorUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userDocId}`);
  }
}

export async function deleteUserRecord(
  coordinatorUid: string,
  userDocId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', userDocId));
    await syncExaminerRoster(coordinatorUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userDocId}`);
  }
}

export async function saveComponentScore(params: {
  student: Student;
  componentKey: ComponentKey;
  componentConfig: AssessmentComponentConfig;
  allComponents: AssessmentComponentConfig[];
  rawScore: string | number;
  note: string;
  expectedComponentVersion: number;
  actor: UserProfile;
}): Promise<{ newVersion: number; finalScore: number | null }> {
  const validation = validateScoreInput(params.rawScore);
  if (!validation.valid || validation.value === null) {
    throw new BusinessRuleError(validation.error || 'Nilai tidak valid.');
  }

  const trimmedNote = params.note.trim().slice(0, 500);
  const assessmentRef = doc(db, 'assessments', params.student.id);

  try {
    const result = await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(assessmentRef);
      if (!snap.exists()) {
        throw new BusinessRuleError('Dokumen penilaian siswa tidak ditemukan.');
      }

      const current = snap.data() as Omit<StudentAssessment, 'id'>;
      if (current.isLocked) {
        throw new BusinessRuleError(
          'Penilaian siswa ini sudah DIKUNCI oleh Koordinator dan tidak dapat diubah.'
        );
      }

      const currentEntry = current.components[params.componentKey];
      if (currentEntry.componentVersion !== params.expectedComponentVersion) {
        throw new ConcurrencyConflictError(
          `Nilai komponen ${params.componentConfig.name} baru saja diperbarui oleh ${currentEntry.updatedByName || 'penguji lain'} menjadi ${currentEntry.score ?? 'kosong'}. Muat nilai terbaru sebelum menyimpan ulang.`,
          currentEntry,
          current.version
        );
      }

      const previousScore = currentEntry.filled ? currentEntry.score : null;
      const actionType = currentEntry.filled ? 'UPDATE' : 'CREATE';
      const newVersion = current.version + 1;

      const updatedComponents = {
        ...current.components,
        [params.componentKey]: {
          score: validation.value,
          note: trimmedNote,
          filled: true,
          updatedByUid: params.actor.uid,
          updatedByName: params.actor.name,
          updatedAt: serverTimestamp(),
          componentVersion: currentEntry.componentVersion + 1,
        },
      };

      const summary = calculateAssessmentSummary(
        updatedComponents,
        params.allComponents,
        false
      );

      transaction.update(assessmentRef, {
        components: updatedComponents,
        completedCount: summary.completedCount,
        isComplete: summary.isComplete,
        finalScore: summary.finalScore,
        status: summary.status,
        version: newVersion,
        updatedAt: serverTimestamp(),
      });

      const logId = `${params.student.id}_v${newVersion}`;
      const logRef = doc(db, 'assessment_logs', logId);
      transaction.set(logRef, {
        studentId: params.student.id,
        studentNis: params.student.nis,
        studentName: params.student.fullName,
        className: params.student.className,
        componentKey: params.componentKey,
        componentName: params.componentConfig.name,
        previousScore,
        newScore: validation.value,
        note: trimmedNote,
        actorUid: params.actor.uid,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        actionType,
        reason: '',
        isTestData: params.student.isTestData,
        createdAt: serverTimestamp(),
      });

      return { newVersion, finalScore: summary.finalScore };
    });

    return result;
  } catch (error) {
    if (error instanceof BusinessRuleError || error instanceof ConcurrencyConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `assessments/${params.student.id}`);
  }
}

export async function lockStudentAssessment(params: {
  student: Student;
  actor: UserProfile;
}): Promise<void> {
  if (params.actor.role !== 'COORDINATOR') {
    throw new BusinessRuleError('Hanya Koordinator yang dapat mengunci penilaian final.');
  }

  const assessmentRef = doc(db, 'assessments', params.student.id);
  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(assessmentRef);
      if (!snap.exists()) {
        throw new BusinessRuleError('Dokumen penilaian siswa tidak ditemukan.');
      }
      const current = snap.data() as Omit<StudentAssessment, 'id'>;
      if (!current.isComplete || current.completedCount !== 6) {
        throw new BusinessRuleError(
          'Penilaian hanya dapat dikunci setelah keenam komponen terisi lengkap (6/6).'
        );
      }
      if (current.isLocked) {
        throw new BusinessRuleError('Penilaian siswa ini sudah terkunci.');
      }

      const newVersion = current.version + 1;
      transaction.update(assessmentRef, {
        isLocked: true,
        status: 'FINAL',
        lockedByUid: params.actor.uid,
        lockedByName: params.actor.name,
        lockedAt: serverTimestamp(),
        version: newVersion,
        updatedAt: serverTimestamp(),
      });

      const logRef = doc(db, 'assessment_logs', `${params.student.id}_v${newVersion}`);
      transaction.set(logRef, {
        studentId: params.student.id,
        studentNis: params.student.nis,
        studentName: params.student.fullName,
        className: params.student.className,
        componentKey: 'SYSTEM_LOCK',
        componentName: 'Penguncian Nilai Akhir',
        previousScore: current.finalScore,
        newScore: current.finalScore,
        note: 'Nilai akhir dikunci sebagai nilai final oleh Koordinator.',
        actorUid: params.actor.uid,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        actionType: 'LOCK',
        reason: 'Validasi lengkap 6/6 oleh Koordinator',
        isTestData: params.student.isTestData,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `assessments/${params.student.id}`);
  }
}

export async function unlockStudentAssessment(params: {
  student: Student;
  reason: string;
  actor: UserProfile;
}): Promise<void> {
  if (params.actor.role !== 'COORDINATOR') {
    throw new BusinessRuleError('Hanya Koordinator yang dapat membuka kembali penilaian terkunci.');
  }
  const cleanReason = params.reason.trim().slice(0, 500);
  if (cleanReason.length < 5) {
    throw new BusinessRuleError('Alasan pembukaan kunci wajib diisi minimal 5 karakter.');
  }

  const assessmentRef = doc(db, 'assessments', params.student.id);
  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(assessmentRef);
      if (!snap.exists()) {
        throw new BusinessRuleError('Dokumen penilaian siswa tidak ditemukan.');
      }
      const current = snap.data() as Omit<StudentAssessment, 'id'>;
      if (!current.isLocked) {
        throw new BusinessRuleError('Penilaian siswa ini belum terkunci.');
      }

      const newVersion = current.version + 1;
      transaction.update(assessmentRef, {
        isLocked: false,
        status: 'SEMENTARA',
        lockedByUid: null,
        lockedByName: null,
        lockedAt: null,
        lastUnlockReason: cleanReason,
        lastUnlockedByName: params.actor.name,
        lastUnlockedAt: serverTimestamp(),
        version: newVersion,
        updatedAt: serverTimestamp(),
      });

      const logRef = doc(db, 'assessment_logs', `${params.student.id}_v${newVersion}`);
      transaction.set(logRef, {
        studentId: params.student.id,
        studentNis: params.student.nis,
        studentName: params.student.fullName,
        className: params.student.className,
        componentKey: 'SYSTEM_LOCK',
        componentName: 'Pembukaan Kunci Penilaian',
        previousScore: current.finalScore,
        newScore: current.finalScore,
        note: cleanReason,
        actorUid: params.actor.uid,
        actorName: params.actor.name,
        actorRole: params.actor.role,
        actionType: 'UNLOCK',
        reason: cleanReason,
        isTestData: params.student.isTestData,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `assessments/${params.student.id}`);
  }
}

export async function createOrUpdateDudi(
  dudiData: Omit<Dudi, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || dudiNameToId(dudiData.name);
  try {
    if (existingId) {
      await updateDoc(doc(db, 'dudi', id), {
        ...dudiData,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'dudi', id), {
        ...dudiData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `dudi/${id}`);
  }
}

export async function deleteDudiRecord(dudiId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'dudi', dudiId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `dudi/${dudiId}`);
  }
}

export async function createStudentWithAssessment(
  studentInput: Omit<Student, 'id' | 'createdAt' | 'updatedAt'>,
  existingStudents: Student[]
): Promise<string> {
  const nisClean = studentInput.nis.trim();
  const duplicate = existingStudents.find(
    (s) => s.nis.trim().toLowerCase() === nisClean.toLowerCase()
  );
  if (duplicate) {
    throw new BusinessRuleError(`NIS "${nisClean}" sudah terdaftar untuk siswa ${duplicate.fullName}.`);
  }

  const studentId = nisToStudentId(nisClean);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'students', studentId), {
      ...studentInput,
      nis: nisClean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'assessments', studentId),
      {
        ...createInitialAssessment(studentId, studentInput.isTestData),
        updatedAt: serverTimestamp(),
      }
    );
    await batch.commit();
    return studentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `students/${studentId}`);
  }
}

export async function updateStudentRecord(
  studentId: string,
  studentInput: Partial<Omit<Student, 'id' | 'createdAt' | 'updatedAt'>>,
  existingStudents: Student[]
): Promise<void> {
  if (studentInput.nis) {
    const nisClean = studentInput.nis.trim();
    const duplicate = existingStudents.find(
      (s) => s.id !== studentId && s.nis.trim().toLowerCase() === nisClean.toLowerCase()
    );
    if (duplicate) {
      throw new BusinessRuleError(`NIS "${nisClean}" sudah digunakan oleh ${duplicate.fullName}.`);
    }
  }
  try {
    await updateDoc(doc(db, 'students', studentId), {
      ...studentInput,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function updateStudentAttendance(
  studentId: string,
  attendanceStatus: Student['attendanceStatus']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'students', studentId), {
      attendanceStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function deleteStudentAndAssessment(studentId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'students', studentId));
    batch.delete(doc(db, 'assessments', studentId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `students/${studentId}`);
  }
}

export async function bulkImportStudentsWithDudi(params: {
  rows: Array<{
    nis: string;
    fullName: string;
    className: string;
    dudiName: string;
    dudiAddress: string;
    groupNumber: string;
    presentationMode: 'OFFLINE' | 'ONLINE';
    presentationLocation: string;
    presentationSchedule: string;
  }>;
  existingStudents: Student[];
  existingDudis: Dudi[];
  isTestData: boolean;
}): Promise<{ importedCount: number; createdDudiCount: number }> {
  const existingNisSet = new Set(
    params.existingStudents.map((s) => s.nis.trim().toLowerCase())
  );
  const existingDudiByName = new Map(
    params.existingDudis.map((d) => [d.name.trim().toLowerCase(), d])
  );

  // Deduplicate and validate
  const seenNis = new Set<string>();
  for (const row of params.rows) {
    const key = row.nis.trim().toLowerCase();
    if (!key) throw new BusinessRuleError('Terdapat baris tanpa NIS.');
    if (seenNis.has(key)) {
      throw new BusinessRuleError(`NIS ganda ditemukan dalam file Excel: "${row.nis}".`);
    }
    if (existingNisSet.has(key)) {
      throw new BusinessRuleError(`NIS "${row.nis}" sudah ada di database.`);
    }
    seenNis.add(key);
  }

  let createdDudiCount = 0;
  const newDudisToWrite: Array<{ id: string; data: Record<string, unknown> }> = [];
  const studentOps: Array<{
    id: string;
    studentData: Record<string, unknown>;
    assessmentData: Record<string, unknown>;
  }> = [];

  for (const row of params.rows) {
    const dudiKey = row.dudiName.trim().toLowerCase();
    let dudi = existingDudiByName.get(dudiKey);
    if (!dudi) {
      const newDudiId = dudiNameToId(row.dudiName);
      const room: LocationRoom =
        row.presentationLocation === 'Aula Kampus 2' ||
        row.presentationLocation === 'Ruang 1 Kampus 1' ||
        row.presentationLocation === 'Ruang 2 Kampus 1' ||
        row.presentationLocation === 'Online'
          ? row.presentationLocation
          : row.presentationMode === 'ONLINE'
          ? 'Online'
          : 'Belum Ditentukan';

      const newDudi: Dudi = {
        id: newDudiId,
        name: row.dudiName.trim(),
        address: row.dudiAddress.trim(),
        locationRoom: room,
        sessionDate: '2026-12-14',
        sessionTime: row.presentationSchedule.trim() || '08:00 - 15:00 WIB',
        notes: '',
        isTestData: params.isTestData,
      };
      existingDudiByName.set(dudiKey, newDudi);
      createdDudiCount += 1;
      newDudisToWrite.push({
        id: newDudiId,
        data: {
          name: newDudi.name,
          address: newDudi.address,
          locationRoom: newDudi.locationRoom,
          sessionDate: newDudi.sessionDate,
          sessionTime: newDudi.sessionTime,
          notes: '',
          isTestData: params.isTestData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      dudi = newDudi;
    }

    const studentId = nisToStudentId(row.nis);
    studentOps.push({
      id: studentId,
      studentData: {
        nis: row.nis.trim(),
        fullName: row.fullName.trim(),
        className: row.className.trim(),
        dudiId: dudi.id,
        dudiName: dudi.name,
        dudiAddress: row.dudiAddress.trim() || dudi.address,
        groupNumber: row.groupNumber.trim(),
        attendanceStatus: 'BELUM_DIVERIFIKASI',
        presentationMode: row.presentationMode,
        presentationLocation: row.presentationLocation.trim() || dudi.locationRoom,
        presentationSchedule: row.presentationSchedule.trim() || '14 Des 2026',
        verificationStatus: 'BELUM_DIVERIFIKASI',
        coordinatorNotes: '',
        isTestData: params.isTestData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      assessmentData: {
        ...createInitialAssessment(studentId, params.isTestData),
        updatedAt: serverTimestamp(),
      },
    });
  }

  try {
    // Commit new DUDIs first in chunks <= 400
    for (let i = 0; i < newDudisToWrite.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of newDudisToWrite.slice(i, i + 400)) {
        batch.set(doc(db, 'dudi', item.id), item.data);
      }
      await batch.commit();
    }

    // Commit students + initial assessments in chunks of 180 (360 ops <= 500)
    for (let i = 0; i < studentOps.length; i += 180) {
      const batch = writeBatch(db);
      for (const op of studentOps.slice(i, i + 180)) {
        batch.set(doc(db, 'students', op.id), op.studentData);
        batch.set(doc(db, 'assessments', op.id), op.assessmentData);
      }
      await batch.commit();
    }

    return { importedCount: studentOps.length, createdDudiCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'students/bulkImport');
  }
}

export async function updateComponentWeights(
  coordinatorUid: string,
  updatedComponents: AssessmentComponentConfig[],
  unlockedAssessments: StudentAssessment[]
): Promise<void> {
  const check = validateWeightsTotal(updatedComponents);
  if (!check.valid) {
    throw new BusinessRuleError(check.error || 'Total bobot harus 100%.');
  }

  try {
    const batch = writeBatch(db);
    for (const comp of updatedComponents) {
      batch.set(doc(db, 'assessment_components', comp.key), {
        key: comp.key,
        name: comp.name.trim(),
        weight: Number(comp.weight),
        order: comp.order,
        description: comp.description.trim(),
        updatedByUid: coordinatorUid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    // Recalculate unlocked assessments in batches
    const toRecalc = unlockedAssessments.filter((a) => !a.isLocked && a.isComplete);
    for (let i = 0; i < toRecalc.length; i += 400) {
      const recalcBatch = writeBatch(db);
      for (const item of toRecalc.slice(i, i + 400)) {
        const summary = calculateAssessmentSummary(item.components, updatedComponents, false);
        recalcBatch.update(doc(db, 'assessments', item.id), {
          finalScore: summary.finalScore,
          version: item.version + 1,
          updatedAt: serverTimestamp(),
        });
      }
      await recalcBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'assessment_components');
  }
}

export async function updateGlobalSettings(
  coordinatorUid: string,
  settings: Omit<GlobalAppSettings, 'updatedByUid' | 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'app_settings', 'global'), {
      ...settings,
      updatedByUid: coordinatorUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_settings/global');
  }
}

export async function seedTestDataset133(actor: UserProfile): Promise<{
  studentsCreated: number;
  dudisCreated: number;
}> {
  if (actor.role !== 'COORDINATOR') {
    throw new BusinessRuleError('Hanya Koordinator yang dapat membuat data uji.');
  }

  // 35 DUDI: 17 Aula Kampus 2, 9 Ruang 1 Kampus 1, 9 Ruang 2 Kampus 1
  const dudiList: Array<{ id: string; name: string; address: string; room: LocationRoom }> = [];
  for (let i = 1; i <= 35; i++) {
    const room: LocationRoom =
      i <= 17 ? 'Aula Kampus 2' : i <= 26 ? 'Ruang 1 Kampus 1' : 'Ruang 2 Kampus 1';
    const name = `DUDI Mitra TKJ ${String(i).padStart(2, '0')} Blitar`;
    dudiList.push({
      id: `test_dudi_${String(i).padStart(2, '0')}`,
      name,
      address: `Jl. Merdeka No. ${10 + i}, Kab. Blitar`,
      room,
    });
  }

  const classes = ['XII TKJ 1', 'XII TKJ 2', 'XII TKJ 3', 'XII TKJ 4'];
  const firstNames = [
    'Ahmad', 'Bagus', 'Citra', 'Dimas', 'Eka', 'Fajar', 'Gita', 'Hendra',
    'Indah', 'Joko', 'Kartika', 'Lukman', 'Mira', 'Naufal', 'Oktavia', 'Putra',
    'Qori', 'Rizky', 'Siti', 'Taufik', 'Ulfa', 'Vino', 'Wahyu', 'Yuda', 'Zahra',
  ];
  const lastNames = [
    'Pratama', 'Saputra', 'Wijaya', 'Lestari', 'Nugroho', 'Hidayat', 'Santoso',
    'Rahmawati', 'Kurniawan', 'Utami', 'Setiawan', 'Handayani', 'Permana', 'Fauzi',
  ];

  try {
    // Write 35 test DUDIs
    const dudiBatch = writeBatch(db);
    for (const d of dudiList) {
      dudiBatch.set(doc(db, 'dudi', d.id), {
        name: d.name,
        address: d.address,
        locationRoom: d.room,
        sessionDate: '2026-12-14',
        sessionTime: '08:00 - 15:00 WIB',
        notes: 'Data uji simulasi 35 DUDI',
        isTestData: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await dudiBatch.commit();

    // Write 133 test students + assessments in single batch chunk (266 ops <= 500)
    const studentBatch = writeBatch(db);
    for (let idx = 0; idx < 133; idx++) {
      const nis = `TEST-26${String(1001 + idx)}`;
      const studentId = nisToStudentId(nis);
      const dudi = dudiList[idx % 35];
      const className = classes[Math.floor(idx / 34) % 4];
      const fullName = `${firstNames[idx % firstNames.length]} ${lastNames[(idx * 3) % lastNames.length]} (${idx + 1})`;
      const isOnline = idx >= 125;

      studentBatch.set(doc(db, 'students', studentId), {
        nis,
        fullName,
        className,
        dudiId: dudi.id,
        dudiName: dudi.name,
        dudiAddress: dudi.address,
        groupNumber: `KLP-${String((idx % 35) + 1).padStart(2, '0')}`,
        attendanceStatus: idx < 45 ? 'HADIR' : 'BELUM_DIVERIFIKASI',
        presentationMode: isOnline ? 'ONLINE' : 'OFFLINE',
        presentationLocation: isOnline ? 'Online (Google Meet)' : dudi.room,
        presentationSchedule: '14 Des 2026 · 08:00 WIB',
        verificationStatus: idx < 25 ? 'TERVERIFIKASI' : 'BELUM_DIVERIFIKASI',
        coordinatorNotes: isOnline ? 'Siswa dipanggil kembali oleh DUDI (Mode Online)' : '',
        isTestData: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Seed varied progress so dashboard shows realistic real-time indicators
      const base = createInitialAssessment(studentId, true);
      if (idx < 15) {
        // Complete & Locked (FINAL)
        const scores = { dudi: 90, kedisiplinan: 88, laporan: 86, jurnal: 90, video: 88, presentasi: 92 };
        (Object.keys(scores) as ComponentKey[]).forEach((k) => {
          base.components[k] = {
            score: scores[k],
            note: 'Data uji terverifikasi',
            filled: true,
            updatedByUid: actor.uid,
            updatedByName: actor.name,
            updatedAt: serverTimestamp(),
            componentVersion: 1,
          };
        });
        const summary = calculateAssessmentSummary(base.components, DEFAULT_COMPONENTS, true);
        base.completedCount = summary.completedCount;
        base.isComplete = summary.isComplete;
        base.finalScore = summary.finalScore;
        base.status = 'FINAL';
        base.isLocked = true;
        base.lockedByUid = actor.uid;
        base.lockedByName = actor.name;
        base.lockedAt = serverTimestamp();
      } else if (idx < 30) {
        // Complete & Unlocked (SEMENTARA)
        const scores = { dudi: 85, kedisiplinan: 84, laporan: 82, jurnal: 88, video: 86, presentasi: 84 };
        (Object.keys(scores) as ComponentKey[]).forEach((k) => {
          base.components[k] = {
            score: scores[k],
            note: '',
            filled: true,
            updatedByUid: actor.uid,
            updatedByName: actor.name,
            updatedAt: serverTimestamp(),
            componentVersion: 1,
          };
        });
        const summary = calculateAssessmentSummary(base.components, DEFAULT_COMPONENTS, false);
        base.completedCount = summary.completedCount;
        base.isComplete = summary.isComplete;
        base.finalScore = summary.finalScore;
        base.status = 'SEMENTARA';
      } else if (idx < 60) {
        // Partial (3/6)
        (['dudi', 'laporan', 'jurnal'] as ComponentKey[]).forEach((k) => {
          base.components[k] = {
            score: 82 + (idx % 10),
            note: '',
            filled: true,
            updatedByUid: actor.uid,
            updatedByName: actor.name,
            updatedAt: serverTimestamp(),
            componentVersion: 1,
          };
        });
        const summary = calculateAssessmentSummary(base.components, DEFAULT_COMPONENTS, false);
        base.completedCount = summary.completedCount;
        base.isComplete = summary.isComplete;
        base.finalScore = summary.finalScore;
        base.status = 'BELUM_LENGKAP';
      }

      studentBatch.set(doc(db, 'assessments', studentId), {
        ...base,
        updatedAt: serverTimestamp(),
      });
    }
    await studentBatch.commit();

    return { studentsCreated: 133, dudisCreated: 35 };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedTestDataset133');
  }
}

export async function clearTestDataset(actor: UserProfile): Promise<number> {
  if (actor.role !== 'COORDINATOR') {
    throw new BusinessRuleError('Hanya Koordinator yang dapat menghapus data uji.');
  }
  try {
    const [studentsSnap, assessmentsSnap, dudisSnap] = await Promise.all([
      getDocs(query(collection(db, 'students'), where('isTestData', '==', true))),
      getDocs(query(collection(db, 'assessments'), where('isTestData', '==', true))),
      getDocs(query(collection(db, 'dudi'), where('isTestData', '==', true))),
    ]);

    const refs = [
      ...studentsSnap.docs.map((d) => d.ref),
      ...assessmentsSnap.docs.map((d) => d.ref),
      ...dudisSnap.docs.map((d) => d.ref),
    ];

    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
    return studentsSnap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'clearTestDataset');
  }
}
