import * as admin from 'firebase-admin';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

admin.initializeApp();
const db = admin.firestore();

type ComponentKey =
  | 'dudi'
  | 'kedisiplinan'
  | 'laporan'
  | 'jurnal'
  | 'video'
  | 'presentasi';

const VALID_KEYS: ComponentKey[] = [
  'dudi',
  'kedisiplinan',
  'laporan',
  'jurnal',
  'video',
  'presentasi',
];

async function requireActiveStaff(uid: string) {
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) {
    throw new HttpsError('permission-denied', 'Pengguna belum terdaftar.');
  }
  const userData = userSnap.data()!;
  if (!userData.isActive) {
    throw new HttpsError('permission-denied', 'Akun pengguna tidak aktif.');
  }
  return userData as { name: string; role: 'COORDINATOR' | 'EXAMINER'; code: string };
}

export const submitComponentScore = onCall(async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new HttpsError('unauthenticated', 'Autentikasi Google terverifikasi wajib.');
  }

  const actor = await requireActiveStaff(request.auth.uid);
  const { studentId, componentKey, score, note, expectedComponentVersion } = request.data as {
    studentId: string;
    componentKey: ComponentKey;
    score: number;
    note?: string;
    expectedComponentVersion: number;
  };

  if (!studentId || !VALID_KEYS.includes(componentKey)) {
    throw new HttpsError('invalid-argument', 'Parameter siswa atau komponen tidak valid.');
  }
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
    throw new HttpsError('invalid-argument', 'Nilai harus angka 0 sampai 100.');
  }

  const compSnap = await db.collection('assessment_components').get();
  const weights = new Map<ComponentKey, number>();
  let componentName: string = componentKey;
  compSnap.forEach((doc) => {
    const d = doc.data();
    weights.set(d.key as ComponentKey, Number(d.weight));
    if (d.key === componentKey) componentName = d.name;
  });

  const studentRef = db.collection('students').doc(studentId);
  const assessmentRef = db.collection('assessments').doc(studentId);

  return db.runTransaction(async (tx) => {
    const [studentDoc, assessmentDoc] = await Promise.all([
      tx.get(studentRef),
      tx.get(assessmentRef),
    ]);

    if (!studentDoc.exists || !assessmentDoc.exists) {
      throw new HttpsError('not-found', 'Data siswa atau penilaian tidak ditemukan.');
    }

    const student = studentDoc.data()!;
    const assessment = assessmentDoc.data()!;

    if (assessment.isLocked) {
      throw new HttpsError('failed-precondition', 'Penilaian sudah dikunci Koordinator.');
    }

    const currentEntry = assessment.components[componentKey];
    if (currentEntry.componentVersion !== expectedComponentVersion) {
      throw new HttpsError(
        'aborted',
        `Nilai baru saja diubah oleh ${currentEntry.updatedByName || 'penguji lain'}.`
      );
    }

    const previousScore = currentEntry.filled ? currentEntry.score : null;
    const newVersion = assessment.version + 1;
    const now = admin.firestore.FieldValue.serverTimestamp();

    const updatedComponents = {
      ...assessment.components,
      [componentKey]: {
        score: Math.round(score * 100) / 100,
        note: (note || '').trim().slice(0, 500),
        filled: true,
        updatedByUid: request.auth!.uid,
        updatedByName: actor.name,
        updatedAt: now,
        componentVersion: currentEntry.componentVersion + 1,
      },
    };

    let completedCount = 0;
    let weightedSum = 0;
    for (const k of VALID_KEYS) {
      const e = updatedComponents[k];
      if (e.filled && typeof e.score === 'number') {
        completedCount += 1;
        weightedSum += e.score * ((weights.get(k) || 0) / 100);
      }
    }

    const isComplete = completedCount === 6;
    const finalScore = isComplete ? Math.round(weightedSum * 100) / 100 : null;
    const status = isComplete ? 'SEMENTARA' : 'BELUM_LENGKAP';

    tx.update(assessmentRef, {
      components: updatedComponents,
      completedCount,
      isComplete,
      finalScore,
      status,
      version: newVersion,
      updatedAt: now,
    });

    tx.set(db.collection('assessment_logs').doc(`${studentId}_v${newVersion}`), {
      studentId,
      studentNis: student.nis,
      studentName: student.fullName,
      className: student.className,
      componentKey,
      componentName,
      previousScore,
      newScore: Math.round(score * 100) / 100,
      note: (note || '').trim().slice(0, 500),
      actorUid: request.auth!.uid,
      actorName: actor.name,
      actorRole: actor.role,
      actionType: currentEntry.filled ? 'UPDATE' : 'CREATE',
      reason: '',
      isTestData: Boolean(student.isTestData),
      createdAt: now,
    });

    return { newVersion, finalScore };
  });
});

