import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ensureInitialCoordinatorSetup,
  resolveOrClaimUserProfile,
} from '../services/firestoreService';
import {
  AssessmentComponentConfig,
  AssessmentLog,
  DatasetMode,
  DEFAULT_COMPONENTS,
  DEFAULT_GLOBAL_SETTINGS,
  Dudi,
  GlobalAppSettings,
  RosterEntry,
  Student,
  StudentAssessment,
  UserProfile,
} from '../types/pkl';

interface PklContextValue {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authLoading: boolean;
  authError: string | null;
  unauthorizedEmail: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  // Filtered by activeDatasetMode (PRODUCTION vs TEST)
  students: Student[];
  dudis: Dudi[];
  assessmentsMap: Map<string, StudentAssessment>;
  logs: AssessmentLog[];

  // Unfiltered counts for Settings/Management
  allStudentsCount: number;
  testStudentsCount: number;
  prodStudentsCount: number;

  components: AssessmentComponentConfig[];
  globalSettings: GlobalAppSettings;
  roster: RosterEntry[];
  managedUsers: UserProfile[];

  activeDatasetMode: DatasetMode;
  dataLoading: boolean;
  lastSyncedAt: Date | null;
  syncEventCount: number;
}

const PklContext = createContext<PklContextValue | null>(null);

export function PklProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(null);

  const [rawStudents, setRawStudents] = useState<Student[]>([]);
  const [rawDudis, setRawDudis] = useState<Dudi[]>([]);
  const [rawAssessments, setRawAssessments] = useState<StudentAssessment[]>([]);
  const [rawLogs, setRawLogs] = useState<AssessmentLog[]>([]);
  const [rawComponents, setRawComponents] = useState<AssessmentComponentConfig[]>([]);
  const [globalSettings, setGlobalSettings] = useState<GlobalAppSettings>({
    ...DEFAULT_GLOBAL_SETTINGS,
    updatedByUid: '',
  });
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [managedUsers, setManagedUsers] = useState<UserProfile[]>([]);

  const [dataLoading, setDataLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncEventCount, setSyncEventCount] = useState(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      setUnauthorizedEmail(null);

      if (!user) {
        setUserProfile(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        const profile = await resolveOrClaimUserProfile(user);
        if (!profile) {
          setUnauthorizedEmail(user.email || 'akun ini');
          setUserProfile(null);
          setAuthLoading(false);
          return;
        }
        if (!profile.isActive) {
          setAuthError('Akun Anda sedang dinonaktifkan. Hubungi Koordinator PKL TKJ SMKN 1 Doko.');
          setUserProfile(null);
          setAuthLoading(false);
          return;
        }

        setUserProfile(profile);
        if (profile.role === 'COORDINATOR') {
          await ensureInitialCoordinatorSetup(user.uid, profile);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsub();
  }, []);

  // Real-time Firestore listeners (strictly gated behind authenticated active staff)
  useEffect(() => {
    if (!firebaseUser || !userProfile || !userProfile.isActive) {
      setRawStudents([]);
      setRawDudis([]);
      setRawAssessments([]);
      setRawLogs([]);
      setManagedUsers([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    const markSync = () => {
      setLastSyncedAt(new Date());
      setSyncEventCount((c) => c + 1);
      setDataLoading(false);
    };

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        collection(db, 'students'),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }));
          list.sort((a, b) => a.nis.localeCompare(b.nis, 'id', { numeric: true }));
          setRawStudents(list);
          markSync();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'students')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'dudi'),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Dudi, 'id'>) }));
          list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
          setRawDudis(list);
          markSync();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dudi')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'assessments'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StudentAssessment, 'id'>),
          }));
          setRawAssessments(list);
          markSync();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'assessments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'assessment_logs'), orderBy('createdAt', 'desc')),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AssessmentLog, 'id'>),
          }));
          setRawLogs(list);
          markSync();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'assessment_logs')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'assessment_components'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id as AssessmentComponentConfig['id'],
            ...(d.data() as Omit<AssessmentComponentConfig, 'id'>),
          }));
          list.sort((a, b) => a.order - b.order);
          setRawComponents(list);
          markSync();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'assessment_components')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'app_settings', 'global'),
        (snap) => {
          if (snap.exists()) {
            setGlobalSettings(snap.data() as GlobalAppSettings);
          }
          markSync();
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'app_settings/global')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'app_settings', 'roster'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as { examiners?: RosterEntry[] };
            setRoster(data.examiners || []);
          }
          markSync();
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'app_settings/roster')
      )
    );

    if (userProfile.role === 'COORDINATOR') {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<UserProfile, 'id'>),
            }));
            setManagedUsers(list);
            markSync();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, userProfile]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setUnauthorizedEmail(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  const activeDatasetMode = globalSettings.activeDatasetMode || 'PRODUCTION';
  const showTest = activeDatasetMode === 'TEST';

  const students = useMemo(
    () => rawStudents.filter((s) => Boolean(s.isTestData) === showTest),
    [rawStudents, showTest]
  );

  const dudis = useMemo(
    () => rawDudis.filter((d) => Boolean(d.isTestData) === showTest),
    [rawDudis, showTest]
  );

  const assessmentsMap = useMemo(() => {
    const map = new Map<string, StudentAssessment>();
    for (const a of rawAssessments) {
      if (Boolean(a.isTestData) === showTest) {
        map.set(a.studentId, a);
      }
    }
    return map;
  }, [rawAssessments, showTest]);

  const logs = useMemo(
    () => rawLogs.filter((l) => Boolean(l.isTestData) === showTest),
    [rawLogs, showTest]
  );

  const components = useMemo<AssessmentComponentConfig[]>(() => {
    if (rawComponents.length === 6) return rawComponents;
    return DEFAULT_COMPONENTS.map((c) => ({ ...c, updatedByUid: '' }));
  }, [rawComponents]);

  const testStudentsCount = useMemo(
    () => rawStudents.filter((s) => Boolean(s.isTestData)).length,
    [rawStudents]
  );
  const prodStudentsCount = rawStudents.length - testStudentsCount;

  const value: PklContextValue = {
    firebaseUser,
    userProfile,
    authLoading,
    authError,
    unauthorizedEmail,
    signInWithGoogle,
    logout,
    students,
    dudis,
    assessmentsMap,
    logs,
    allStudentsCount: rawStudents.length,
    testStudentsCount,
    prodStudentsCount,
    components,
    globalSettings,
    roster,
    managedUsers,
    activeDatasetMode,
    dataLoading,
    lastSyncedAt,
    syncEventCount,
  };

  return <PklContext.Provider value={value}>{children}</PklContext.Provider>;
}

export function usePkl() {
  const ctx = useContext(PklContext);
  if (!ctx) throw new Error('usePkl must be used inside PklProvider');
  return ctx;
}
