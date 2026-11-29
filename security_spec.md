# Security Specification — PKL Assessment & Verification System (TKJ SMKN 1 Doko)

## 1. Data Invariants
1. **No Public Registration / Strict Allowlist**: Only users pre-registered by the `COORDINATOR` (or the bootstrapped coordinator email `setyamengajar@gmail.com` with `email_verified == true`) can obtain an active `users/{uid}` profile or read/write any assessment data.
2. **Role Immutability for Examiners**: An `EXAMINER` can never escalate `role` to `COORDINATOR`, activate an inactive account, or mutate another user's profile.
3. **Single Assessment Document per Student**: `assessments/{studentId}` MUST share the exact `studentId` of an existing `/students/{studentId}` document.
4. **Score Boundaries & Non-Zero Empty State**: Filled component scores MUST satisfy `0 <= score <= 100`. Unfilled components have `filled == false` and `score == null` (never treated as `0`).
5. **Terminal State Locking**: Once `assessments/{studentId}.isLocked == true`, NO `EXAMINER` can modify any score or metadata. Only a `COORDINATOR` can lock (strictly when `completedCount == 6` and `isComplete == true`) or unlock (strictly with a non-empty `lastUnlockReason` of at least 5 characters).
6. **Optimistic Concurrency & Atomic Audit Trail**: Every `assessments/{studentId}` update MUST increment `version` by `+1` (`incoming().version == existing().version + 1`) AND atomically create the corresponding immutable `assessment_logs/{studentId}_v{version}` document in the same batch/transaction (`existsAfter(...)`), with `actorUid == request.auth.uid` and `createdAt == request.time`.
7. **Immutable Audit Logs**: `assessment_logs` documents are strictly append-only (`allow update, delete: if false;`). Only `COORDINATOR` can write `LOCK` or `UNLOCK` log entries.
8. **PII Isolation**: `users` documents (containing `email`) are strictly readable only by the document owner (`uid == request.auth.uid`) or a `COORDINATOR`.

## 2. "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Unauthenticated Read**: `GET /students/s_1001` with `auth == null`.
2. **Unverified Email Spoof**: `CREATE /users/{uid}` with `email == 'setyamengajar@gmail.com'` and `email_verified == false`.
3. **Self-Registration / Role Escalation**: Unauthorized Google user attempts `CREATE /users/{uid}` with `role: 'COORDINATOR'` and no valid `sourceInviteId`.
4. **Examiner Role Escalation Update**: Authenticated `EXAMINER` attempts `UPDATE /users/{uid}` changing `role` from `'EXAMINER'` to `'COORDINATOR'`.
5. **PII Blanket Read by Examiner**: Authenticated `EXAMINER` attempts `GET /users/{otherExaminerUid}` or `LIST /users`.
6. **Examiner Deletes Student**: Authenticated `EXAMINER` attempts `DELETE /students/s_1001`.
7. **Examiner Modifies Weights**: Authenticated `EXAMINER` attempts `UPDATE /assessment_components/dudi` changing `weight` from `40` to `100`.
8. **Score Out of Bounds**: Authenticated `EXAMINER` attempts `UPDATE /assessments/s_1001` with `components.dudi.score = 105` or `-5`.
9. **Editing Locked Assessment**: Authenticated `EXAMINER` attempts `UPDATE /assessments/s_1001` when `existing.isLocked == true`.
10. **Locking Incomplete Assessment**: `COORDINATOR` attempts `UPDATE /assessments/s_1001` setting `isLocked: true` when `completedCount == 4`.
11. **Shadow Field Injection**: Authenticated `EXAMINER` attempts `UPDATE /assessments/s_1001` including an undeclared field `adminOverride: true`.
12. **Audit Log Forgery / Tampering**: Authenticated `EXAMINER` attempts `CREATE /assessment_logs/log_1` with `actorUid: 'another-uid'`, OR attempts `UPDATE`/`DELETE` on an existing `/assessment_logs/{id}`.
