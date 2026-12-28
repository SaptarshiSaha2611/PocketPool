import { MAX_EMAIL_LENGTH, MAX_NAME_LENGTH } from '../constants';
import { clampText } from '../validation';

const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return clampText(email, MAX_EMAIL_LENGTH).toLowerCase();
}

export function isEmailLike(value: string): boolean {
  return SIMPLE_EMAIL_PATTERN.test(value.trim());
}

export function deriveDisplayNameFromEmail(email: string): string {
  const local = normalizeEmail(email).split('@')[0] || '';
  const words = local
    .split(/[._-]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  return clampText(words.join(' ') || local || 'Member', MAX_NAME_LENGTH);
}

export function normalizeInviteMemberInput(
  name: string,
  email: string
): { name: string; email: string } {
  const cleanName = clampText(name, MAX_NAME_LENGTH);
  const cleanEmail = normalizeEmail(email);

  if (!cleanEmail && isEmailLike(cleanName)) {
    const detectedEmail = normalizeEmail(cleanName);
    return {
      name: deriveDisplayNameFromEmail(detectedEmail),
      email: detectedEmail,
    };
  }

  if (!cleanName && isEmailLike(cleanEmail)) {
    return {
      name: deriveDisplayNameFromEmail(cleanEmail),
      email: cleanEmail,
    };
  }

  return { name: cleanName, email: cleanEmail };
}
