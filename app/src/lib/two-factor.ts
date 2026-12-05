// Two-step sign-in rules (D-033). Codes come from a free authenticator app.
import type { Role } from "./permissions";

/** Roles that can publish or manage staff must use two-step sign-in. */
export const TWO_FACTOR_REQUIRED: readonly Role[] = ["admin", "editor"];

/**
 * Owner's pause switch (D-052): with `TWO_FACTOR_PAUSED=on`, sign-in asks only for the
 * password and nobody is sent to set up two-step sign-in. People's saved two-step
 * settings are kept, so removing the switch brings everything back as it was.
 */
export function twoFactorPaused() {
  return process.env.TWO_FACTOR_PAUSED === "on";
}

/** Whether the role must have two-step sign-in set up (the rule itself; ignores the pause). */
export function roleRequiresTwoFactor(role: Role) {
  return TWO_FACTOR_REQUIRED.includes(role);
}

/** Whether the rule is enforced right now: false while paused. */
export function mustUseTwoFactor(role: Role) {
  return !twoFactorPaused() && roleRequiresTwoFactor(role);
}

/** "123 456", "123-456" -> "123456". Null unless it is six digits. */
export function cleanAppCode(input: string) {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** Backup codes are letters and digits; people may type them with spaces or in lower case. */
export function cleanBackupCode(input: string) {
  const code = input.replace(/\s/g, "");
  return /^[A-Za-z0-9-]{6,32}$/.test(code) ? code : null;
}

/** The key people type into an authenticator app by hand when they cannot scan the QR code. */
export function manualKey(totpUri: string) {
  try {
    const secret = new URL(totpUri).searchParams.get("secret") ?? "";
    return secret.replace(/(.{4})/g, "$1 ").trim();
  } catch {
    return "";
  }
}
