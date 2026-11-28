'use client';

import type { ModelViewerProps } from '@3dmini/three';
import dynamic from 'next/dynamic';

/** 3D chunk is loaded only where a model is shown (ADR-0012: outside the route JS budget). */
const ModelViewer = dynamic(() => import('@3dmini/three/viewer').then((m) => m.ModelViewer), {
  ssr: false,
  loading: () => <div className="bg-tile aspect-[4/5] w-full animate-pulse rounded-lg" />,
});

export const VIEWER_LABELS_PL: ModelViewerProps['labels'] = {
  show3d: 'Obróć w 3D',
  loading: 'Ładowanie modelu…',
  error: 'Nie udało się wyświetlić modelu 3D - pokazujemy zdjęcie.',
  rotateLeft: 'Obróć w lewo',
  rotateRight: 'Obróć w prawo',
  zoomIn: 'Przybliż',
  zoomOut: 'Oddal',
  reset: 'Widok domyślny',
  height: 'Skala',
  quality: 'Jakość 3D',
  description: 'Interaktywny model 3D figurki',
  lighting: 'Światło',
  lightCategory: 'Atmosfera kategorii',
  lightStudio: 'Studio neutralne',
  lightRim: 'Dramatyczny kontur',
  lightTorch: 'Pochodnia',
  lightMoon: 'Światło księżyca',
  material: 'Materiał',
  materialPbr: 'Oryginał',
  materialClay: 'Surowa żywica',
  materialWire: 'Siatka',
  turntable: 'Obracaj automatycznie',
  focus: 'Tryb skupienia (bez efektów tła)',
  keyboardHint: 'Strzałki obracają model, + i - przybliżają, 0 przywraca widok.',
};

export function ViewerClient(
  props: Omit<ModelViewerProps, 'labels'> & { labels?: ModelViewerProps['labels'] },
) {
  return <ModelViewer {...props} labels={props.labels ?? VIEWER_LABELS_PL} />;
}
