'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Link2, Trash2 } from 'lucide-react';
import { galleryUrl, moveImage, uploadedKey, validMediaUrl, type PendingImage } from '../../lib/case-study';
import { DOCUMENT_BUCKET, documentLabel, isUpload } from '../../lib/document-key';
import { documentInventory, MAX_BYTES } from '../../lib/document-upload';
import { isSupabaseConfigured, supabase } from '../../lib/supabase-client';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

function Thumbnail({ image }: { image: PendingImage }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const { url, file } = image;
  useEffect(() => {
    let active = true;
    setSrc('');
    setFailed(false);
    if (file) {
      const object = URL.createObjectURL(file);
      setSrc(object);
      return () => URL.revokeObjectURL(object);
    }
    const key = uploadedKey(url);
    if (!key) {
      if (validMediaUrl(url)) setSrc(url);
      else setFailed(true);
      return;
    }
    // Draft objects cannot be read by the anonymous redirect.
    supabase.storage
      .from(DOCUMENT_BUCKET)
      .createSignedUrl(key, 600)
      .then(({ data }) => {
        if (!active) return;
        if (data?.signedUrl) setSrc(data.signedUrl);
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [url, file]);

  return (
    <div className="grid aspect-video w-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-background text-center text-xs text-muted-foreground sm:w-32">
      {failed ? (
        'No preview'
      ) : src ? (
        <img
          loading="lazy"
          className="h-full w-full object-contain"
          src={src}
          alt={image.alt ?? ''}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        'Loading…'
      )}
    </div>
  );
}

const sources = ['Link', 'Upload', 'Select existing'] as const;

export function StudyGallery({
  images,
  onChange,
  link,
  onLink,
}: {
  images: PendingImage[];
  onChange: (images: PendingImage[]) => void;
  link: string;
  onLink: (link: string) => void;
}) {
  const [mode, setMode] = useState<(typeof sources)[number]>('Link');
  const [files, setFiles] = useState<string[] | null>();
  const [warning, setWarning] = useState('');
  useEffect(() => {
    if (mode !== 'Select existing' || !isSupabaseConfigured) return;
    let active = true;
    documentInventory(true)
      .then((data) => {
        if (active) setFiles(data.files.filter((key) => isUpload(key) && key.endsWith('.webp')));
      })
      .catch(() => {
        if (active) setFiles(null);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  function add(url: string) {
    url = url.trim();
    if (!validMediaUrl(url)) return setWarning('Use a permanent HTTPS image link.');
    if (images.some((image) => image.url === url)) return setWarning('That image is already in the gallery.');
    onChange([...images, { url }]);
    setWarning('');
    onLink('');
  }
  function chooseFiles(selected: File[]) {
    if (selected.some((f) => !/\.(jpe?g|png|webp)$/i.test(f.name) || !f.size || f.size > MAX_BYTES))
      return setWarning('Choose JPG, PNG or WebP files up to 5 MB each.');
    setWarning('');
    onChange([...images, ...selected.map((file) => ({ file, url: 'pending-' + crypto.randomUUID() }))]);
  }

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-bold">Project gallery</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          The first image is the case study cover. Removing an image here keeps the original file.
        </p>
      </div>
      <div className="space-y-3 rounded-2xl border border-border bg-secondary/30 p-3">
        <div role="group" aria-label="Add an image" className="flex rounded-xl bg-background/70 p-1">
          {sources.map((source) => (
            <button
              key={source}
              type="button"
              aria-pressed={mode === source}
              disabled={source !== 'Link' && !isSupabaseConfigured}
              onClick={() => {
                if (link.trim() && source !== 'Link') {
                  setWarning('Add or clear the image link first.');
                  return;
                }
                setMode(source);
                setWarning('');
              }}
              className="grow rounded-lg px-2 py-2 text-xs font-semibold aria-pressed:bg-primary/15 aria-pressed:text-primary disabled:opacity-50 sm:text-sm"
            >
              {source}
            </button>
          ))}
        </div>
        {mode === 'Link' && (
          <div className="flex items-center gap-2">
            <Input
              type="url"
              placeholder="https://…"
              aria-label="Image link"
              className="min-w-0"
              value={link}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  add(link);
                }
              }}
              onChange={(event) => {
                onLink(event.target.value);
                setWarning('');
              }}
            />
            <Button type="button" variant="outline" onClick={() => add(link)}>
              <Link2 size={16} className="mr-1" /> Add
            </Button>
          </div>
        )}
        {mode === 'Upload' && (
          <>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 p-4 text-sm font-semibold text-primary focus-within:ring-2">
              <ImagePlus size={18} /> Choose images
              <input
                className="sr-only"
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp"
                onChange={(event) => {
                  chooseFiles(Array.from(event.target.files ?? []));
                  event.target.value = '';
                }}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              JPG, PNG or WebP, up to 5 MB each. Files are optimized as WebP and uploaded when you save.
            </p>
          </>
        )}
        {mode === 'Select existing' && (
          <select
            aria-label="Select an uploaded image"
            value=""
            className="h-11 w-full min-w-0 truncate rounded-xl bg-secondary px-3 text-sm"
            onChange={(event) => {
              if (event.target.value) add(galleryUrl(event.target.value));
            }}
          >
            <option value="">
              {files === null
                ? 'Uploads unavailable. Try a link.'
                : !files
                  ? 'Loading images…'
                  : files.length
                    ? 'Choose a WebP upload'
                    : 'No uploaded images yet'}
            </option>
            {files?.map((key) => (
              <option key={key} value={key}>
                {documentLabel(key)}
              </option>
            ))}
          </select>
        )}
        {warning && (
          <p role="alert" className="text-sm text-red-300">
            {warning}
          </p>
        )}
      </div>
      <ol className="space-y-3" aria-label="Gallery order">
        {images.map((image, index) => {
          const edit = (patch: Partial<PendingImage>) =>
            onChange(images.map((item, i) => (i === index ? { ...image, ...patch } : item)));
          const key = uploadedKey(image.url);
          return (
            <li key={image.url + index} className="space-y-3 rounded-2xl border border-border p-3">
              <div className="flex items-center gap-2">
                <Thumbnail image={image} />
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-bold text-primary">
                    {index === 0 ? 'Cover' : 'Image ' + (index + 1)}
                  </span>
                  <p className="truncate text-xs text-muted-foreground" title={image.file?.name || image.url}>
                    {image.file?.name || (key ? documentLabel(key) : image.url)}
                  </p>
                </div>
                <div className="flex">
                  <Button
                    type="button"
                    className="w-8 px-0"
                    variant="ghost"
                    disabled={!index}
                    aria-label={'Move image ' + (index + 1) + ' up'}
                    onClick={() => onChange(moveImage(images, index, index - 1))}
                  >
                    <ArrowUp size={16} />
                  </Button>
                  <Button
                    type="button"
                    className="w-8 px-0"
                    variant="ghost"
                    disabled={index + 1 === images.length}
                    aria-label={'Move image ' + (index + 1) + ' down'}
                    onClick={() => onChange(moveImage(images, index, index + 1))}
                  >
                    <ArrowDown size={16} />
                  </Button>
                  <Button
                    type="button"
                    className="w-8 px-0 text-red-300"
                    variant="ghost"
                    aria-label={'Remove image ' + (index + 1)}
                    onClick={() => onChange(images.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
              <div className="grid gap-2 text-sm font-semibold sm:grid-cols-2">
                <label>
                  Short label
                  <Input
                    className="mt-1 font-normal"
                    value={image.label ?? ''}
                    onChange={(e) => edit({ label: e.target.value })}
                  />
                </label>
                <label>
                  Alt text
                  <Input
                    className="mt-1 font-normal"
                    value={image.alt ?? ''}
                    onChange={(e) => edit({ alt: e.target.value })}
                  />
                </label>
                <label className="sm:col-span-2">
                  Caption
                  <Input
                    className="mt-1 font-normal"
                    value={image.caption ?? ''}
                    onChange={(e) => edit({ caption: e.target.value })}
                  />
                </label>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
