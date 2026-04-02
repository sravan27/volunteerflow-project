'use strict';
/**
 * Field-level AES-256-GCM encryption service.
 *
 * Each org gets a unique derived key: HMAC-SHA256(FIELD_ENCRYPTION_MASTER_KEY, orgId).
 * This means different orgs can never decrypt each other's data even if a single
 * encrypted value leaks in isolation.
 *
 * Encrypted format (stored as a single string):
 *   "enc:v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>"
 *
 * Plaintext strings that start with "enc:v1:" are assumed to already be encrypted.
 */

const crypto = require('crypto');

const MASTER_KEY_ENV = 'FIELD_ENCRYPTION_MASTER_KEY';
const ALGORITHM      = 'aes-256-gcm';
const IV_BYTES       = 12;  // 96-bit IV — recommended for GCM
const TAG_BYTES      = 16;  // 128-bit auth tag
const KEY_BYTES      = 32;  // 256-bit derived key

/** Returns true if the FIELD_ENCRYPTION_MASTER_KEY env var is configured. */
function isEncryptionEnabled() {
  return Boolean(process.env[MASTER_KEY_ENV]);
}

/**
 * Derives a per-org 256-bit key from the master key using HMAC-SHA256.
 * Throws if FIELD_ENCRYPTION_MASTER_KEY is not set.
 */
function deriveOrgKey(orgId) {
  const masterKeyHex = process.env[MASTER_KEY_ENV];
  if (!masterKeyHex) {
    throw new Error('FIELD_ENCRYPTION_MASTER_KEY is not set — field encryption unavailable');
  }
  const masterKey = Buffer.from(masterKeyHex, 'hex');
  if (masterKey.length !== KEY_BYTES) {
    throw new Error(`FIELD_ENCRYPTION_MASTER_KEY must be exactly ${KEY_BYTES * 2} hex characters (${KEY_BYTES} bytes)`);
  }
  return crypto.createHmac('sha256', masterKey).update(orgId).digest();
}

/**
 * Encrypts a string value using AES-256-GCM with a per-org derived key.
 *
 * Returns the original value unchanged if:
 * - encryption is not enabled (no master key)
 * - the value is null/undefined/empty
 * - the value is already encrypted
 */
function encryptField(orgId, plaintext) {
  if (!isEncryptionEnabled()) return plaintext;
  if (plaintext == null || plaintext === '') return plaintext;
  if (typeof plaintext !== 'string') return plaintext;
  if (plaintext.startsWith('enc:v1:')) return plaintext; // already encrypted

  const key = deriveOrgKey(orgId);
  const iv  = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag    = cipher.getAuthTag();

  return `enc:v1:${iv.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`;
}

/**
 * Decrypts a field encrypted by encryptField().
 *
 * Returns the original ciphertext unchanged if:
 * - encryption is not enabled
 * - the value is null/undefined/not a string
 * - the value does not start with "enc:v1:" (treat as plaintext)
 */
function decryptField(orgId, ciphertext) {
  if (!isEncryptionEnabled()) return ciphertext;
  if (ciphertext == null || ciphertext === '') return ciphertext;
  if (typeof ciphertext !== 'string') return ciphertext;
  if (!ciphertext.startsWith('enc:v1:')) return ciphertext; // plaintext passthrough

  const parts = ciphertext.split(':');
  if (parts.length !== 5) throw new Error('Malformed encrypted field value');

  const [, , ivHex, tagHex, ctHex] = parts;
  const key  = deriveOrgKey(orgId);
  const iv   = Buffer.from(ivHex, 'hex');
  const tag  = Buffer.from(tagHex, 'hex');
  const ct   = Buffer.from(ctHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

/**
 * Returns a masked display value for an encrypted field.
 * E.g., SSN "123-45-6789" → "***-**-6789"
 */
function maskField(plaintext, keepLast = 4) {
  if (!plaintext) return '';
  const str = String(plaintext);
  if (str.length <= keepLast) return '*'.repeat(str.length);
  return '*'.repeat(str.length - keepLast) + str.slice(-keepLast);
}

/**
 * Encrypt multiple fields on an object in-place.
 * fields: array of field names to encrypt.
 */
function encryptFields(orgId, obj, fields) {
  if (!obj) return obj;
  const result = { ...obj };
  for (const f of fields) {
    if (result[f] != null) {
      result[f] = encryptField(orgId, result[f]);
    }
  }
  return result;
}

/**
 * Decrypt multiple fields on an object in-place.
 */
function decryptFields(orgId, obj, fields) {
  if (!obj) return obj;
  const result = { ...obj };
  for (const f of fields) {
    if (result[f] != null) {
      result[f] = decryptField(orgId, result[f]);
    }
  }
  return result;
}

module.exports = {
  isEncryptionEnabled,
  encryptField,
  decryptField,
  maskField,
  encryptFields,
  decryptFields,
};
