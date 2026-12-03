/**
 * schema.org JSON-LD from our own data. The only allowed use of dangerouslySetInnerHTML
 * (excluded from the Semgrep rule): '<' is escaped so the payload cannot close the script tag.
 */
export function JsonLd({ data, nonce }: { data: unknown; nonce: string | undefined }) {
  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
