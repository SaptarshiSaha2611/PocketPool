# Tallybook Security Specification

## 1. Data Invariants
1. **Strict Tenant & PII Isolation**: Every document lives under `/users/{userId}/...`. Only the authenticated, verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) can read or write any document inside their namespace.
2. **Master Gate for Group Members**: A `GroupMember` under `/users/{userId}/groups/{groupId}/members/{memberId}` cannot be created or modified unless the parent `/users/{userId}/groups/{groupId}` exists and is owned by `request.auth.uid`, and `incoming().groupId == groupId`.
3. **Strict Financial Integrity**: Every transaction must have `amount > 0 && amount <= 10000000`, `0 <= personalShare <= amount`, bounded `splits` array (`<= 12` entries), and valid ISO date (`YYYY-MM-DD`).
4. **Immutability & Temporal Integrity**: `ownerId`, `uid`, `groupId` (on members), and `createdAt` are immutable after creation. All `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **No Shadow Fields**: Create enforces `hasAll` + `hasOnly`. Update enforces `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`.
6. **Path ID Hardening**: Single-document `get`, `create`, `update`, and `delete` enforce `isValidId()` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Tenant Read/Write**: User B attempts to `get` or `list` `/users/userA/transactions`.
2. **Unverified Email Write**: User A with `email_verified: false` creates a transaction.
3. **Identity Spoofing on Create**: User A writes a transaction under `/users/userA/transactions/t1` with `ownerId: "userB"`.
4. **Shadow Field Injection on Create**: User A creates a budget with extra field `isAdmin: true`.
5. **Shadow Update Injection**: User A updates a transaction adding unexpected field `verified: true`.
6. **Immutable Field Mutation**: User A updates a transaction changing `createdAt` or `ownerId`.
7. **Forged Timestamp**: User A creates a group with client-supplied `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
8. **Negative or Overflow Amount**: User A creates a transaction with `amount: -50` or `personalShare: 999` when `amount: 100`.
9. **Array Bombing**: User A creates a transaction with 25 items in `splits` (exceeds max 12).
10. **Value Poisoning on Update**: User A updates a budget setting `monthlyLimit: "unlimited"`.
11. **Orphaned Group Member**: User A creates `/users/userA/groups/missingGroup/members/m1` when `missingGroup` does not exist.
12. **ID Poisoning**: User A attempts to create a friend with document ID containing invalid characters or length > 128 (`"bad/id$..."` or `"a".repeat(200)`).
