export type VaultDocCategory = 'cv' | 'pitch' | 'cover_letter' | 'transcript' | 'other';

export interface VaultDocument {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: VaultDocCategory;
  kbId?: string;
  buffer: ArrayBuffer;
  uploadedAt: number;
}

const DB_NAME = 'applypilot_doc_vault';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Document Vault'));
  });
}

export async function saveVaultDocument(
  file: File,
  category: VaultDocCategory = 'cv',
  kbId?: string
): Promise<VaultDocument> {
  const buffer = await file.arrayBuffer();
  const docItem: VaultDocument = {
    id: `doc_${crypto.randomUUID().slice(0, 8)}_${Date.now()}`,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    category,
    kbId,
    buffer,
    uploadedAt: Date.now(),
  };

  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(docItem);
    tx.oncomplete = () => {
      db.close();
      resolve(docItem);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save document'));
    };
  });
}

export async function listVaultDocuments(kbId?: string): Promise<VaultDocument[]> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      let docs = (req.result as VaultDocument[]) || [];
      if (kbId) {
        docs = docs.filter((d) => d.kbId === kbId);
      }
      docs.sort((a, b) => b.uploadedAt - a.uploadedAt);
      resolve(docs);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to load documents'));
    };
  });
}

export async function deleteVaultDocument(id: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete document'));
    };
  });
}

export async function deleteVaultDocumentsByKb(kbId: string): Promise<void> {
  const docs = await listVaultDocuments(kbId);
  for (const d of docs) {
    await deleteVaultDocument(d.id);
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
