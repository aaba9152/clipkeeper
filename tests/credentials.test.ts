import {
  decryptCredentialSecret,
  encryptCredentialSecret,
} from "@/lib/credentials";

describe("credential encryption", () => {
  test("round-trips a credential payload with AES-GCM", () => {
    const secret = "cookies=sessionid=abc123";
    const encryptionKey = "12345678901234567890123456789012";

    const sealed = encryptCredentialSecret(secret, encryptionKey);
    const opened = decryptCredentialSecret(sealed, encryptionKey);

    expect(opened).toBe(secret);
    expect(sealed.ciphertext).not.toContain(secret);
  });
});
