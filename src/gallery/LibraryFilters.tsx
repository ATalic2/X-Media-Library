import React, { useEffect, useId, useRef, useState } from 'react';
import { filenameFor } from '../shared/media';
import type { HistoryRecord, ImageRecord } from '../shared/types';
import { parseHistoryDays, type HistoryDays } from './useHistoryRetention';

const filters = { all: 'All', image: 'Images', gif: 'GIFs', video: 'Videos' } as const;
export type MediaFilter = keyof typeof filters;

export function matchesLibraryItem(item: ImageRecord | HistoryRecord, search: string, type: MediaFilter, folder: () => string) {
  const inferredType = item.format === 'gif' ? 'gif' : item.format === 'mp4' ? 'video' : 'image';
  if (type !== 'all' && (item.mediaType ?? inferredType) !== type) return false;
  if (!search) return true;

  const filename = 'filename' in item ? item.filename : filenameFor(item);
  return [`@${item.author}`, filename, folder()].some(value => value.toLowerCase().includes(search));
}

export interface DateRange { from: string; to: string }

export function libraryDateBounds({ from, to }: DateRange) {
  return {
    start: from ? new Date(`${from}T00:00:00`).getTime() : -Infinity,
    end: to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity
  };
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function rangeLabel(start: number, end: number) {
  if (start > end) return 'Invalid date range';
  if (Number.isFinite(start) && Number.isFinite(end)) return dateFormat.formatRange(start, end);
  if (Number.isFinite(start)) return `From ${dateFormat.format(start)}`;
  if (Number.isFinite(end)) return `Through ${dateFormat.format(end)}`;
  return 'Date range';
}

function DateRangeFilter({ range, onChange, label }: { range: DateRange; onChange: (value: DateRange) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { start, end } = libraryDateBounds(range);
  const summary = rangeLabel(start, end);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };

    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return <div className="date-range" ref={container} onKeyDown={event => {
    if (open && event.key === 'Escape') { event.stopPropagation(); close(); }
  }}>
    <button type="button" ref={trigger} className="date-range-trigger" aria-controls={panelId}
      aria-expanded={open} aria-label={`${label}: ${summary}`} onClick={() => setOpen(!open)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/>
      </svg>
      {summary}
    </button>
    {open && <div id={panelId} className="date-filters" role="group" aria-label={label}>
      <strong>{label}</strong>
      <label>From <input type="date" value={range.from} max={range.to || undefined}
        onChange={event => onChange({ ...range, from: event.target.value })}/></label>
      <label>To <input type="date" value={range.to} min={range.from || undefined}
        onChange={event => onChange({ ...range, to: event.target.value })}/></label>
      {start > end && <span role="status">Choose an end date on or after the start date.</span>}
      <div className="date-filter-actions">
        <button type="button" disabled={!range.from && !range.to} onClick={() => onChange({ from: '', to: '' })}>Clear dates</button>
        <button type="button" onClick={close}>Done</button>
      </div>
    </div>}
  </div>;
}

interface FilterProps {
  dateRange: DateRange;
  onDateRange: (value: DateRange) => void;
  query: string;
  onQuery: (query: string) => void;
  mediaType: MediaFilter;
  onMediaType: (type: MediaFilter) => void;
  historyDays?: HistoryDays;
  onHistoryDays: (days: HistoryDays) => void;
}

export function LibraryFilters({ query, onQuery, mediaType, onMediaType, dateRange, onDateRange, historyDays, onHistoryDays }: FilterProps) {
  return <div className="library-filters">
    <input type="search" aria-label="Search by author, filename, or folder" placeholder="Search by author, filename, or folder"
      value={query} onChange={event => onQuery(event.target.value)}/>
    <div className="media-filters" role="group" aria-label="Media type">
      {(Object.keys(filters) as MediaFilter[]).map(type =>
        <button type="button" key={type} aria-pressed={mediaType === type} onClick={() => onMediaType(type)}>{filters[type]}</button>
      )}
    </div>
    <div className="library-date-tools">
      {historyDays !== undefined && <label className="history-retention">Keep history for
        <select value={historyDays} onChange={event => onHistoryDays(parseHistoryDays(event.target.value))}>
          <option value={0}>Forever</option>
          {[30, 90, 365].map(days => <option key={days} value={days}>{days} days</option>)}
        </select>
      </label>}
      <DateRangeFilter range={dateRange} onChange={onDateRange} label={historyDays === undefined ? 'Date collected' : 'Date downloaded'}/>
    </div>
  </div>;
}
