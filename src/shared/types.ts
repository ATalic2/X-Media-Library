export interface ImageRecord { mediaId: string; format: string; mediaType?: 'image' | 'gif' | 'video'; postId: string; postUrl: string; author: string; previewUrl: string; originalUrl: string; collectedAt: number; folderId: string | null; status: 'pending' | 'failed'; error?: string }

export interface HistoryRecord extends Omit<ImageRecord, 'status'> { downloadedAt: number; filename: string; folderName: string; rootId?: string; rootName?: string; folderPath?: string[]; hidden?: boolean }

export interface FolderRecord { id: string; name: string; path: string[]; rootId: string; color?: string; order: number; isDefault?: boolean; hidden?: boolean; available?: boolean; handle?: FileSystemDirectoryHandle }

export interface RootRecord { id: string; name: string; handle: FileSystemDirectoryHandle }

export interface ScanResult { added: number; duplicate: number; scannedPosts: number }
