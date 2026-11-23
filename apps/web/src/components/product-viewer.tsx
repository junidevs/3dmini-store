'use client';

import type { ModelViewerProps } from '@3dmini/three';
import dynamic from 'next/dynamic';
import { useState } from 'react';

/** 3D chunk loads only after the visitor asks for it (outside the 170 kB route budget). */
const ModelViewer = dynamic(() => import('@3dmini/three/viewer').then((m) => m.ModelViewer), {
  ssr: false,
  loading: () => <div className="bg-tile aspect-[4/5] w-full rounded-lg" />,
});

/**
 * Server-rendered poster (the LCP element, fetchpriority=high) with a "View in 3D" button;
 * the three.js viewer is downloaded and mounted only on click (ADR-0012 tier 0 -> 2/3).
 */
export function ProductViewer(props: ModelViewerProps) {
  const [active, setActive] = useState(false);
  if (active) return <ModelViewer {...props} autoLoad />;
  return (
    <figure className="bg-tile relative overflow-hidden rounded-lg">
      {props.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- LCP poster from our origin
        <img
          src={props.posterUrl}
          alt={props.posterAlt}
          fetchPriority="high"
          loading="eager"
          className="aspect-[4/5] w-full object-cover"
        />
      ) : (
        <div className="aspect-[4/5] w-full" />
      )}
      <button
        type="button"
        onClick={() => {
          setActive(true);
        }}
        className="bg-accent text-accent-ink rounded-pill shadow-pop absolute bottom-4 left-1/2 -translate-x-1/2 px-5 py-2.5 text-sm font-medium"
      >
        {props.labels.show3d}
      </button>
    </figure>
  );
}
