import Link from "next/link";
import { notFound } from "next/navigation";
import { pageSize, type TranscriptSummary } from "../../lib/transcripts/queries";

export function pageNumber(value?: string | string[]) {
  if (value === undefined) return 1;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value) * pageSize)) notFound();
  return Number(value);
}

export function ListPager({ label, page, hasMore, href }: {
  label: string;
  page: number;
  hasMore: boolean;
  href: (page: number) => string;
}) {
  if (page === 1 && !hasMore) return null;
  return (
    <nav aria-label={label} className="mt-4 flex flex-wrap items-center gap-4">
      {page > 1 && <Link className="underline" href={href(page - 1)}>Previous</Link>}
      <span>Page {page}</span>
      {hasMore && <Link className="underline" href={href(page + 1)}>Next</Link>}
    </nav>
  );
}

export function TranscriptList({ records, showOwners, page }: {
  records: TranscriptSummary[];
  showOwners?: boolean;
  page: number;
}) {
  if (!records.length) {
    return <p className="py-4">{page === 1 ? "No saved transcripts yet." : "No transcripts on this page."}</p>;
  }
  return (
    <ul className="divide-y divide-teal-900/20 border-y border-teal-900/20">
      {records.map(record => <li key={record.id} className="py-4">
        <Link className="text-xl font-semibold text-teal-900 underline [overflow-wrap:anywhere]"
          href={`/transcripts/${record.id}`} prefetch={false}>{record.title}</Link>
        <p className="mt-1 text-sm">
          Saved <time dateTime={record.created_at}>{record.created_at.slice(0, 10)}</time>
          {record.duration_seconds !== null && <> · {record.duration_seconds} s</>}
        </p>
        {showOwners && <p className="mt-1 break-all text-sm">Owner <Link className="underline"
          href={`/admin/profiles/${record.owner_id}`}>{record.owner_id}</Link></p>}
      </li>)}
    </ul>
  );
}
