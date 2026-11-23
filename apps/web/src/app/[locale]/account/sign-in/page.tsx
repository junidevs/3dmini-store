import type { Metadata } from 'next';
import { SignInConfirm } from '../../../../components/account';

export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const token =
    typeof sp.token === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(sp.token) ? sp.token : null;
  return <SignInConfirm token={token} />;
}
