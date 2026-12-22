'use client';

import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import {
  type Achievement, type Category, categories, positions, listAchievements,
  readAchievement, saveAchievement, deleteAchievement,
} from '../../lib/achievements';
import { isSupabaseConfigured } from '../../lib/supabase-client';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { AdminShell } from './admin-shell';
import { useAuth } from './auth-provider';

const sectionKeys = Object.keys(categories) as Category[];
const selectStyle = 'h-11 w-full min-w-0 rounded-xl border border-input bg-secondary px-3 text-sm text-foreground focus:border-primary';
type Action = { kind: 'edit'; item: Achievement | null } | { kind: 'delete'; item: Achievement };

export function AchievementManager({ files }: { files: string[] }) {
  const { isAuthenticated } = useAuth();
  const [items, setItems] = useState<Achievement[]>([]);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setState('loading');
    try {
      setItems(await listAchievements());
      setState('ready');
    } catch {
      setState('failed');
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  const results = items.filter(item => {
    if (section && !item.categories.some(key => key === section)) return false;
    const text = [item.title, item.description, item.organization, item.date_label, item.featured_label,
      ...item.categories.map(key => categories[key])].join(' ');
    return text.toLowerCase().includes(query.trim().toLowerCase());
  });
  const nextOrder = items.reduce((n, item) => Math.max(n, item.sort_order), 0) + 1;

  function complete(message: string) {
    setAction(null);
    setNotice(message);
    void load();
  }

  return (
    <AdminShell>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.25em] text-primary">Manage</p>
          <h1 className="mt-2 text-4xl font-black">Achievements</h1>
          <p className="mt-2 text-sm text-muted-foreground">Choose where each milestone appears on your portfolio.</p>
        </div>
        <Button disabled={state !== 'ready'} onClick={() => setAction({ kind: 'edit', item: null })}>
          <Plus className="mr-2" size={18} />Add achievement
        </Button>
      </div>
      {notice && <p role="status" className="mb-4 text-primary">{notice}</p>}
      {!isSupabaseConfigured ? <Card>Connect Supabase to manage achievements.</Card>
        : state === 'failed' ? (
          <Card>
            <p role="alert">Could not load achievements. Check the database migration and your connection.</p>
            <Button className="mt-3" variant="outline" onClick={() => void load()}>Retry</Button>
          </Card>
        ) : (
          <>
            <Card className="mb-5 grid gap-3 sm:grid-cols-[1fr_15rem]">
              <div className="relative">
                <Search className="absolute left-3 top-3 text-muted-foreground" size={18} />
                <Input type="search" aria-label="Search achievements" className="pl-10" placeholder="Search achievements…"
                  value={query} onChange={e => setQuery(e.target.value)} />
              </div>
              <select className={selectStyle} aria-label="Filter by section" value={section} onChange={e => setSection(e.target.value)}>
                <option value="">All sections</option>
                {sectionKeys.map(key => <option key={key} value={key}>{categories[key]}</option>)}
              </select>
            </Card>
            <Card className="divide-y divide-border p-0">
              {state === 'loading' ? <p role="status" className="p-6">Loading achievements…</p>
                : !results.length ? <p className="p-6">{items.length ? 'No matches. Try a different search or section.' : 'No achievements yet.'}</p>
                : results.map(item => (
                  <article key={item.id} className="flex flex-wrap items-center gap-4 p-5">
                    <div className="min-w-0 flex-1 basis-64 break-words">
                      <p className="text-xs text-muted-foreground">{[item.date_label, item.organization].filter(Boolean).join(' · ')}</p>
                      <h2 className="my-1 font-semibold">{item.title}</h2>
                      <p className="text-xs text-muted-foreground">{item.categories.map(key => categories[key]).join(' · ')}</p>
                    </div>
                    <div className="text-sm">
                      <p className={item.published ? 'text-primary' : 'text-muted-foreground'}>{item.published ? 'Published' : 'Draft'}</p>
                      <p className="text-xs text-muted-foreground">{positions[item.featured_position ?? 0]} · Order {item.sort_order}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" aria-label={'Edit ' + item.title} onClick={() => setAction({ kind: 'edit', item })}><Edit3 size={16} /></Button>
                      <Button variant="destructive" aria-label={'Delete ' + item.title} onClick={() => setAction({ kind: 'delete', item })}><Trash2 size={16} /></Button>
                    </div>
                  </article>
                ))}
            </Card>
          </>
        )}
      {action && <AchievementDialog action={action} files={files} items={items} nextOrder={nextOrder}
        onClose={() => setAction(null)} onComplete={complete} />}
    </AdminShell>
  );
}

