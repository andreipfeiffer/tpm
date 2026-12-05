import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

// OWASP-recommended scrypt cost (N=2^17, r=8, p=1) needs 128 MiB per hash;
// 2^15 keeps login under ~100 ms on a small server while still being expensive to crack.
const PARAMS = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;

function maxmem(N: number, r: number): number {
  return 256 * N * r;
}

/** "scrypt$N$r$p$<salt b64>$<hash b64>" */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const { N, r, p } = PARAMS;
  const hash = await scryptAsync(password, salt, KEY_LENGTH, { N, r, p, maxmem: maxmem(N, r) });
  return ["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join("$");
}

/** v1 stored a 10-character salt followed by md5(password + salt). */
function verifyLegacy(password: string, stored: string): boolean {
  if (stored.length !== 42) return false;
  const salt = stored.slice(0, 10);
  const expected = Buffer.from(salt + createHash("md5").update(password + salt).digest("hex"));
  return timingSafeEqual(expected, Buffer.from(stored));
}

export type VerifyResult = { ok: boolean; needsRehash: boolean };

export async function verifyPassword(password: string, stored: string): Promise<VerifyResult> {
  if (stored.startsWith("legacy$")) {
    const ok = verifyLegacy(password, stored.slice("legacy$".length));
    return { ok, needsRehash: ok };
  }
  const [scheme, n, r, p, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return { ok: false, needsRehash: false };
  const N = Number(n);
  const R = Number(r);
  const P = Number(p);
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scryptAsync(password, Buffer.from(saltB64, "base64"), expected.length, {
    N,
    r: R,
    p: P,
    maxmem: maxmem(N, R),
  });
  const ok = actual.length === expected.length && timingSafeEqual(actual, expected);
  const outdated = N !== PARAMS.N || R !== PARAMS.r || P !== PARAMS.p;
  return { ok, needsRehash: ok && outdated };
}

/** Same cost as a real check, so unknown emails can't be told apart by timing. */
export async function dummyVerify(password: string): Promise<void> {
  await hashPassword(password);
}
