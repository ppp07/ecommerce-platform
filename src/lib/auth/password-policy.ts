/**
 * Password policy shared by the client forms (instant feedback) and the server (authoritative).
 * Follows current NIST guidance: length over composition rules, long passphrases and paste allowed,
 * a block-list of very common passwords, and no password built from the account's own email.
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const COMMON = new Set([
  "password", "password1", "password12", "password123", "password1234", "passw0rd123", "qwertyuiop", "qwerty12345",
  "1234567890", "12345678910", "123456789012", "0123456789", "iloveyou123", "letmein1234", "welcome1234", "admin12345",
  "administrator", "changeme123", "abc1234567", "abcdefghij", "1q2w3e4r5t", "zaq12wsxcde", "aporia12345", "aporia2026",
  "football123", "monkey12345", "dragon12345", "sunshine123", "princess123", "trustno1234",
]);

export function validatePassword(password: string, email?: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (COMMON.has(password.toLowerCase().replace(/\s+/g, ""))) return "That password is too common. Choose something less guessable.";
  if (/^(.)\1+$/.test(password)) return "Choose a password that is not a single repeated character.";
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) return "Your password should not contain your email address.";
  return null;
}
