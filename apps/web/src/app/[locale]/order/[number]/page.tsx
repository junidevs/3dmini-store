import type { Metadata } from 'next';
import { OrderView } from '../../../../components/order-view';

export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ number }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.t === 'string' ? sp.t : null;
  return <OrderView number={decodeURIComponent(number)} token={token} placed={sp.placed === '1'} />;
}
