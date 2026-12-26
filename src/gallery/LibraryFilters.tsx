import React from 'react';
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
    <div className="date-filters" role="group" aria-label={historyDays === undefined ? 'Date collected' : 'Date downloaded'}>
      <label>From <input type="date" value={dateRange.from} max={dateRange.to || undefined}
        onChange={event => onDateRange({ ...dateRange, from: event.target.value })}/></label>
      <label>To <input type="date" value={dateRange.to} min={dateRange.from || undefined}
        onChange={event => onDateRange({ ...dateRange, to: event.target.value })}/></label>
      {(dateRange.from || dateRange.to) && <button type="button" onClick={() => onDateRange({ from: '', to: '' })}>Clear dates</button>}
      {dateRange.from && dateRange.to && new Date(dateRange.from) > new Date(dateRange.to) &&
        <span role="status">Choose an end date on or after the start date.</span>}
    </div>
    {historyDays !== undefined && <label className="history-retention">Keep history for
      <select value={historyDays} onChange={event => onHistoryDays(parseHistoryDays(event.target.value))}>
        <option value={0}>Forever</option>
        {[30, 90, 365].map(days => <option key={days} value={days}>{days} days</option>)}
      </select>
    </label>}
  </div>;
}
