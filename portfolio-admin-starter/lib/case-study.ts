import { isUpload } from './document-key';
import type { Project } from './types';

export type GalleryImage = {
  url: string;
  label?: string;
  caption?: string;
  alt?: string;
};

export type PendingImage = GalleryImage & { file?: File };
export type CaseStudy = {
  introduction: string;
  motivation: string;
  my_role: string;
  built_for: string;
  how_it_works: string;
  gallery: GalleryImage[];
  demo_video_url: string;
  development_challenges: string;
  architecture: string;
  architecture_steps: string[];
  show_architecture: boolean;
  impact: string;
  lessons_learned: string;
  future_improvements: string;
  published: boolean;
  updated_at?: string;
};
export type StudyDraft = Omit<CaseStudy, 'gallery'> & { gallery: PendingImage[] };

export function emptyStudy(): CaseStudy {
  return {
    introduction: '',
    motivation: '',
    my_role: '',
    built_for: '',
    how_it_works: '',
    gallery: [],
    demo_video_url: '',
    development_challenges: '',
    architecture: '',
    architecture_steps: [],
    show_architecture: false,
    impact: '',
    lessons_learned: '',
    future_improvements: '',
    published: false,
  };
}

export function readStudy(row: CaseStudy): CaseStudy {
  // Copy only editable columns. Keep timestamps out of the update payload.
  const fields = emptyStudy();
  for (const key of Object.keys(fields) as (keyof CaseStudy)[]) {
    if (row[key] != null) Object.assign(fields, { [key]: row[key] });
  }
  return { ...fields, updated_at: row.updated_at };
}

export function validMediaUrl(input: string) {
  if (!/^https:\/\/[a-z0-9][a-z0-9.-]*(:\d+)?([/?#][^\s]*)?$/i.test(input)) return false;
  try {
    const u = new URL(input);
    return !u.username && !u.password && !u.pathname.startsWith('/storage/v1/object/sign/');
  } catch {
    return false;
  }
}

// A permanent link to the existing short-lived document redirect. Never persist a signed URL.
const documentBase = 'https://wizadmin.vercel.app/api/documents/';
export function galleryUrl(key: string) {
  if (!isUpload(key) || !key.endsWith('.webp')) throw new Error('Choose an uploaded WebP image.');
  return documentBase + key;
}
export function uploadedKey(url: string) {
  if (!url.startsWith(documentBase)) return null;
  const key = url.slice(documentBase.length);
  return isUpload(key) && key.endsWith('.webp') ? key : null;
}

export function checkStudy(draft: StudyDraft) {
  if (draft.demo_video_url.trim() && !validMediaUrl(draft.demo_video_url.trim()))
    return { tab: 'Media', message: 'Enter a permanent HTTPS video link or leave it empty.' } as const;
  if (draft.gallery.some((image) => !image.file && !validMediaUrl(image.url)))
    return { tab: 'Media', message: 'Use permanent HTTPS links for gallery images.' } as const;
  const hasContent =
    draft.gallery.length > 0 ||
    draft.demo_video_url.trim() ||
    (draft.show_architecture && draft.architecture_steps.some((step) => step.trim())) ||
    [
      draft.introduction,
      draft.motivation,
      draft.my_role,
      draft.built_for,
      draft.how_it_works,
      draft.development_challenges,
      draft.architecture,
      draft.impact,
      draft.lessons_learned,
      draft.future_improvements,
    ].some((value) => value.trim());
  if (draft.published && !hasContent)
    return { tab: 'Story', message: 'Add some text or media before publishing the case study.' } as const;
  return null;
}

export function moveImage<T>(images: T[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= images.length || to >= images.length) return images;
  const copy = images.slice();
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}

export async function resolveStudy(
  draft: StudyDraft,
  upload: (file: File) => Promise<string>,
  uploaded: WeakMap<File, string>,
) {
  const gallery: GalleryImage[] = [];
  for (const { file, ...image } of draft.gallery) {
    if (file) {
      // Keep completed uploads on retry, even when a later upload or database write fails.
      if (!uploaded.has(file)) uploaded.set(file, galleryUrl(await upload(file)));
      image.url = uploaded.get(file)!;
    }
    gallery.push(image);
  }
  const { updated_at: _revision, ...fields } = draft;
  return {
    ...fields,
    gallery,
    demo_video_url: draft.demo_video_url.trim(),
    architecture_steps: draft.architecture_steps.map((s) => s.trim()).filter(Boolean),
  };
}

export type SaveActions = {
  saveCard: (project: Project, exists: boolean) => Promise<Project>;
  saveStudy: (id: string, study: CaseStudy, previous?: CaseStudy) => Promise<CaseStudy>;
  progress: (project: Project) => void;
};

export function sameCard(a: Project, b: Project) {
  return (Object.keys(b) as (keyof Project)[]).every(
    (key) => key === 'study' || key === 'updatedAt' || JSON.stringify(a[key]) === JSON.stringify(b[key]),
  );
}

// The two tables have independent publish switches. Save the child first when
// revealing a hidden parent, and hide the parent first when taking it offline.
export async function saveProjectEdit(
  original: Project | undefined,
  next: Project,
  study: CaseStudy,
  actions: SaveActions,
) {
  const { updated_at: _revision, ...previous } = readStudy(original?.study ?? emptyStudy());
  const changedStudy = JSON.stringify(previous) !== JSON.stringify(study);
  const changedCard = !original || !sameCard(original, next);
  let current: Project = original ?? next;
  let completed = '';
  async function saveCard() {
    if (!changedCard) return;
    const card = await actions.saveCard({ ...next, updatedAt: original?.updatedAt }, !!original);
    current = { ...card, study: current.study };
    actions.progress(current);
    completed = 'Project card';
  }
  async function saveDetails() {
    if (!changedStudy) return;
    const saved = await actions.saveStudy(next.id, study, original?.study);
    current = { ...current, study: saved };
    actions.progress(current);
    completed = 'Case study';
  }
  try {
    if (original && !original.published && next.published) {
      await saveDetails();
      await saveCard();
    } else {
      await saveCard();
      await saveDetails();
    }
    return current;
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Check your connection and try again.';
    if (completed)
      throw new Error(
        completed +
          ' saved. ' +
          (completed === 'Project card' ? 'Case study' : 'Project card') +
          ' was not saved. ' +
          detail,
      );
    throw new Error(detail);
  }
}
