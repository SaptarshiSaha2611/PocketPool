export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorContext {
  operationType: OperationType;
  path: string | null;
  code?: string;
  userId?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
}

/**
 * Typed error raised on Firestore failures so callers and UI layers receive
 * structured metadata and a readable message instead of JSON-stringified payloads.
 */
export class AppFirestoreError extends Error {
  public readonly operationType: OperationType;
  public readonly path: string | null;
  public readonly code: string | undefined;
  public readonly isQuotaError: boolean;
  public readonly context: FirestoreErrorContext;
  public readonly cause?: unknown;

  constructor(
    message: string,
    context: FirestoreErrorContext,
    cause?: unknown
  ) {
    super(message);
    this.name = 'AppFirestoreError';
    this.operationType = context.operationType;
    this.path = context.path;
    this.code = context.code;
    this.context = context;
    this.cause = cause;
    this.isQuotaError =
      context.code === 'resource-exhausted' ||
      message.toLowerCase().includes('quota exceeded');
  }
}

export function getUserErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof AppFirestoreError) {
    if (error.isQuotaError) {
      return 'Daily database quota reached. Quota resets at midnight Pacific Time.';
    }
    if (error.code === 'permission-denied') {
      return 'You do not have permission to perform this action.';
    }
    if (error.code === 'unavailable') {
      return 'Network unavailable. Check your connection and try again.';
    }
    return error.message || fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}
