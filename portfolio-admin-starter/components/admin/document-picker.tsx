'use client';

import { type Ref, useEffect, useImperativeHandle, useState } from 'react';
import { FolderOpen, Upload } from 'lucide-react';
import { documentLabel, isUpload } from '../../lib/document-key';
import { documentInventory, type Inventory, STORAGE_BUDGET, uploadDocument } from '../../lib/document-upload';
import { isSupabaseConfigured } from '../../lib/supabase-client';

export type DocumentHandle = { resolve: () => Promise<string> };

function useInventory(includeFiles: boolean) {
  const [inventory, setInventory] = useState<Inventory | null | undefined>();
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    documentInventory(includeFiles).then(value => {
      if (active) setInventory(value);
    }).catch(() => { if (active) setInventory(null); });
    return () => { active = false; };
  }, [includeFiles]);
  return inventory;
}

function usage(bytes: number) {
  if (bytes && bytes < 10_000) return '<0.01 MB';
  return (bytes / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' MB';
}

function Warning({ bytes }: { bytes: number }) {
  return bytes >= STORAGE_BUDGET * 0.8
    ? <p role="alert" className="mt-2 text-sm font-semibold text-amber-300">At least 80% of the 1 GB budget is in use. Check organization usage before adding more files.</p>
    : null;
}

export function DocumentStorage() {
  const inventory = useInventory(false);
  if (!isSupabaseConfigured) return null;
  return (
    <section className="mt-5 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Document storage</h2>
        {inventory && <span className="text-sm text-primary">{usage(inventory.bytes)} / 1 GB · {inventory.count} {inventory.count === 1 ? 'file' : 'files'}</span>}
      </div>
      {inventory ? <>
        <progress aria-label="Document storage used" className="my-3 block h-2 w-full accent-primary"
          value={Math.min(inventory.bytes, STORAGE_BUDGET)} max={STORAGE_BUDGET} />
        <p className="text-sm text-muted-foreground">Portfolio uploads only. The free allowance is shared across the organization. GitHub files use no Supabase storage.</p>
        <Warning bytes={inventory.bytes} />
      </> : <p className="mt-2 text-sm text-muted-foreground">{inventory === null ? 'Storage usage unavailable.' : 'Checking storage…'}</p>}
    </section>
  );
}

type PickerProps = {
  ref: Ref<DocumentHandle>;
  files: string[];
  current: string;
  optional?: boolean;
};

export function DocumentPicker({ ref, files, current, optional = false }: PickerProps) {
  const inventory = useInventory(true);
  const [upload, setUpload] = useState(false);
  const [selected, setSelected] = useState(current);
  const [file, setFile] = useState<File>();
  const [added, setAdded] = useState<string[]>([]);
  const uploads = Array.from(new Set([...added, ...(inventory?.files ?? []), ...(isUpload(current) ? [current] : [])]));
  const label = optional ? 'Supporting document (optional)' : 'Certificate file';

  // The parent validates the rest of the form first. On a row-save error, a
  // completed upload remains selected, so retrying cannot duplicate it.
  useImperativeHandle(ref, () => ({
    async resolve() {
      if (!upload) {
        if (!optional && !selected) throw new Error('Select a certificate file or upload a new one.');
        return selected;
      }
      if (!file) throw new Error('Choose a file to upload or switch to Select existing.');
      const key = await uploadDocument(file);
      setAdded(previous => [key, ...previous]);
      setSelected(key);
      setUpload(false);
      setFile(undefined);
      return key;
    },
  }));

  return (
    <fieldset className="min-w-0 space-y-3 rounded-2xl border border-border bg-secondary/30 p-3 text-sm sm:col-span-2">
      <legend className="px-1 font-semibold">{label}</legend>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-background/70 p-1">
        {[false, true].map(mode => {
          const Icon = mode ? Upload : FolderOpen;
          return <button key={String(mode)} type="button" aria-pressed={mode === upload}
            disabled={mode && !isSupabaseConfigured}
            onClick={() => { if (mode !== upload) { setUpload(mode); setFile(undefined); } }}
            className="flex items-center justify-center gap-2 rounded-lg px-1 py-2 text-xs font-semibold transition hover:text-primary disabled:opacity-50 aria-pressed:bg-primary/15 aria-pressed:text-primary sm:text-sm">
            <Icon size={15} aria-hidden="true" />{mode ? 'Upload new' : 'Select existing'}
          </button>;
        })}
      </div>
      {upload ? <>
        <input type="file" aria-label="Choose document to upload" accept=".pdf,.jpg,.jpeg,.png,.webp" required
          onChange={event => setFile(event.target.files?.[0])}
          className="block w-full min-w-0 text-xs text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-2 file:font-semibold file:text-primary-foreground" />
        <p className="text-xs leading-5 text-muted-foreground">Up to 5 MB. PDFs stay unchanged. JPG, PNG and WebP images are optimized as WebP. Files upload when you save and become public when linked to a published entry.</p>
        {inventory && <Warning bytes={inventory.bytes} />}
      </> : <>
        <select aria-label={label} name={optional ? 'certificate_file' : 'certificateFile'}
          className="h-11 w-full min-w-0 truncate rounded-xl border border-input bg-secondary px-3 text-sm focus:border-primary"
          value={selected} onChange={event => setSelected(event.target.value)} required={!optional}>
          <option value="">{optional ? 'No document' : 'Select an existing certificate file'}</option>
          {uploads.length > 0 && <optgroup label="Supabase uploads">
            {uploads.map(key => <option key={key} value={key}>{documentLabel(key)}</option>)}
          </optgroup>}
          <optgroup label="GitHub certificates">
            {current && !isUpload(current) && !files.includes(current) && <option value={current}>{current} (missing from this build)</option>}
            {files.map(name => <option value={name} key={name}>{name}</option>)}
          </optgroup>
        </select>
        <p className="text-xs text-muted-foreground">{inventory === null ? 'Could not load previous uploads. GitHub files are still available.' :
          added.includes(selected) ? 'Uploaded. Save again to link this file to the entry.' :
          'Reuse a Supabase upload or choose a public file from GitHub.'}</p>
      </>}
    </fieldset>
  );
}
