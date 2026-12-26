# X Media Library

X Media Library is a Chromium extension that collects photos, GIFs, and videos from your X Likes and Bookmarks. Review them in a gallery, sort them into folders, and download the files to your computer.

## Scan your Likes or Bookmarks

1. Sign in to X and open [Bookmarks](https://x.com/i/history) or [Likes](https://x.com/i/history/likes). For a first scan, choose a tab containing at least one post with a photo.
2. Click the floating picture button on the X page. Choose how many **posts** to scan. The scanner collects all supported media it finds in those posts, so a 10-post scan can return more than 10 items.
3. Enable **Auto-scroll** to load more posts, or leave it off to scan posts already loaded on the page. For repeat scans, **Stop at saved image** finishes the first post containing a previous download, collecting its other available media before stopping.
4. Click **Scan page**. The gallery opens when the scan finishes. If you click **Stop**, items collected so far stay in **Collection**. Click the extension icon in the browser toolbar to open the gallery at any time.

## Sort and download

1. In the gallery’s **Save to** sidebar, click **+ Add folder**, choose a folder on your computer, and grant access. Existing subfolders appear in the tree. The folder’s **⋯** menu lets you create a subfolder, change its color, or set it as the default destination.
2. Select items in **Collection** and click their destination folder, or drag a card onto a folder. Items without an assignment use the default folder.
3. Click **Download all** to save the collection. Selection controls folder assignment and removal. If some GIFs are converting or need a retry, **Download ready items** saves the available items first.
4. Successful downloads move to **History**. Click **View** to open the saved file or **Post ↗** to revisit the post on X. Your browser may ask for folder access again after a restart.

Search Collection or History by author, filename, or folder. Choose **Images**, **GIFs**, or **Videos** to narrow the results. Open **Date range** on the right and enter **From** and **To** dates to filter by collection date or download date in the respective tab. Either date can be left open, and both include the entire local day. **Select all** selects the visible items, and **Download matches** saves the filtered Collection.

In History, **Keep history for** defaults to **Forever**. Choose 30, 90, or 365 days to hide older downloads from the gallery and search. Extending the window shows them again. Saved files and duplicate detection are preserved.

You can remove several items from the collection at once and undo the removal for a short time. Removing a folder from the sidebar keeps its files on disk.

## Supported media and storage

- **Photos** download from X’s image server at the original size (`name=orig`).
- **GIFs** are saved as looping GIF files.
- **Videos** save as MP4s. If the player shows only a stream, the scanner uses the highest-bitrate MP4 listed for that clip in the loaded Likes or Bookmarks data, when available.

Collection records, folder handles, assignments, download history, and pending GIF conversions live in the browser’s IndexedDB. The gallery loads ordinary thumbnails from X and releases converted GIF previews when their cards leave the viewport. After a GIF is saved to disk, its temporary conversion is removed from browser storage.

[Privacy policy](PRIVACY.md)
