export type SaveResult = 'empty' | 'handed-off' | 'saved' | 'requested' | 'cancelled' | 'unsupported' | 'failed';

type SaveHandle = {
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
  getFile(): Promise<File>;
};
export type ExportTarget = {
  native: boolean;
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  pick?: (options: { suggestedName: string }) => Promise<SaveHandle>;
  download?: (file: File) => void;
};

export function originalFile(blob: Blob, name: string) {
  return new File([blob], name, { type: blob.type.split(';')[0].trim() });
}

export async function exportOriginal(blob: Blob, name: string, target: ExportTarget, preferSave = false): Promise<SaveResult> {
  if (!blob.size) return 'empty';
  try {
    const file = originalFile(blob, name);
    const data = { files: [file] };
    if (!preferSave && target.share && (!target.canShare || target.canShare(data))) {
      // Resolution means the OS accepted the hand-off, not that a file was saved.
      await target.share(data);
      return 'handed-off';
    }
    if (target.native) return 'unsupported';
    if (target.pick) {
      const handle = await target.pick({ suggestedName: name });
      const writer = await handle.createWritable();
      try { await writer.write(file); await writer.close(); }
      catch (error) {
        await writer.abort().catch(() => {});
        throw error;
      }
      const copy = await handle.getFile();
      if (copy.size !== file.size || !(await copy.slice(-1).arrayBuffer()).byteLength) return 'failed';
      return 'saved';
    }
    if (target.download) {
      target.download(file);
      return 'requested';
    }
    return 'unsupported';
  } catch (error) {
    return error && typeof error === 'object' && 'name' in error && error.name === 'AbortError'
      ? 'cancelled' : 'failed';
  }
}

export function browserDownload(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.hidden = true;
  document.body.appendChild(anchor);
  try { anchor.click(); }
  finally {
    anchor.remove();
    // Keep the source valid while the browser begins the download.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
