'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/icons';

interface Folder { id: string; name: string; parentId: string | null }
interface FileItem {
  id: string; name: string; size: number; mimeType: string;
  createdAt: string; owner: { id: string; displayName: string };
}

export function FileBrowser({ customerId }: { customerId?: string }) {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [crumbs, setCrumbs] = useState<Folder[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (folderId) qs.set('folderId', folderId);
    if (customerId) qs.set('customerId', customerId);
    const res = await fetch(`/api/files?${qs}`);
    if (!res.ok) return;
    const data = await res.json();
    setFolders(data.folders);
    setFiles(data.files);
  }, [folderId, customerId]);

  useEffect(() => { load(); }, [load]);

  async function createFolder() {
    const name = prompt('Folder name?');
    if (!name) return;
    await fetch('/api/folders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, parentId: folderId, customerId }),
    });
    load();
  }

  async function onFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(list)) {
        const form = new FormData();
        form.append('file', file);
        if (folderId) form.append('folderId', folderId);
        if (customerId) form.append('customerId', customerId);
        const res = await fetch('/api/files/upload', { method: 'POST', body: form });
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: 'Upload failed' }));
          throw new Error(err.error || 'Upload failed');
        }
      }
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function deleteFile(id: string) {
    if (!confirm('Delete this file?')) return;
    await fetch('/api/files', {
      method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }),
    });
    load();
  }

  async function deleteFolder(id: string) {
    if (!confirm('Delete this folder and everything in it?')) return;
    await fetch('/api/folders', {
      method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }),
    });
    load();
  }

  function openFolder(f: Folder) {
    setCrumbs((c) => [...c, f]);
    setFolderId(f.id);
  }

  function goTo(idx: number) {
    const next = crumbs.slice(0, idx + 1);
    setCrumbs(next);
    setFolderId(next[next.length - 1]?.id ?? null);
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm text-slate-500 flex items-center gap-1">
          <button className="hover:text-brand-600" onClick={() => { setCrumbs([]); setFolderId(null); }}>
            Root
          </button>
          {crumbs.map((c, i) => (
            <span key={c.id} className="flex items-center gap-1">
              <span>/</span>
              <button className="hover:text-brand-600" onClick={() => goTo(i)}>{c.name}</button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={createFolder}>
            <Icons.Plus className="w-4 h-4" /> New folder
          </button>
          <label className="btn-primary cursor-pointer">
            <Icons.Download className="w-4 h-4 rotate-180" />
            {uploading ? 'Uploading…' : 'Upload'}
            <input type="file" multiple hidden onChange={(e) => onFiles(e.target.files)} disabled={uploading} />
          </label>
        </div>
      </div>

      <div className="card overflow-hidden">
        {folders.length === 0 && files.length === 0 && (
          <div className="py-16 text-center text-sm text-slate-500">
            This folder is empty. Drop files or create a subfolder.
          </div>
        )}
        {folders.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {folders.map((f) => (
              <div key={f.id} className="px-5 py-3 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <Icons.Files className="w-5 h-5 text-brand-500" />
                <button className="flex-1 text-left font-medium hover:text-brand-600" onClick={() => openFolder(f)}>
                  {f.name}
                </button>
                <button className="text-xs text-rose-600" onClick={() => deleteFolder(f.id)}>Delete</button>
              </div>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {files.map((f) => (
              <div key={f.id} className="px-5 py-3 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div className="w-5 h-5 grid place-items-center text-xs font-bold text-slate-400">
                  {ext(f.name)}
                </div>
                <a href={`/api/files/${f.id}/download`} target="_blank" rel="noreferrer" className="flex-1 font-medium hover:text-brand-600 truncate">
                  {f.name}
                </a>
                <div className="text-xs text-slate-500 w-24">{humanSize(f.size)}</div>
                <div className="text-xs text-slate-500 w-40 truncate">{f.owner.displayName}</div>
                <button className="text-xs text-rose-600" onClick={() => deleteFile(f.id)}>Delete</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function ext(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '?' : name.slice(i + 1).slice(0, 4).toUpperCase();
}
