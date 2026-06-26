import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { CredentialSecretEnvelope } from "@/lib/types";

export type EncryptedCredentialSecret = CredentialSecretEnvelope;

function normalizeKey(key: string) {
  return Buffer.from(key, "utf8");
}

export function encryptCredentialSecret(
  plaintext: string,
  encryptionKey: string,
): EncryptedCredentialSecret {
  const key = normalizeKey(encryptionKey);
  if (key.length !== 32) {
    throw new Error("Credential encryption key must be 32 bytes.");
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);

  return {
    ciphertext: encrypted.toString("base64url"),
    iv: iv.toString("base64url"),
    authTag: cipher.getAuthTag().toString("base64url"),
  };
}

export function decryptCredentialSecret(
  sealed: EncryptedCredentialSecret,
  encryptionKey: string,
) {
  const key = normalizeKey(encryptionKey);
  if (key.length !== 32) {
    throw new Error("Credential encryption key must be 32 bytes.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(sealed.iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(sealed.authTag, "base64url"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(sealed.ciphertext, "base64url")),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}
