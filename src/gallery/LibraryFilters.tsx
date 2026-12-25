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

interface FilterProps {
  query: string;
  onQuery: (query: string) => void;
  mediaType: MediaFilter;
  onMediaType: (type: MediaFilter) => void;
  historyDays?: HistoryDays;
  onHistoryDays: (days: HistoryDays) => void;
}

export function LibraryFilters({ query, onQuery, mediaType, onMediaType, historyDays, onHistoryDays }: FilterProps) {
  return <div className="library-filters">
    <input type="search" aria-label="Search by author, filename, or folder" placeholder="Search by author, filename, or folder"
      value={query} onChange={event => onQuery(event.target.value)}/>
    <div className="media-filters" role="group" aria-label="Media type">
      {(Object.keys(filters) as MediaFilter[]).map(type =>
        <button type="button" key={type} aria-pressed={mediaType === type} onClick={() => onMediaType(type)}>{filters[type]}</button>
      )}
    </div>
    {historyDays !== undefined && <label className="history-retention">Keep history for
      <select value={historyDays} onChange={event => onHistoryDays(parseHistoryDays(event.target.value))}>
        <option value={0}>Forever</option>
        {[30, 90, 365].map(days => <option key={days} value={days}>{days} days</option>)}
      </select>
    </label>}
  </div>;
}
