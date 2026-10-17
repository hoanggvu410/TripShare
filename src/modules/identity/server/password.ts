import "server-only";

import { argon2id, hash, verify } from "argon2";

const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,p=1,t=2$V6vOSu50JWT6BYRdle9MjA$mC3/a637w4T27AvTRvsTgelywLVh9u8wudd97KrUivo";

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password);
}

export function performDummyPasswordVerification(password: string): Promise<boolean> {
  return verify(DUMMY_PASSWORD_HASH, password);
}
