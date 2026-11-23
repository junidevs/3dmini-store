/**
 * Order line state machine (MASTER_PROMPT <inventory_orders_integrity>). Illegal transitions
 * throw; every transition is stored in order_line_events.
 */
export const LINE_STATUSES = [
  'pending_payment',
  'awaiting_cod',
  'paid',
  'in_production',
  'quality_check',
  'painting',
  'packing',
  'ready_to_ship',
  'shipped',
  'delivered',
  'cancelled',
  'return_requested',
  'returned',
  'refunded',
  'backordered',
] as const;
export type LineStatus = (typeof LINE_STATUSES)[number];

const TRANSITIONS: Record<LineStatus, readonly LineStatus[]> = {
  pending_payment: ['paid', 'cancelled'],
  awaiting_cod: ['in_production', 'packing', 'cancelled', 'backordered'],
  paid: ['in_production', 'packing', 'backordered', 'cancelled', 'refunded'],
  backordered: ['in_production', 'packing', 'cancelled', 'refunded'],
  in_production: ['quality_check', 'cancelled'],
  quality_check: ['painting', 'packing', 'in_production'],
  painting: ['quality_check', 'packing'],
  packing: ['ready_to_ship'],
  ready_to_ship: ['shipped'],
  shipped: ['delivered', 'return_requested'],
  delivered: ['return_requested', 'refunded'],
  return_requested: ['returned', 'delivered'],
  returned: ['refunded'],
  refunded: [],
  cancelled: [],
};

export class IllegalTransitionError extends Error {
  constructor(
    public readonly from: LineStatus,
    public readonly to: LineStatus,
  ) {
    super(`Illegal order line transition ${from} -> ${to}`);
    this.name = 'IllegalTransitionError';
  }
}

export function canTransition(from: LineStatus, to: LineStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: LineStatus, to: LineStatus): void {
  if (!canTransition(from, to)) throw new IllegalTransitionError(from, to);
}

export function nextStatuses(from: LineStatus): readonly LineStatus[] {
  return TRANSITIONS[from];
}

/** Customers may cancel themselves until production or packing starts. */
export function customerCanCancel(statuses: readonly LineStatus[]): boolean {
  return (
    statuses.length > 0 &&
    statuses.every(
      (s) => s === 'pending_payment' || s === 'awaiting_cod' || s === 'paid' || s === 'backordered',
    )
  );
}

/** Order-level summary status derived from its lines (for lists and emails). */
export function summarizeOrder(statuses: readonly LineStatus[]): LineStatus {
  const order: LineStatus[] = [
    'pending_payment',
    'awaiting_cod',
    'backordered',
    'paid',
    'in_production',
    'quality_check',
    'painting',
    'packing',
    'ready_to_ship',
    'shipped',
    'delivered',
    'return_requested',
    'returned',
    'refunded',
  ];
  const live = statuses.filter((s) => s !== 'cancelled');
  if (live.length === 0) return 'cancelled';
  let min = order.length;
  for (const s of live) min = Math.min(min, order.indexOf(s));
  return order[min] ?? 'paid';
}
