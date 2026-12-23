'use client';

import { ProjectEditor } from './project-editor';
import { DocumentPicker, type DocumentHandle } from './document-picker';
import { FormEvent, useRef, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { AdminShell } from './admin-shell';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import type { CertificateAsset } from '../../lib/certificate-assets';
import type { Certificate, Project } from '../../lib/types';
import { deleteContent, listContent, saveContent } from '../../lib/content-service';
import { isSupabaseConfigured } from '../../lib/supabase-client';
import { useAuth } from './auth-provider';

type Mode = 'projects' | 'certificates';
type Item = Project | Certificate;
type Toast = { type: 'success' | 'error'; message: string } | null;
type FormErrors = Record<string, string>;
const emptyProject: Project = {
  id: '',
  slug: '',
  title: '',
  description: '',
  image: '',
  tags: [],
  github: '',
  demo: '',
  icon: 'fa-code',
  featured: false,
  published: true,
  sortOrder: 0,
};
const emptyCertificate: Certificate = {
  id: '',
  slug: '',
  title: '',
  issuer: '',
  issuedAt: '',
  issuedAtLabel: '',
  description: '',
  skills: [],
  certificateFile: '',
  icon: 'fa-certificate',
  published: true,
  sortOrder: 0,
};

export function ContentManager({
  mode,
  initialItems,
  certificateAssets = [],
}: {
  mode: Mode;
  initialItems: Item[];
  certificateAssets?: CertificateAsset[];
}) {
  const { isAuthenticated } = useAuth();
  const picker = useRef<DocumentHandle>(null);
  const [items, setItems] = useState<Item[]>(isSupabaseConfigured ? [] : initialItems);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Item | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [toast, setToast] = useState<Toast>(null);
  const [isLoadingContent, setIsLoadingContent] = useState(isSupabaseConfigured);
  const [isSaving, setIsSaving] = useState(false);
  const isProjects = mode === 'projects';
  const title = isProjects ? 'Projects' : 'Certificates';
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((item) => JSON.stringify(item).toLowerCase().includes(q)) : items;
  }, [items, query]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  useEffect(() => {
    if (!isSupabaseConfigured || !isAuthenticated) {
      setIsLoadingContent(false);
      return;
    }
    let active = true;
    setIsLoadingContent(true);
    listContent(mode)
      .then((loaded) => {
        if (active) setItems(loaded);
      })
      .catch((error) => {
        console.error(error);
        if (active)
          setToast({ type: 'error', message: `Could not load ${title.toLowerCase()} from Supabase.` });
      })
      .finally(() => {
        if (active) setIsLoadingContent(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, mode, title]);
  function addNew() {
    setErrors({});
    setEditing({
      ...(isProjects ? emptyProject : emptyCertificate),
      id: crypto.randomUUID(),
      sortOrder: items.length + 1,
    } as Item);
  }
  async function confirmDelete() {
    if (!deleteTarget) return;
    setIsSaving(true);
    try {
      if (isSupabaseConfigured) await deleteContent(mode, deleteTarget.id);
      setItems((current) => current.filter((item) => item.id !== deleteTarget.id));
      setToast({ type: 'success', message: `${getItemTitle(deleteTarget)} deleted.` });
      setDeleteTarget(null);
    } catch (error) {
      console.error(error);
      setToast({ type: 'error', message: `Could not delete ${getItemTitle(deleteTarget)}.` });
    } finally {
      setIsSaving(false);
    }
  }
  async function submitCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !('certificateFile' in editing) || isSaving) return;
    const form = new FormData(event.currentTarget);
    const next = buildCertificate(editing, form);
    const validation = validateItem(next, isProjects, items);
    if (Object.keys(validation).length) {
      setErrors(validation);
      setToast({ type: 'error', message: 'Please fix the highlighted fields.' });
      return;
    }
    const exists = items.some((item) => item.id === next.id);
    setIsSaving(true);
    setErrors({});
    try {
      next.certificateFile = await picker.current!.resolve();
      const saved = isSupabaseConfigured ? await saveContent('certificates', next, exists) : next;
      setItems((current) =>
        exists ? current.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...current],
      );
      setEditing(null);
      setErrors({});
      setToast({
        type: 'success',
        message: `${getItemTitle(saved)} ${exists ? 'updated' : 'created'} ${isSupabaseConfigured ? 'in Supabase' : 'locally'}.`,
      });
    } catch (error) {
      console.error(error);
      const message =
        !isProjects && error instanceof Error
          ? error.message
          : 'Could not save this entry. Check your connection and try again.';
      setErrors({ submit: message });
      setToast({ type: 'error', message });
    } finally {
      setIsSaving(false);
    }
  }
  return (
    <AdminShell>
      <ContentHeader
        title={title}
        isProjects={isProjects}
        onAdd={addNew}
        isConnected={isSupabaseConfigured}
      />
      {toast && <ToastMessage toast={toast} />}{' '}
      {isLoadingContent && (
        <Card className="mb-5 text-sm text-muted-foreground">
          Loading {title.toLowerCase()} from Supabase...
        </Card>
      )}
      <Card className="mb-5">
        <div className="relative">
          <Search className="absolute left-3 top-3 text-muted-foreground" size={18} />
          <Input
            className="pl-10"
            placeholder={`Search ${title.toLowerCase()}...`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </Card>
      <ContentTable
        items={filtered}
        title={title}
        onEdit={(item) => {
          setErrors({});
          setEditing(item);
        }}
        onDelete={setDeleteTarget}
      />
      {editing && 'tags' in editing && (
        <ProjectEditor
          key={editing.id}
          project={editing}
          original={items.find((item) => item.id === editing.id) as Project | undefined}
          validate={(form) => {
            const card = buildProject(editing, form);
            const issues = validateItem(card, true, items);
            setErrors(issues);
            return Object.keys(issues).length ? null : card;
          }}
          onProgress={(saved) =>
            setItems((current) =>
              current.some((item) => item.id === saved.id)
                ? current.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...current],
            )
          }
          onSaved={(saved) => {
            setEditing(null);
            setErrors({});
            setToast({
              type: 'success',
              message: saved.title + ' saved ' + (isSupabaseConfigured ? 'in Supabase.' : 'locally.'),
            });
          }}
          onClose={() => {
            setEditing(null);
            setErrors({});
          }}
        >
          <ProjectFields item={editing} errors={errors} />
        </ProjectEditor>
      )}
      {editing && 'certificateFile' in editing && (
        <CertificateDialog
          picker={picker}
          item={editing}
          certificateAssets={certificateAssets}
          errors={errors}
          onClose={() => {
            setEditing(null);
            setErrors({});
          }}
          onSubmit={submitCertificate}
          isSaving={isSaving}
        />
      )}{' '}
      {deleteTarget && (
        <DeleteDialog
          item={deleteTarget}
          isSaving={isSaving}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        />
      )}
    </AdminShell>
  );
}
function ContentHeader({
  title,
  isProjects,
  isConnected,
  onAdd,
}: {
  title: string;
  isProjects: boolean;
  isConnected: boolean;
  onAdd: () => void;
}) {
  return (
    <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
      <div>
        <p className="text-sm font-bold uppercase tracking-[0.25em] text-primary">Manage</p>
        <h1 className="mt-2 text-4xl font-black">{title}</h1>
        <p className="mt-2 text-muted-foreground">
          {isConnected
            ? 'Connected to Supabase. Changes are saved to your database.'
            : 'Supabase is not configured. Using local demo data only.'}
        </p>
      </div>
      <Button onClick={onAdd}>
        <Plus className="mr-2" size={18} />
        Add {isProjects ? 'Project' : 'Certificate'}
      </Button>
    </div>
  );
}
function ToastMessage({ toast }: { toast: NonNullable<Toast> }) {
  const Icon = toast.type === 'success' ? CheckCircle2 : AlertTriangle;
  return (
    <div
      className={`mb-5 flex items-center gap-3 rounded-2xl border p-4 text-sm font-semibold ${toast.type === 'success' ? 'border-primary/30 bg-primary/10 text-primary' : 'border-destructive/30 bg-destructive/10 text-destructive'}`}
    >
      <Icon size={18} />
      {toast.message}
    </div>
  );
}
function ContentTable({
  items,
  title,
  onEdit,
  onDelete,
}: {
  items: Item[];
  title: string;
  onEdit: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
            <tr>
              <th className="px-5 py-4">Title</th>
              <th className="px-5 py-4">Description</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Sort</th>
              <th className="px-5 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-border/70 last:border-b-0">
                <td className="px-5 py-4 font-semibold">
                  {getItemTitle(item)}
                  <p className="mt-1 text-xs text-muted-foreground">/{item.slug}</p>
                  {'featured' in item && item.featured && (
                    <p className="mt-1 text-xs font-bold text-primary">Featured</p>
                  )}
                </td>
                <td className="max-w-md px-5 py-4 text-muted-foreground">
                  {item.description}
                  <p className="mt-2 text-xs">
                    {'tags' in item ? item.tags.join(', ') : item.skills.join(', ')}
                  </p>
                </td>
                <td className="px-5 py-4">
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                    {item.published ? 'Published' : 'Draft'}
                  </span>
                  {'tags' in item && item.study && (
                    <p className="mt-2 whitespace-nowrap text-xs text-muted-foreground">
                      {item.study.published
                        ? item.published
                          ? 'Case study published'
                          : 'Case study hidden'
                        : 'Case study draft'}
                    </p>
                  )}
                </td>
                <td className="px-5 py-4 text-muted-foreground">{item.sortOrder}</td>
                <td className="px-5 py-4">
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      onClick={() => onEdit(item)}
                      aria-label={`Edit ${getItemTitle(item)}`}
                    >
                      <Edit3 size={16} />
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => onDelete(item)}
                      aria-label={`Delete ${getItemTitle(item)}`}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length === 0 && (
        <div className="p-8 text-center text-muted-foreground">
          No {title.toLowerCase()} found. Try another search or add new content.
        </div>
      )}
    </Card>
  );
}
function CertificateDialog({
  picker,
  item,
  certificateAssets,
  errors,
  onClose,
  onSubmit,
  isSaving,
}: {
  picker: React.Ref<DocumentHandle>;
  item: Certificate;
  certificateAssets: CertificateAsset[];
  errors: FormErrors;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  isSaving: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="content-editor-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border bg-card p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="content-editor-title" className="text-2xl font-black">
              Edit Certificate
            </h2>
            <p className="text-sm text-muted-foreground">
              Keep portfolio content clean, complete, and synced with Supabase.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close editor"
          >
            <X size={18} />
          </Button>
        </div>
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <fieldset className="min-w-0 space-y-4" disabled={isSaving}>
            <CertificateFields
              picker={picker}
              item={item}
              certificateAssets={certificateAssets}
              errors={errors}
            />
          </fieldset>
          {errors.submit && (
            <p className="text-sm text-red-300" role="alert">
              {errors.submit}
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
function DeleteDialog({
  item,
  isSaving,
  onCancel,
  onConfirm,
}: {
  item: Item;
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
    >
      <Card className="w-full max-w-md">
        <h2 className="text-2xl font-black">Delete {getItemTitle(item)}?</h2>
        <p className="mt-3 text-sm text-muted-foreground">
          This permanently removes the item from Supabase when the admin app is connected.
          {'tags' in item && item.study ? ' Its linked case study will also be deleted.' : ''}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={onCancel} disabled={isSaving}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={isSaving}>
            {isSaving ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
function ProjectFields({ item, errors }: { item: Project; errors: FormErrors }) {
  return (
    <>
      <Field name="title" label="Title" defaultValue={item.title} error={errors.title} />
      <Field name="slug" label="Slug" defaultValue={item.slug} error={errors.slug} />
      <div className="sm:col-span-2">
        <Area
          name="description"
          label="Card description"
          defaultValue={item.description}
          error={errors.description}
        />
      </div>
      <Field name="image" label="Cover Image URL" defaultValue={item.image} error={errors.image} />
      <Field name="tags" label="Tags" defaultValue={item.tags.join(', ')} error={errors.tags} />
      <Field
        name="github"
        label="GitHub URL"
        defaultValue={item.github}
        error={errors.github}
        required={false}
      />
      <Field name="demo" label="Demo URL" defaultValue={item.demo} error={errors.demo} required={false} />
      <Field name="icon" label="Icon" defaultValue={item.icon} error={errors.icon} />
      <Field
        name="sortOrder"
        label="Sort Order"
        type="number"
        defaultValue={item.sortOrder}
        error={errors.sortOrder}
      />
      <Check name="featured" label="Featured project" defaultChecked={item.featured} />
      <Check name="published" label="Publish project card" defaultChecked={item.published} />
    </>
  );
}
function CertificateFields({
  picker,
  item,
  certificateAssets,
  errors,
}: {
  picker: React.Ref<DocumentHandle>;
  item: Certificate;
  certificateAssets: CertificateAsset[];
  errors: FormErrors;
}) {
  return (
    <>
      <Field name="title" label="Title" defaultValue={item.title} error={errors.title} />
      <Field name="slug" label="Slug" defaultValue={item.slug} error={errors.slug} />
      <Field name="issuer" label="Issuer" defaultValue={item.issuer} error={errors.issuer} />
      <Field
        name="issuedAt"
        label="Issue Date"
        type="date"
        defaultValue={item.issuedAt}
        error={errors.issuedAt}
      />
      <Field
        name="issuedAtLabel"
        label="Issue Label"
        defaultValue={item.issuedAtLabel}
        error={errors.issuedAtLabel}
      />
      <Area
        name="description"
        label="Description"
        defaultValue={item.description}
        error={errors.description}
      />
      <Field name="skills" label="Skills" defaultValue={item.skills.join(', ')} error={errors.skills} />
      <DocumentPicker
        ref={picker}
        files={certificateAssets.map((asset) => asset.assetKey)}
        current={item.certificateFile}
      />
      <Field
        name="sortOrder"
        label="Sort Order"
        type="number"
        defaultValue={item.sortOrder}
        error={errors.sortOrder}
      />
      <Check name="published" label="Published" defaultChecked={item.published} />
    </>
  );
}
function Field({
  label,
  error,
  required = true,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      <Input className="mt-2" aria-invalid={Boolean(error)} required={required} {...props} />
      {error && <span className="mt-1 block text-xs text-destructive">{error}</span>}
    </label>
  );
}
function Area({
  label,
  error,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string }) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      <Textarea className="mt-2" aria-invalid={Boolean(error)} required {...props} />
      {error && <span className="mt-1 block text-xs text-destructive">{error}</span>}
    </label>
  );
}
function Check({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex items-center justify-between rounded-xl border border-border bg-secondary/40 p-3 text-sm font-semibold">
      {label}
      <input type="checkbox" className="h-5 w-5 accent-cyanide" {...props} />
    </label>
  );
}
function buildProject(editing: Project, form: FormData): Project {
  return {
    id: editing.id,
    slug: text(form, 'slug'),
    title: text(form, 'title'),
    description: text(form, 'description'),
    image: text(form, 'image'),
    tags: list(form, 'tags'),
    github: text(form, 'github'),
    demo: text(form, 'demo'),
    icon: text(form, 'icon') || 'fa-code',
    featured: form.get('featured') === 'on',
    published: form.get('published') === 'on',
    sortOrder: number(form, 'sortOrder'),
  };
}
function buildCertificate(editing: Certificate, form: FormData): Certificate {
  return {
    id: editing.id,
    slug: text(form, 'slug'),
    title: text(form, 'title'),
    issuer: text(form, 'issuer'),
    issuedAt: text(form, 'issuedAt'),
    issuedAtLabel: text(form, 'issuedAtLabel'),
    description: text(form, 'description'),
    skills: list(form, 'skills'),
    certificateFile: text(form, 'certificateFile'),
    icon: text(form, 'icon') || 'fa-certificate',
    published: form.get('published') === 'on',
    sortOrder: number(form, 'sortOrder'),
  };
}
function validateItem(item: Item, isProjects: boolean, existing: Item[]) {
  const errors: FormErrors = {};
  if (!item.title.trim()) errors.title = 'Title is required.';
  if (!item.slug.trim()) errors.slug = 'Slug is required.';
  if (item.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug))
    errors.slug = 'Use lowercase letters, numbers, and hyphens.';
  if (existing.some((current) => current.id !== item.id && current.slug === item.slug))
    errors.slug = 'This slug is already used.';
  if (!item.description.trim()) errors.description = 'Description is required.';
  if (isProjects && 'image' in item && !item.image.trim()) errors.image = 'Cover image URL is required.';
  if (item.sortOrder < 0) errors.sortOrder = 'Sort order cannot be negative.';
  if (isProjects && 'tags' in item && item.tags.length === 0) errors.tags = 'Add at least one tag.';
  if (!isProjects && 'skills' in item && item.skills.length === 0) errors.skills = 'Add at least one skill.';
  if (!isProjects && 'issuer' in item && !item.issuer.trim()) errors.issuer = 'Issuer is required.';
  if (!isProjects && 'issuedAt' in item && !item.issuedAt) errors.issuedAt = 'Issue date is required.';
  if (!isProjects && 'issuedAtLabel' in item && !item.issuedAtLabel.trim())
    errors.issuedAtLabel = 'Issue label is required.';
  if ('github' in item && item.github && !isValidUrl(item.github)) errors.github = 'Enter a valid URL.';
  if ('demo' in item && item.demo && !isValidUrl(item.demo)) errors.demo = 'Enter a valid URL.';
  if ('image' in item && item.image && !isValidUrl(item.image)) errors.image = 'Enter a valid URL.';
  return errors;
}
function getItemTitle(item: Item) {
  return item.title;
}
function text(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim();
}
function list(form: FormData, key: string) {
  return text(form, key)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
function number(form: FormData, key: string) {
  return Number(form.get(key) || 0);
}
function isValidUrl(value: string) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}
