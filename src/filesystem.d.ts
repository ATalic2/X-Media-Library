interface FileSystemHandle { queryPermission(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>; requestPermission(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState> }
interface FileSystemDirectoryHandle { entries(): AsyncIterableIterator<[string, FileSystemHandle]> }
interface Window {
  showDirectoryPicker(options?: { mode?: 'read' | 'readwrite'; startIn?: FileSystemDirectoryHandle }): Promise<FileSystemDirectoryHandle>;
}