function AchievementDialog({ action, files, items, nextOrder, onClose, onComplete }: {
  action: Action; files: string[]; items: Achievement[]; nextOrder: number;
  onClose: () => void; onComplete: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { item } = action;
  const deleting = action.kind === 'delete';
  const verb = deleting ? 'Delete' : item ? 'Edit' : 'Add';
  const existingFile = item?.certificate_file;
  const occupant = (position: number) => items.find(row =>
    row.id !== item?.id && row.published && row.featured_position === position);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      if (action.kind === 'delete') {
        await deleteAchievement(action.item);
        onComplete('Achievement deleted.');
      } else {
        const fields = readAchievement(new FormData(event.currentTarget));
        const conflict = fields.published && fields.featured_position && occupant(fields.featured_position);
        if (conflict) throw new Error('Move “' + conflict.title + '” to Standard first, or choose another position.');
        await saveAchievement(fields, item);
        onComplete(fields.published ? 'Achievement published.' : 'Draft saved.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your changes.');
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="achievement-editor-title" onCancel={event => {
      event.preventDefault();
      if (!saving) onClose();
    }} className="m-auto max-h-[90dvh] w-[94vw] max-w-2xl rounded-2xl border border-border bg-card text-foreground shadow-2xl backdrop:bg-black/70">
      <form onSubmit={submit}>
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="achievement-editor-title" className="text-xl font-bold">{verb} achievement</h2>
          <Button type="button" variant="ghost" aria-label="Close" disabled={saving} onClick={onClose}><X size={18} /></Button>
        </header>
        {deleting ? (
          <p className="p-5">Delete “{item?.title}” from every section? The document in GitHub will stay in place.</p>
        ) : (
          <fieldset disabled={saving} className="grid min-w-0 gap-4 p-5 text-sm sm:grid-cols-2 [&_label]:min-w-0">
            <label className="sm:col-span-2">Title<Input name="title" defaultValue={item?.title} required /></label>
            <label>Organization (optional)<Input name="organization" defaultValue={item?.organization} /></label>
            <label>Date label<Input name="date_label" placeholder="2026 or Age 16" defaultValue={item?.date_label} required /></label>
            <label className="sm:col-span-2">Description<Textarea name="description" defaultValue={item?.description} required /></label>
            <fieldset className="flex flex-wrap gap-3 sm:col-span-2">
              <legend className="mb-2 font-semibold">Sections · choose one or more</legend>
              {sectionKeys.map(key => (
                <label className="flex items-center gap-2" key={key}>
                  <input type="checkbox" name="categories" value={key} defaultChecked={item?.categories.includes(key)} />
                  {categories[key]}
                </label>
              ))}
            </fieldset>
            <label className="sm:col-span-2">Supporting document (optional)
              <select name="certificate_file" defaultValue={existingFile ?? ''} className={selectStyle}>
                <option value="">No document</option>
                {existingFile && !files.includes(existingFile) && <option value={existingFile}>{existingFile} (missing from this build)</option>}
                {files.map(file => <option value={file} key={file}>{file}</option>)}
              </select>
              <span className="text-xs text-muted-foreground">Choose a public file from the existing certificates folder in GitHub.</span>
            </label>
            <label className="sm:col-span-2">External link (optional)<Input type="url" name="external_url" placeholder="https://" defaultValue={item?.external_url} /></label>
            <label>Featured position
              <select name="featured_position" className={selectStyle} defaultValue={item?.featured_position ?? 0}>
                {positions.map((name, index) => {
                  const used = occupant(index);
                  return <option key={index} value={index}>{name}{used ? ' · ' + used.title : ''}</option>;
                })}
              </select>
            </label>
            <label>Featured label (optional)<Input name="featured_label" placeholder="Robotics" defaultValue={item?.featured_label} /></label>
            <label>Font Awesome icon<Input name="icon" defaultValue={item?.icon ?? 'fa-award'} /></label>
            <label>Sort order<Input type="number" min={0} step={1} required name="sort_order" defaultValue={item?.sort_order ?? nextOrder} /></label>
            <label className="flex items-center gap-2 font-semibold sm:col-span-2">
              <input type="checkbox" name="published" defaultChecked={item?.published ?? false} />Published on portfolio
            </label>
          </fieldset>
        )}
        <footer className="sticky bottom-0 border-t border-border bg-card p-4">
          {error && <p className="mb-3 text-sm text-red-300" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" variant={deleting ? 'destructive' : 'default'} disabled={saving}>
              {saving ? 'Working…' : deleting ? 'Delete' : 'Save'}
            </Button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
