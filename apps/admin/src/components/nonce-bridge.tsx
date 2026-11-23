'use client';

import { exposeNonce } from '@3dmini/ui';
import { useState } from 'react';

/** Hands the request CSP nonce to Radix runtime styles (select list, scroll lock). */
export function NonceBridge({ nonce }: { nonce: string | undefined }) {
  useState(() => {
    exposeNonce(nonce);
  });
  return null;
}
