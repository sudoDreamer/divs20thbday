# Adding the birthday wishes

The website starts with 20 intentional placeholders. Nothing is broken or missing from the app: the movies become playable after you add clips and prepare them.

## 1. Pick a permanent contributor slot

Use `media-inbox/people/person-01` through `person-20`. Keep these folder IDs even when you know the contributor's name. Each slot contains:

| Folder      | Put here                                          |
| ----------- | ------------------------------------------------- |
| `videos/`   | Original birthday clips                           |
| `photos/`   | Photographs to follow the clips                   |
| `artwork/`  | Optional cover image, such as `cover.jpg`         |
| `captions/` | Optional combined `captions.vtt`                  |
| `notes.md`  | Your collection notes; never shown on the website |

The `ADD-…-HERE.md` files are instructions. Leave them in place or remove them; they are not media.

## 2. Name clips and photos in order

```text
person-01/
  videos/
    01-birthday-wish.mov
    02-funny-memory.mp4
  photos/
    01-childhood.jpg
    02-holiday.png
    03-recent-photo.jpg
  artwork/
    cover.jpg
```

Every video and photo needs a numeric prefix of at least two digits followed by `-`, `_`, or a space. Use unique numbers within each folder. Videos always play first; photos follow in their own numeric order. The checker flags duplicate or absent prefixes instead of guessing.

Video inputs: MP4, MOV, M4V, WebM, MKV, AVI. Photo inputs: JPEG, PNG, WebP, AVIF, TIFF, HEIC/HEIF when your installed image/video decoders support them. If a phone format cannot be decoded, export it as a JPEG or H.264 MP4 and keep the original as a separate backup. Never rename an extension to try to convert a file.

No photos is valid: the movie simply ends after the clips. Photos without a video leave the title pending.

## 3. Add the person's details

Open `content/people.json`. Find the matching permanent ID and edit its fields:

```json
{
  "id": "person-01",
  "contributorName": "The contributor's name",
  "relationship": "Cousin",
  "aliases": ["A nickname"],
  "movieTitle": "The Original Fan Club",
  "synopsis": "A personal introduction to this wish.",
  "tags": ["family"],
  "displayOrder": 1,
  "photoDurationSeconds": 5,
  "photoCaptions": {
    "01-childhood.jpg": "A little memory from way back."
  }
}
```

Use `"family"` for relatives/family and `"friends"` for friends. Tags control the shelves and filters. Both tags may be present. Leave an empty array if unassigned. Do not change the ID.

Every profile sees the same 20 people. Profile watchlists, likes, preferences, and history remain separate on that browser.

### Optional clip edits

Add settings to that person's record:

```json
{
  "clipTrims": {
    "01-birthday-wish.mov": { "start": 1.2, "end": 48.5 }
  },
  "previewStartSeconds": 3,
  "previewDurationSeconds": 8,
  "posterTimeSeconds": 4,
  "musicFile": "media-inbox/shared/music/memories.mp3"
}
```

Trim times refer to each original clip. Preview and poster times refer to the final movie. A preview defaults to the opening eight seconds and has no audio; choose a spoiler-safe range if desired. Music is optional and plays quietly only under the photo montage. No music plays under spoken wishes.

Caption files must start with `WEBVTT` and use timestamps in the final combined movie, including trims and photo chapters. Automatic transcription is not included.

## 4. Check and prepare

From the project folder:

```powershell
npm run media:check
npm run media:prepare
```

On PowerShell, if the machine blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

The normal check reports ready and pending titles. Pending slots are allowed while collecting. `--deep` also probes the original videos:

```powershell
npm run media:check -- --deep
```

Prepare just one person:

```powershell
npm run media:prepare -- --person person-01
```

Force a fresh revision if a generated file was removed:

```powershell
npm run media:prepare -- --person person-01 --force
```

The preparation script uses the bundled FFmpeg/ffprobe packages. You can override them with `FFMPEG_PATH` and `FFPROBE_PATH` environment variables if necessary. A first preparation can take several minutes per person, depending on clip lengths and your computer. It runs one person at a time. Unchanged successful movies are skipped.

Each finished movie receives two qualities, a muted preview, landscape and portrait artwork, individual gallery photos, and chapter timestamps. Portrait footage remains contained in a dark widescreen canvas. Speech levels are normalized. Phone rotation is respected. HDR clips are converted deliberately to SDR. Photo chapters default to five-second stills with short dissolves.

Output appears in `public/media/generated/person-XX/<revision>/`. The website catalog is updated automatically. Do not hand-edit generated catalog files.

Originals are never altered or deleted. If preparation fails, any previous good movie stays available and the failed working folder remains for diagnosis. A new successful revision receives a new directory; old revisions are retained. Keep backups of originals independently of this app.

## 5. Add profile, hero, and finale assets

Use these shared folders and run `npm run media:prepare` again:

