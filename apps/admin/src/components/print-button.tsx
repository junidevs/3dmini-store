'use client';

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => {
        window.print();
      }}
      className="bg-accent text-accent-ink rounded-pill h-9 px-4 text-sm font-medium print:hidden"
    >
      Drukuj
    </button>
  );
}
