/**
 * Local evidence storage adapter.
 *
 * In local mode, files are stored as base64 blobs in memory (or on disk).
 * In production (Task 3+), this is replaced by an S3-backed adapter.
 * Short-lived upload/download tokens prevent direct object exposure.
 */

import { v4 as uuidv4 } from "uuid";

interface StoredBlob {
  key: string;
  contentType: string;
  data: string; // base64
  uploadedAt: string;
  expiresAt: string;
}

// In-memory store per process — tests use their own instances
const blobStore = new Map<string, StoredBlob>();

/** Token validity: 15 minutes */
const TOKEN_TTL_MS = 15 * 60 * 1000;

interface UploadToken {
  token: string;
  storageKey: string;
  expiresAt: string;
}

interface DownloadToken {
  token: string;
  storageKey: string;
  expiresAt: string;
}

const uploadTokens = new Map<string, UploadToken>();
const downloadTokens = new Map<string, DownloadToken>();

/**
 * Create a short-lived upload token for a specific storage key.
 */
export function createUploadToken(params: {
  requestId: string;
  evidenceId: string;
  now: Date;
}): UploadToken {
  const { requestId, evidenceId, now } = params;
  const storageKey = `evidence/${requestId}/${evidenceId}`;
  const token = uuidv4();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_MS).toISOString();
  const uploadToken: UploadToken = { token, storageKey, expiresAt };
  uploadTokens.set(token, uploadToken);
  return uploadToken;
}

/**
 * Upload a blob using a valid upload token.
 * Returns the storage key for the evidence record.
 */
export function uploadBlob(params: {
  token: string;
  contentType: string;
  data: string; // base64
  now: Date;
}): string {
  const { token, contentType, data, now } = params;
  const uploadToken = uploadTokens.get(token);
  if (!uploadToken) throw new Error("Invalid or expired upload token");
  if (new Date(uploadToken.expiresAt) < now) {
    uploadTokens.delete(token);
    throw new Error("Upload token has expired");
  }

  const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
  blobStore.set(uploadToken.storageKey, {
    key: uploadToken.storageKey,
    contentType,
    data,
    uploadedAt: now.toISOString(),
    expiresAt,
  });
  uploadTokens.delete(token);
  return uploadToken.storageKey;
}

/**
 * Create a short-lived download token for a storage key.
 */
export function createDownloadToken(params: {
  storageKey: string;
  now: Date;
}): DownloadToken {
  const { storageKey, now } = params;
  const token = uuidv4();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_MS).toISOString();
  const downloadToken: DownloadToken = { token, storageKey, expiresAt };
  downloadTokens.set(token, downloadToken);
  return downloadToken;
}

/**
 * Retrieve a blob using a valid download token.
 */
export function downloadBlob(params: {
  token: string;
  now: Date;
}): { contentType: string; data: string } {
  const { token, now } = params;
  const downloadToken = downloadTokens.get(token);
  if (!downloadToken) throw new Error("Invalid or expired download token");
  if (new Date(downloadToken.expiresAt) < now) {
    downloadTokens.delete(token);
    throw new Error("Download token has expired");
  }

  const blob = blobStore.get(downloadToken.storageKey);
  if (!blob) throw new Error("Evidence file not found");

  downloadTokens.delete(token);
  return { contentType: blob.contentType, data: blob.data };
}

/** Check if a storage key has an associated blob (for tests) */
export function blobExists(storageKey: string): boolean {
  return blobStore.has(storageKey);
}

/** Clear the in-memory store (for test isolation) */
export function clearEvidenceStore(): void {
  blobStore.clear();
  uploadTokens.clear();
  downloadTokens.clear();
}
