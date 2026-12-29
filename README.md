# Fretlight

## Install on iPhone (iOS 18.4 or newer)
iPhone only installs offline web apps from an https address, so put these files online once.
Your songs are NOT uploaded; they stay on the phone.

1. On github.com create a public repository.
2. "Add file > Upload files": upload every file in this folder (unzip first).
3. Settings > Pages > Deploy from a branch > main > / (root) > Save. Wait a minute.
4. Open the https://<you>.github.io/<repo>/ link in Safari.
5. Share > Add to Home Screen. Open it from the Home Screen icon.
6. Import songs INSIDE the Home Screen app (it has its own storage, separate from Safari).
7. It now works in Airplane Mode.

## Songs
- "Import folder": pick a song folder, or a folder of song folders.
- "Import .zip / .sng": pick one or more files.
- A song needs notes.chart or notes.mid plus audio. RAR and 7z must be unpacked in the Files app first.
- Import large libraries in small batches.

## Playing
Tap the matching colour on either side as a note reaches the ring. No strumming.
Chords: press together. Long notes: hold. Star power: tap the blue meter when it says TAP.
If notes feel early or late, adjust "Audio offset" (higher value = notes judged and shown later).

## Updating
If you change a file, bump CACHE in sw.js, then close and reopen the app twice.
