'use client';

import { Toaster as SonnerToaster, toast } from 'sonner';

/**
 * App-wide toast outlet (Sonner) styled by `@3dmini/ui/toaster.css`. Mount once in the root
 * layout; call `toast.success|error|info|warning|promise` from client code. Toasts live in an
 * aria-live region, so they also reach screen readers.
 */
export function Toaster({
  label = 'Notifications',
  position = 'bottom-right',
}: {
  label?: string;
  position?: 'bottom-right' | 'top-center' | 'bottom-center' | 'top-right';
}) {
  return (
    <SonnerToaster
      position={position}
      closeButton
      visibleToasts={4}
      gap={10}
      offset={20}
      mobileOffset={12}
      containerAriaLabel={label}
      toastOptions={{ duration: 5000 }}
    />
  );
}

export { toast };
