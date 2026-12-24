# PocketPool (Tallybook) Security Specification

## 1. Data Invariants
1. **Strict Tenant & PII Isolation**: Personal documents live under `/users/{userId}/...`. Only the authenticated owner (`request.auth.uid == userId`) can read them, and writes require a verified email (`request.auth.token.email_verified == true`). Collaborative documents live under `/sharedGroups/{groupId}` and `/jointAccounts/{accountId}` and restrict access to verified creators and listed `memberEmails`.
2. **Master Gate for Group Members**: A `GroupMember` under `/users/{userId}/groups/{groupId}/members/{memberId}` cannot be created or modified unless the parent `/users/{userId}/groups/{groupId}` exists and is owned by `request.auth.uid`, and `incoming().groupId == groupId`.
3. **Strict Financial Integrity**: Every transaction, shared expense, joint entry, recurring rule, and budget must satisfy `0 < amount <= 10000000`, `0 <= personalShare <= amount`, bounded `splits` (`<= 12` entries), and valid ISO date (`YYYY-MM-DD`).
4. **Immutability & Temporal Integrity**: `ownerId`, `uid`, `createdByUid`, `groupId`, `accountId`, and `createdAt` are immutable after creation. All `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **No Shadow Fields**: Create enforces exact key matching (`hasAll` + `hasOnly` via `hasExactKeys`). Update enforces `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`.
6. **Path ID Hardening**: Single-document `get`, `create`, `update`, and `delete` enforce `isValidId()` (`1..128` chars, `^[a-zA-Z0-9_\-]+$`).

## 2. Rule Limits (Mirrored in `src/lib/constants.ts`)
| Constraint | Value | Applies To |
| --- | --- | --- |
| `MAX_AMOUNT` | `10,000,000` | Amounts, `monthlyLimit`, `monthlyIncomeGoal`, `openingBalance`, split amounts |
| `MAX_SPLITS` / `MAX_MEMBER_EMAILS` | `12` | `splits` array size and `memberEmails` array size |
| `MAX_TITLE_LENGTH` | `120` | Transaction, shared expense, joint entry, recurring rule, and quick preset `title` |
| `MAX_NAME_LENGTH` | `80` | Display names, member names, friend names, group/account names, `institution`, `targetAccountName`, counterparty names |
| `MAX_NOTES_LENGTH` | `500` | `notes` |
| `MAX_DESCRIPTION_LENGTH` | `240` | Group and joint account `description` |
| `MAX_EMAIL_LENGTH` | `160` | `email`, `createdByEmail`, `memberEmail`, `paidByMemberEmail`, `settlementToMemberEmail` (required emails min length `3`) |
| `MAX_CATEGORY_LENGTH` | `64` | Category names (`^[^<>]+$`; budgets, recurring rules & quick presets also forbid `'Settlement'`) |
| `MAX_PHOTO_URL_LENGTH` | `500` | `users/{uid}.photoURL` |
| `MAX_ID_LENGTH` | `128` | Document IDs and foreign-key IDs (`^[a-zA-Z0-9_\-]+$`) |
| `DATE_PATTERN` | `^[0-9]{4}-[0-9]{2}-[0-9]{2}$` | Exact length `10` (`lastPostedDate` may be `''`) |
| `billingDay` | `1..31` | Recurring rules |

## 3. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
Declarative test cases live in `firestore.rules.spec.ts` (requires Java + Firebase Emulator with `@firebase/rules-unit-testing` to execute dynamically).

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
