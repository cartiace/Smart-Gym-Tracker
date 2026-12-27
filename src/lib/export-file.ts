import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isUserCancelError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('cancel') || msg.includes('dismiss');
}

export async function saveOrShareTextFile(params: {
  filename: string;
  content: string;
  mimeType: string;
  title?: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (Capacitor.isNativePlatform()) {
    const written = await Filesystem.writeFile({
      path: params.filename,
      data: params.content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    try {
      await Share.share({
        title: params.title ?? params.filename,
        text: `SMART GYM export: ${params.filename}`,
        files: [written.uri],
        dialogTitle: params.title ?? 'Save or share export',
      });
      return 'shared';
    } catch (err) {
      if (isUserCancelError(err)) return 'cancelled';
      throw err;
    }
  }

  triggerBrowserDownload(new Blob([params.content], { type: params.mimeType }), params.filename);
  return 'downloaded';
}

export async function saveOrShareBinaryFile(params: {
  filename: string;
  base64: string;
  mimeType: string;
  title?: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (Capacitor.isNativePlatform()) {
    const written = await Filesystem.writeFile({
      path: params.filename,
      data: params.base64,
      directory: Directory.Cache,
      recursive: true,
    });
    try {
      await Share.share({
        title: params.title ?? params.filename,
        text: `SMART GYM spreadsheet export: ${params.filename}`,
        files: [written.uri],
        dialogTitle: params.title ?? 'Save or share spreadsheet',
      });
      return 'shared';
    } catch (err) {
      if (isUserCancelError(err)) return 'cancelled';
      throw err;
    }
  }

  const bytes = base64ToUint8Array(params.base64);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  triggerBrowserDownload(new Blob([buffer], { type: params.mimeType }), params.filename);
  return 'downloaded';
}
