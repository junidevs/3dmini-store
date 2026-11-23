'use client';

import { toast } from '@3dmini/ui';
import { Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { problemMessagePl } from '../lib/action-state';

const ACCEPT: Record<string, string> = {
  poster: 'image/jpeg,image/png,image/webp,image/avif',
  image: 'image/jpeg,image/png,image/webp,image/avif',
  glb: '.glb,model/gltf-binary',
};

/** Drag & drop / picker upload to /api/upload/:productId (validated and re-encoded by the api). */
export function MediaUploader({ productId }: { productId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<'poster' | 'image' | 'glb'>('image');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function upload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const detected = file.name.toLowerCase().endsWith('.glb')
      ? 'glb'
      : kind === 'glb'
        ? 'image'
        : kind;
    setBusy(true);
    const pending = toast.loading(`Wysyłanie: ${file.name}…`);
    const body = new FormData();
    body.append('kind', detected);
    body.append('file', file);
    try {
      const res = await fetch(`/api/upload/${productId}`, { method: 'POST', body });
      if (res.ok) {
        toast.success(`Dodano: ${file.name}`, { id: pending });
        router.refresh();
      } else {
        const problem = (await res.json().catch(() => ({}))) as { detail?: string };
        toast.error(`Nie dodano: ${file.name}`, {
          id: pending,
          description: problemMessagePl(res.status, problem.detail),
        });
      }
    } catch {
      toast.error(`Nie dodano: ${file.name}`, {
        id: pending,
        description: 'Brak połączenia z serwerem panelu.',
      });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rodzaj pliku">
        {(
          [
            ['poster', 'Zdjęcie główne'],
            ['image', 'Zdjęcie galerii'],
            ['glb', 'Model 3D (.glb)'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => {
              setKind(value);
            }}
            className={`rounded-pill border px-3 py-1.5 text-xs ${kind === value ? 'border-ink bg-ink text-bg' : 'border-line text-ink-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => {
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void upload(e.dataTransfer.files);
        }}
        className={`grid cursor-pointer place-items-center gap-2 rounded-md border border-dashed p-8 text-center text-sm transition-colors ${
          dragging ? 'border-ink bg-tile' : 'border-line'
        }`}
      >
        <Upload size={20} aria-hidden className="text-ink-muted" />
        <span>{busy ? 'Wysyłanie…' : 'Upuść plik lub kliknij, aby wybrać'}</span>
        <span className="text-ink-muted text-xs">
          Zdjęcia JPG/PNG/WebP/AVIF (konwersja do WebP, max 2400 px). Modele GLB (glTF 2.0) do 25
          MB, metry, oś Y w górę.
        </span>
        <input
          ref={input}
          type="file"
          className="sr-only"
          accept={ACCEPT[kind]}
          disabled={busy}
          onChange={(e) => void upload(e.target.files)}
        />
      </label>
    </div>
  );
}
