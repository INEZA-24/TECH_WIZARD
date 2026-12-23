'use client';

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { checkStudy, emptyStudy, resolveStudy, saveProjectEdit, type StudyDraft } from '../../lib/case-study';
import { saveCaseStudy, saveContent } from '../../lib/content-service';
import { uploadDocument } from '../../lib/document-upload';
import { isSupabaseConfigured } from '../../lib/supabase-client';
import type { Project } from '../../lib/types';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { StudyGallery } from './study-gallery';

const tabs = ['Overview', 'Story', 'Media', 'Development', 'Impact'] as const;
type Tab = (typeof tabs)[number];
type Props = {
  project: Project;
  original?: Project;
  children: ReactNode;
  validate: (form: FormData) => Project | null;
  onProgress: (item: Project) => void;
  onSaved: (item: Project) => void;
  onClose: () => void;
};

export function ProjectEditor({
  project,
  original,
  children,
  validate,
  onProgress,
  onSaved,
  onClose,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const uploaded = useRef(new WeakMap<File, string>());
  const [tab, setTab] = useState<Tab>('Overview');
  const [study, setStudy] = useState<StudyDraft>(() => project.study ?? emptyStudy());
  const [cardPublished, setCardPublished] = useState(project.published);
  const [link, setLink] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dirty = useRef(false);

  useEffect(() => {
    const node = modal.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    node.showModal();
    return () => {
      node.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  function close() {
    if (!saving && (!dirty.current || window.confirm('Discard unsaved changes?'))) onClose();
  }
  function go(name: Tab) {
    setTab(name);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function edit(patch: Partial<StudyDraft>) {
    dirty.current = true;
    setStudy((current) => ({ ...current, ...patch }));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError('');
    const card = validate(new FormData(event.currentTarget));
    if (!card) {
      go('Overview');
      setError('Check the highlighted project fields.');
      requestAnimationFrame(() =>
        modal.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    const issue = checkStudy(study);
    if (issue) {
      go(issue.tab);
      setError(issue.message);
      return;
    }
    if (link.trim()) {
      go('Media');
      setError('Choose Add to include the image link, or clear the link before saving.');
      return;
    }
    setSaving(true);
    try {
      const draft = await resolveStudy(study, uploadDocument, uploaded.current);
      const saved = await saveProjectEdit(original, card, draft, {
        saveCard: async (next, exists) =>
          isSupabaseConfigured ? saveContent('projects', next, exists) : next,
        saveStudy: async (id, fields, previous) =>
          isSupabaseConfigured ? saveCaseStudy(id, fields, previous) : fields,
        progress: onProgress,
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saving failed. Please retry.');
    } finally {
      setSaving(false);
    }
  }

  function area(
    name:
      | 'introduction'
      | 'motivation'
      | 'how_it_works'
      | 'development_challenges'
      | 'architecture'
      | 'impact'
      | 'lessons_learned'
      | 'future_improvements',
    label: string,
    hint?: string,
  ) {
    return (
      <label className="block text-sm font-semibold">
        {label}
        <Textarea
          className="mt-2 min-h-24 font-normal"
          rows={3}
          value={study[name]}
          placeholder={hint}
          onChange={(event) => edit({ [name]: event.target.value })}
        />
      </label>
    );
  }
  return (
    <dialog
      ref={modal}
      aria-labelledby="project-heading"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className="m-auto h-[100dvh] max-h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm sm:h-[min(88dvh,780px)] sm:max-w-3xl sm:rounded-3xl sm:border sm:border-border"
    >
      <form
        className="flex h-full flex-col"
        onSubmit={submit}
        noValidate
        onChange={(event) => {
          dirty.current = true;
          const field = event.target;
          if (field instanceof HTMLInputElement && field.name === 'published')
            setCardPublished(field.checked);
        }}
      >
        <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-5 sm:px-6">
          <div className="min-w-0">
            <h2 id="project-heading" className="text-2xl font-black">
              {project.title ? 'Edit project' : 'Add project'}
            </h2>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {project.title || 'New project'} · {isSupabaseConfigured ? 'Supabase' : 'Local preview'}
            </p>
          </div>
          <Button aria-label="Close editor" type="button" variant="ghost" disabled={saving} onClick={close}>
            <X size={18} />
          </Button>
        </div>
        <div
          role="group"
          aria-label="Project sections"
          className="flex shrink-0 justify-between overflow-x-auto border-b border-border px-1 sm:justify-start sm:px-4"
        >
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === tab}
              aria-controls={'panel-' + name}
              className="border-b-2 border-transparent px-1.5 py-3 text-xs font-semibold text-muted-foreground transition hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary min-[380px]:text-[13px] sm:px-4 sm:text-sm"
              onClick={() => go(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <fieldset disabled={saving} className="min-w-0">
            <div id="panel-Overview" hidden={tab !== 'Overview'}>
              <div className="grid gap-4 sm:grid-cols-2">{children}</div>
            </div>
            <div id="panel-Story" hidden={tab !== 'Story'} className="space-y-4">
              {area('introduction', 'Project introduction', 'Give visitors a quick summary of the project.')}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold">
                  My role
                  <Input
                    className="mt-2 font-normal"
                    value={study.my_role}
                    onChange={(event) => edit({ my_role: event.target.value })}
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Built for
                  <Input
                    className="mt-2 font-normal"
                    value={study.built_for}
                    onChange={(event) => edit({ built_for: event.target.value })}
                  />
                </label>
              </div>
              {area('motivation', 'Why I built it')}
              {area('how_it_works', 'How it works')}
            </div>
            <div id="panel-Media" hidden={tab !== 'Media'} className="space-y-5">
              <label className="block text-sm font-semibold">
                Demo video link (optional)
                <Input
                  type="url"
                  className="mt-2 font-normal"
                  value={study.demo_video_url}
                  placeholder="https://youtu.be/…"
                  onChange={(event) => edit({ demo_video_url: event.target.value })}
                />
              </label>
              <StudyGallery
                images={study.gallery}
                onChange={(gallery) => edit({ gallery })}
                link={link}
                onLink={setLink}
              />
            </div>
            <div id="panel-Development" hidden={tab !== 'Development'} className="space-y-4">
              {area(
                'development_challenges',
                'Behind the build',
                'What was difficult, and how did you solve it?',
              )}
              {area('architecture', 'Under the hood', 'Explain how the parts of your system work together.')}
              <label className="flex items-center gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-primary"
                  checked={study.show_architecture}
                  onChange={(event) => edit({ show_architecture: event.target.checked })}
                />{' '}
                Show architecture diagram
              </label>
              <label className="block text-sm font-semibold">
                Diagram steps, one per line
                <Textarea
                  className="mt-2 font-normal"
                  value={study.architecture_steps.join('\n')}
                  onChange={(event) => edit({ architecture_steps: event.target.value.split('\n') })}
                />
              </label>
            </div>
            <div id="panel-Impact" hidden={tab !== 'Impact'} className="space-y-4">
              {area('impact', 'What the project makes possible')}
              {area('lessons_learned', 'What I learned')}
              {area('future_improvements', 'What’s next')}
            </div>
          </fieldset>
        </div>
        <div className="shrink-0 border-t border-border bg-card px-4 py-3 sm:px-6">
          {error && (
            <p className="mb-2 text-sm text-red-300" role="alert">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  role="switch"
                  className="peer sr-only"
                  checked={study.published}
                  disabled={saving}
                  onChange={(event) => edit({ published: event.target.checked })}
                />
                <span className="h-5 w-9 rounded-full bg-muted-foreground/50 p-0.5 after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-4 peer-checked:after:bg-background peer-focus-visible:ring-2" />
                Publish case study
              </label>
              <p className="mt-1 text-xs text-muted-foreground">
                {!isSupabaseConfigured
                  ? 'Changes stay in this local preview.'
                  : !study.published
                    ? 'Case study stays private.'
                    : cardPublished
                      ? 'Public through the API after saving.'
                      : 'Hidden until the project is published.'}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={close} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </dialog>
  );
}
