import React, { useEffect, useMemo, useState } from 'react';

const pageSize = 30;

export function pageForIndex(index: number) {
  return Math.floor(index / pageSize) + 1;
}

export function useGalleryPage<T>(items: T[]) {
  const [requestedPage, setPage] = useState(1);
  const total = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, total);

  useEffect(() => {
    if (requestedPage > total) setPage(total);
  }, [requestedPage, total]);

  const rows = useMemo(() => items.slice((page - 1) * pageSize, page * pageSize), [items, page]);
  return { page, total, rows, setPage };
}

function pageNumbers(page: number, total: number): (number | string)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, 'more', total];
  if (page >= total - 3) return [1, 'more', total - 4, total - 3, total - 2, total - 1, total];
  return [1, 'before', page - 1, page, page + 1, 'after', total];
}

export function Pagination({ page, total, setPage }: { page: number; total: number; setPage: (page: number) => void }) {
  if (total <= 1) return null;

  return <nav className="gallery-pagination" aria-label="Gallery pages">
    <button aria-label="First page" disabled={page === 1} onClick={() => setPage(1)}>«</button>
    <button aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
    {pageNumbers(page, total).map(value => typeof value === 'number'
      ? <button key={value} aria-label={`Page ${value}`} aria-current={value === page ? 'page' : undefined} onClick={() => setPage(value)}>{value}</button>
      : <span key={value} aria-hidden="true">…</span>)}
    <button aria-label="Next page" disabled={page === total} onClick={() => setPage(page + 1)}>›</button>
    <button aria-label="Last page" disabled={page === total} onClick={() => setPage(total)}>»</button>
  </nav>;
}
