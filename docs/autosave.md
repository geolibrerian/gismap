# Autosave and recovery

Unsaved work is kept in the browser (IndexedDB, `gismap-autosave`) and offered again. Saved projects stay in localStorage (`js/project.js`) and are never changed by it. The code is in `js/autosave.js` (what and when), `js/autosave-store.js` (records, limits) and `js/recent-work.js` (dialogs).

| Record | What it is | Limit |
| --- | --- | --- |
| `session` | A map that is not a saved project | The newest 5 |
| `draft` | A saved project with later, unsaved changes: the whole project, beside its saved version | The newest 3 per project |
| `files` | The local files of a saved project | One per project |

## When it saves

About 1.5 seconds after a change, before another map replaces the open one, and when the tab is hidden or closed. Moving the map is not a change, but the view is stored with the next one. A map that was only opened, from a link or an example, is not kept until something on it changes; one opened from a Smart image or QR picture is. Nothing is kept in embeds, during presentations and animations, while the engine changes, or when the person turned it off.

The bottom of the side panel shows the time of the latest save (`savedAt`), once it is written.

Some edits (bookmarks, notes, briefing slides, styles) already save a saved project by themselves, with everything else on the map; that ends its draft. A project opened from a draft is different: `holdSaves` stops those automatic saves until the person chooses Save project.

A project file or Smart image with the id of a project saved here (an export opened again) gets that project's kept local files. When it differs from the saved version it opens as unsaved changes, also with `holdSaves`, so it never replaces the saved version by itself.

Two tabs on the same record do not overwrite each other: the second to write gets a record of its own.

## Local files

A web page is never told a file's path. For each local file a record has its name, size, date and place in the project, and:

1. a copy, up to 64 MB a file and 256 MB in all (the oldest records lose theirs first);
2. a `FileSystemFileHandle`, in browsers that give one (Chromium: Add data → Choose a file, and files dropped on the map). Opening it may ask for permission, and it stops working when the file is moved or renamed;
3. otherwise the person is asked to choose the file, which is matched by name.

Analysis results and converted spreadsheets have no file on the disk, only a copy. Where files came from is in the record, never in the project, because projects are shared.

For a Smart image, QR picture or project file that opened a map, the record has its name (and a QR code's link), not a copy or a link to the picture: the map it held is in the record itself.