export const setAssessmentLock = onCall(async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new HttpsError('unauthenticated', 'Autentikasi wajib.');
  }

  const actor = await requireActiveStaff(request.auth.uid);
  if (actor.role !== 'COORDINATOR') {
    throw new HttpsError('permission-denied', 'Hanya Koordinator yang dapat mengunci/membuka nilai.');
  }

  const { studentId, lock, reason } = request.data as {
    studentId: string;
    lock: boolean;
    reason?: string;
  };

  const studentRef = db.collection('students').doc(studentId);
  const assessmentRef = db.collection('assessments').doc(studentId);

  return db.runTransaction(async (tx) => {
    const [studentDoc, assessmentDoc] = await Promise.all([
      tx.get(studentRef),
      tx.get(assessmentRef),
    ]);
    if (!studentDoc.exists || !assessmentDoc.exists) {
      throw new HttpsError('not-found', 'Data penilaian tidak ditemukan.');
    }

    const student = studentDoc.data()!;
    const assessment = assessmentDoc.data()!;
    const newVersion = assessment.version + 1;
    const now = admin.firestore.FieldValue.serverTimestamp();

    if (lock) {
      if (!assessment.isComplete) {
        throw new HttpsError('failed-precondition', 'Komponen belum lengkap 6/6.');
      }
      tx.update(assessmentRef, {
        isLocked: true,
        status: 'FINAL',
        lockedByUid: request.auth!.uid,
        lockedByName: actor.name,
        lockedAt: now,
        version: newVersion,
        updatedAt: now,
      });
    } else {
      const cleanReason = (reason || '').trim();
      if (cleanReason.length < 5) {
        throw new HttpsError('invalid-argument', 'Alasan buka kunci minimal 5 karakter.');
      }
      tx.update(assessmentRef, {
        isLocked: false,
        status: 'SEMENTARA',
        lockedByUid: null,
        lockedByName: null,
        lockedAt: null,
        lastUnlockReason: cleanReason,
        lastUnlockedByName: actor.name,
        lastUnlockedAt: now,
        version: newVersion,
        updatedAt: now,
      });
    }

    tx.set(db.collection('assessment_logs').doc(`${studentId}_v${newVersion}`), {
      studentId,
      studentNis: student.nis,
      studentName: student.fullName,
      className: student.className,
      componentKey: 'SYSTEM_LOCK',
      componentName: lock ? 'Penguncian Nilai Akhir' : 'Pembukaan Kunci Penilaian',
      previousScore: assessment.finalScore ?? null,
      newScore: assessment.finalScore ?? null,
      note: lock ? 'Nilai akhir dikunci oleh Koordinator.' : (reason || '').trim(),
      actorUid: request.auth!.uid,
      actorName: actor.name,
      actorRole: actor.role,
      actionType: lock ? 'LOCK' : 'UNLOCK',
      reason: lock ? 'Validasi 6/6 lengkap' : (reason || '').trim(),
      isTestData: Boolean(student.isTestData),
      createdAt: now,
    });

    return { ok: true, version: newVersion };
  });
});
