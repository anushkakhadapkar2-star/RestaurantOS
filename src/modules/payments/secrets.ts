import crypto from "node:crypto";
import { DataIntegrityError } from "@/server/errors";

function deriveMasterKey(rawKey: string): Buffer {
  if (/^[0-9a-f]{64}$/i.test(rawKey)) {
    return Buffer.from(rawKey, "hex");
  }
  return crypto.createHash("sha256").update(rawKey, "utf8").digest();
}

function buildAad(restaurantId: string, provider: string, keyVersion: number): Buffer {
  return Buffer.from(`${restaurantId}:${provider}:v${keyVersion}`, "utf8");
}

export function encryptPaymentSecret(
  plaintext: string,
  restaurantId: string,
  provider: string,
  masterKeyRaw: string,
  keyVersion = 1
): string {
  const key = deriveMasterKey(masterKeyRaw);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(buildAad(restaurantId, provider, keyVersion));

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `v${keyVersion}:${iv.toString("base64url")}:${authTag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptPaymentSecret(
  envelope: string,
  restaurantId: string,
  provider: string,
  masterKeyRaw: string
): string {
  const parts = envelope.split(":");
  if (parts.length !== 4 || !parts[0]?.startsWith("v")) {
    throw new DataIntegrityError("Invalid encrypted payment secret envelope format");
  }

  const keyVersion = Number(parts[0].slice(1));
  if (!Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new DataIntegrityError("Invalid key version in encrypted payment secret");
  }

  const iv = Buffer.from(parts[1]!, "base64url");
  const authTag = Buffer.from(parts[2]!, "base64url");
  const ciphertext = Buffer.from(parts[3]!, "base64url");
  const key = deriveMasterKey(masterKeyRaw);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(buildAad(restaurantId, provider, keyVersion));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}
