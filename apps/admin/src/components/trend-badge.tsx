import type { TrendItem } from '../lib/api';
import { Pill } from './ui';

/** Score change badge: "+40%", "nowość" when there was nothing in the previous period. */
export function TrendBadge({ item }: { item: Pick<TrendItem, 'changePct' | 'scorePrev'> }) {
  if (item.changePct === null) return <Pill tone="active">nowość</Pill>;
  if (item.changePct >= 15) return <Pill tone="active">+{item.changePct}%</Pill>;
  if (item.changePct <= -15) return <Pill tone="danger">{item.changePct}%</Pill>;
  return (
    <Pill tone="draft">
      {item.changePct > 0 ? '+' : ''}
      {item.changePct}%
    </Pill>
  );
}
