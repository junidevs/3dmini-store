export interface TicketRow {
  id: string;
  number: number;
  orderId: string | null;
  email: string;
  name: string | null;
  topic: string;
  subject: string;
  status: string;
  slaDueAt: string;
  createdAt: string;
}

export const TOPIC_PL: Record<string, string> = {
  order: 'Zamówienie',
  shipping: 'Dostawa',
  product: 'Produkt',
  payment: 'Płatność',
  other: 'Inne',
};

export const TICKET_STATUS_PL: Record<string, string> = {
  open: 'Otwarte',
  pending: 'Czeka na klienta',
  closed: 'Zamknięte',
};
