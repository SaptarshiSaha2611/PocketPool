import { MAX_EMAIL_LENGTH } from '../constants';
import { clampText } from '../validation';

export function normalizeEmail(email: string): string {
  return clampText(email, MAX_EMAIL_LENGTH).toLowerCase();
}