| Location                             | Naming                                                                                                                |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `media-inbox/shared/profile-photos/` | `divisha.jpg`, `divu.jpg`, `divv.jpg`                                                                                 |
| `media-inbox/shared/hero-photos/`    | `desktop.jpg`, `mobile.jpg` for a shared composition                                                                  |
| `media-inbox/shared/hero-photos/`    | `divisha-desktop.jpg`, `divisha-mobile.jpg`, and equivalent `divu-` / `divv-` files for separate profile compositions |
| `media-inbox/shared/hero-photos/`    | Optional `preview.mp4` (first 15 seconds, prepared muted)                                                             |
| `media-inbox/shared/finale-photos/`  | `01-memory.jpg`, `02-memory.jpg`, etc.                                                                                |
| `media-inbox/shared/music/`          | Optional `finale.mp3` and `intro.mp3`                                                                                 |

Shared assets are converted/copied to versioned public paths; configuration is synchronized automatically. Shared image import uses the installed image decoder; JPEG/PNG are the most reliable choices. Removing an original does not remove an already published asset. To return to illustrated defaults, edit the corresponding configuration path explicitly.

Edit `content/dedication.md` for the final message. Preparation copies it into the site configuration. It is plain text; blank lines separate paragraphs.

`content/site.json` controls the wordmark (`NETFLIX`), recipient, age, shared hero paths, and optional sound paths. `content/profiles.json` controls each profile’s hero copy, `heroArtwork`, `heroMobileArtwork`, and default avatar. The three built-in compositions are warm cinema, a teal-and-amber collage, and silver/cobalt noir. Per-profile images take priority over shared images; a shared image replaces built-in placeholders without replacing an authored per-profile image. Profile management inside the app stores local overrides only.

## 6. Rehearse the reveal

```powershell
npm run build
npm run start
```

Open the displayed local URL. The production server supports video seeking. Keep the terminal running during the reveal. The complete local experience works without internet after dependencies and assets are present.

Before the birthday, run:

```powershell
npm run media:check -- --release
```

The release gate requires 20 successfully prepared movies, real contributor names, real profile images, and a dedication. The initial 20-placeholder development build deliberately does not pass that final gate.

Rehearse watch-all, sound levels, seeking, mobile fullscreen, captions, the photo transition, and the finale. Keep a second copy of the completed project/media on another drive.

### Verify the preparation pipeline

Before filling contributor slot 20, you can run the real-media integration check:

```powershell
npm run test:media
```

On PowerShell, `npm.cmd run test:media` is the equivalent if script execution blocks `npm.ps1`.

This check creates short synthetic audio/video clips and photos in the empty `person-20` slot, verifies trimming, both qualities, photo chapters, muted previews, repeat preparation, and safe failure handling, then restores the original catalogs and removes its fixtures. It refuses to run when that slot already contains media. Close other media-preparation commands while it runs.

## 7. Later: host on Vercel

Hosting is not required for the local reveal. When ready:

1. Create a public Vercel Blob store for the prepared movies.
2. Provide upload credentials in the terminal environment, never in a `VITE_` variable or committed file.
3. Inspect `npm run media:publish -- --dry-run`.
4. Run `npm run media:publish` to upload immutable media objects and generate the hosted catalog, site, and profile configuration files.
5. Configure `VITE_MEDIA_MODE=hosted` for the Vercel frontend build.
6. Build and deploy the frontend; keep the original local catalog/media for offline use.
7. Verify the hosted videos seek correctly and direct title/player links refresh correctly.

The publishing map is cached locally in `.cache/blob-map.json` so completed uploads are skipped on a retry. Generated movie revisions should be treated as immutable. Shared hero, profile, finale, and sound assets are published too; their hosted configurations reference Blob URLs. Local source configurations and catalogs remain unchanged, so you can still build the complete offline version. The abstract placeholder SVGs remain in the frontend deployment.

### Provide upload credentials in PowerShell

For a terminal-only token, use a hidden prompt:

```powershell
$taskBlobToken = Read-Host 'Vercel Blob read/write token' -AsSecureString
$env:BLOB_READ_WRITE_TOKEN = [System.Net.NetworkCredential]::new('', $taskBlobToken).Password
npm.cmd run media:publish -- --dry-run
npm.cmd run media:publish
Remove-Item Env:\BLOB_READ_WRITE_TOKEN
```

Alternatively, explicitly load an untracked `.env` file when invoking the publisher:

```powershell
node --env-file-if-exists=.env scripts/media-publish.mjs --dry-run
node --env-file-if-exists=.env scripts/media-publish.mjs
```

The media scripts read their current process environment. The explicit Node flag above loads `.env`; Vite's automatic `.env` handling applies to the frontend commands. OIDC authentication is also supported when both `VERCEL_OIDC_TOKEN` and `BLOB_STORE_ID` are provided.

An unlisted link has no login: anyone with the website or public media URL can view it. The app uses `noindex` and a generic sharing preview to reduce discovery. Original collection files and notes are not deployed or committed to Git.
