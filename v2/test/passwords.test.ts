import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashPassword, verifyPassword } from "../src/auth/passwords.ts";

describe("passwords", () => {
  it("hashes with scrypt and verifies", async () => {
    const stored = await hashPassword("s3cret!");
    assert.match(stored, /^scrypt\$32768\$8\$1\$/);
    assert.deepEqual(await verifyPassword("s3cret!", stored), { ok: true, needsRehash: false });
    assert.deepEqual(await verifyPassword("wrong", stored), { ok: false, needsRehash: false });
  });

  it("uses a new salt every time", async () => {
    assert.notEqual(await hashPassword("same"), await hashPassword("same"));
  });

  it("accepts v1 salt+MD5 hashes once, asking for a rehash", async () => {
    // fixture user "asd" / "asdasd" from the v1 test schema
    const legacy = "legacy$LT0hfxmHEga78c281577462b86d5359d3e59bea994";
    assert.deepEqual(await verifyPassword("asdasd", legacy), { ok: true, needsRehash: true });
    assert.deepEqual(await verifyPassword("asdasdx", legacy), { ok: false, needsRehash: false });
  });

  it("asks to rehash weaker scrypt parameters", async () => {
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16);
    const hash = scryptSync("pw", salt, 64, { N: 1024, r: 8, p: 1 });
    const stored = ["scrypt", 1024, 8, 1, salt.toString("base64"), hash.toString("base64")].join("$");
    assert.deepEqual(await verifyPassword("pw", stored), { ok: true, needsRehash: true });
  });

  it("rejects malformed hashes", async () => {
    assert.equal((await verifyPassword("x", "")).ok, false);
    assert.equal((await verifyPassword("x", "bcrypt$abc")).ok, false);
    assert.equal((await verifyPassword("x", "legacy$short")).ok, false);
  });
});
