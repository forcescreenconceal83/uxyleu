// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Header of the open filing, built only from EDGAR data (the route or the
// verified reference constants), never from text we wrote.
export function FilingHeader({
  form,
  company,
  fy,
  periodEnd,
  filed,
  accession,
  cik,
  url,
}: {
  form: string;
  company: string;
  fy: string;
  periodEnd: string;
  filed?: string;
  accession: string;
  cik: string;
  url?: string;
}) {
  return (
    <header className="border-b border-ink/12 pb-6">
      <p className="font-serif text-lg text-muted">Annual report · Form {form}</p>
      <h1 data-sheet-title tabIndex={-1} className="mt-3 font-serif text-[clamp(1.9rem,4vw,2.75rem)] leading-tight outline-none">
        {company}
      </h1>
      <dl className="num mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-muted">
        <dt>Fiscal year</dt>
        <dd className="text-ink">
          {fy} <span className="text-muted">· period ended {periodEnd}</span>
        </dd>
        {filed && (
          <>
            <dt>Filed</dt>
            <dd className="text-ink">{filed}</dd>
          </>
        )}
        <dt>Accession</dt>
        <dd className="text-ink">{accession}</dd>
        <dt>CIK</dt>
        <dd className="text-ink">{cik}</dd>
      </dl>
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="mt-4 inline-block text-xs text-ink underline decoration-human decoration-2 underline-offset-4">
          Open on EDGAR ↗
        </a>
      )}
    </header>
  );
}
