'use client';

import { Accordion as AccordionPrimitive } from 'radix-ui';

export interface AccordionItem {
  id: string;
  title: string;
  body: string;
}

/** Accessible FAQ accordion (Radix): keyboard support and aria wiring come from the primitive. */
export function Accordion({ items }: { items: AccordionItem[] }) {
  return (
    <AccordionPrimitive.Root
      type="single"
      collapsible
      className="divide-line border-line divide-y border-y"
    >
      {items.map((item) => (
        <AccordionPrimitive.Item key={item.id} value={item.id}>
          <AccordionPrimitive.Header>
            <AccordionPrimitive.Trigger className="group flex w-full items-center justify-between py-5 text-left text-lg font-semibold">
              {item.title}
              <span
                aria-hidden
                className="text-2xl transition-transform duration-150 group-data-[state=open]:rotate-45"
              >
                +
              </span>
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Content className="text-ink-muted pb-5">
            {item.body}
          </AccordionPrimitive.Content>
        </AccordionPrimitive.Item>
      ))}
    </AccordionPrimitive.Root>
  );
}
