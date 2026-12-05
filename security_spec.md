# NEXORA Security Specification

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document across `/users/{userId}` and all subcollections (`/private`, `/projects`, `/tasks`, `/goals`, `/habits`, `/focusSessions`, `/notifications`, `/aiMessages`, `/activity`) belongs exclusively to the verified Firebase user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: User email is isolated in `/users/{userId}/private/account`, strictly gated by `isVerifiedOwner(userId)` with `allow list: if false`.
3. **Referential Integrity on Tasks**: A task referencing a `projectId` (`projectId != ''`) cannot be created or reassigned unless that project exists under `/users/{userId}/projects/{projectId}`.
4. **Temporal & Ownership Immutability**: `ownerId` and `createdAt` are immutable after creation; all server timestamps (`createdAt`, `updatedAt`, `completedAt`) must equal `request.time`.
5. **Bounded Arrays & Strings**: Every string enforces explicit `.size()` bounds and arrays (`enabledWidgets`, `widgetOrder`, `completedDates`) enforce `.size()` limits and element type checks.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated Read/Write**: Read or write any path without `request.auth`. -> `PERMISSION_DENIED`
2. **Unverified Email Bypass**: Write with `email_verified: false`. -> `PERMISSION_DENIED`
3. **Cross-Tenant User Read**: User A reads `/users/userB` or `/users/userB/tasks`. -> `PERMISSION_DENIED`
4. **PII Scrape Attempt**: `list` on `/users` or `/users/userB/private`. -> `PERMISSION_DENIED`
5. **Identity Spoofing on Create**: User A creates a task under `/users/userA/tasks/t1` with `ownerId: "userB"`. -> `PERMISSION_DENIED`
6. **Shadow / Ghost Field Injection**: User A adds `isAdmin: true` or `role: "superadmin"` to `/users/userA`. -> `PERMISSION_DENIED`
7. **Orphaned Task Project Reference**: User A creates a task with `projectId: "non_existent_proj"`. -> `PERMISSION_DENIED`
8. **ID Poisoning Attack**: User A creates a task with ID `"../../../etc/passwd"` or a 500-char ID. -> `PERMISSION_DENIED`
9. **Client Timestamp Forgery**: User A creates a project with backdated `createdAt` (`!= request.time`). -> `PERMISSION_DENIED`
10. **Immutable Field Tampering**: User A updates `ownerId` or `createdAt` on an existing task. -> `PERMISSION_DENIED`
11. **Value Poisoning / Type Mismatch**: User A updates `dailyFocusTargetMinutes` to `"9999"` (string) or `-50`. -> `PERMISSION_DENIED`
12. **Unbounded Array Exhaustion**: User A submits 500 strings in `completedDates` on a habit document. -> `PERMISSION_DENIED`
