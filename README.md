# NETFLIX · Made for Divisha

A local birthday streaming experience with three profiles, twenty contributor movies, cinematic browsing, saved lists, photo galleries, and a birthday finale. The wordmark and personal copy are editable content.

The initial library intentionally contains **20 pending originals**. Their illustrated covers and details work immediately. Playback becomes available after you add and prepare real media; there are no fake video files or invented contributor names.

## Run the website

Use Node.js 24 or newer with npm. From this project folder:

```powershell
npm install
npm run dev
```

Open the local URL printed in the terminal, normally [http://127.0.0.1:5173](http://127.0.0.1:5173). Keep that terminal open while viewing.

If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm` in these commands.

Choose Divisha, Divu, or Divv. They share the library and have separate local preferences, saved titles, likes, and watch history. Browser storage stays on that device.

## Add your collected videos and photos

Read [ASSET-GUIDE.md](./ASSET-GUIDE.md) for the full collection and preparation workflow.

Each contributor already has a permanent slot:

```text
media-inbox/people/person-01/
  videos/      01-wish.mov, 02-memory.mp4, ...
  photos/      01-childhood.jpg, 02-holiday.jpg, ...
  artwork/     optional cover
  captions/    optional captions
  notes.md     private editorial notes
```

The same folders exist through `person-20`. Keep the numbered folder IDs and change names in `content/people.json`. Numeric filename prefixes control media order.

After adding files:

```powershell
npm run media:check
npm run media:prepare
```

The preparation command creates continuous video-plus-photo movies, mobile and desktop versions, gallery images, previews, artwork, chapter timestamps, and the public catalog. Originals are preserved. Refresh the website after successful preparation; restart the development server if you changed imported site or profile configuration.

Do not put original media in `src` or commit it to Git. The inbox instructions are tracked; collected media and generated movie files are ignored.

## Personalize it

| File                    | What to edit                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `content/people.json`   | Contributor names, relationships, aliases, titles, synopses, tags, and editorial order |
| `content/profiles.json` | The three profile names, moods, avatars, and hero copy                                 |
| `content/site.json`     | Wordmark, recipient, age, artwork paths, dedication, finale assets, optional audio     |
| `content/dedication.md` | The authored dedication used during content preparation                                |
| `media-inbox/shared/`   | Profile, hero, and finale source images and optional music                             |

The guide explains how shared assets become web-ready files and how to reference them. Publicly served files belong in `public/`, with paths beginning at `/`, such as `/artwork/profiles/divisha.svg`.

An empty Family or Friends shelf means the contributors have not been tagged yet. Assign the appropriate `family` or `friends` tags instead of changing UI code.

## Rehearse the birthday reveal

After collecting and preparing the final media:

```powershell
npm run media:check -- --release
npm run build
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). `npm start` serves the built `dist` directory, including generated local media, with seeking and direct-route support. Rebuild after changing content or prepared media.

Test a full watch-all session with internet disconnected. Check real sound levels, phone orientation, captions, and fullscreen. Keep a second copy of the finished project and media on another drive. Open the site through the server URL, never by double-clicking `index.html`.

To stop the local server, press `Ctrl+C` in its terminal.

## Quality checks

```powershell
npm run typecheck
npm test
npm run test:media
npm run test:e2e
```

Playwright needs a browser installed on its first run:

```powershell
npx playwright install chromium
```

Browser checks cover desktop and phone-sized browsing. A real iPhone Safari and Android Chrome check is still useful for device-specific sound and native fullscreen behavior.

## Host on Vercel later

The local website does not require cloud credentials.

When you are ready to share it, upload prepared media with `npm run media:publish` using the setup in the asset guide, then deploy the Vite frontend to Vercel. The output directory is `dist`; the build command is `npm run build`. `vercel.json` provides frontend route handling.

The publishing workflow maps local catalog paths to hosted media URLs. Keep Blob write credentials in your terminal environment or the untracked `.env` file; media commands load that file automatically. Never put credentials in browser-facing `VITE_` variables. After publishing, set `VITE_MEDIA_MODE=hosted` for the Vercel build; leave it `local` for your offline copy.

The chosen hosting model is an **unlisted link**. Anyone receiving that link or a public media URL can view it. `noindex` discourages search indexing but does not create private access.

## Commands

| Command                            | Purpose                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run dev`                      | Development site on localhost                                                         |
| `npm run media:scaffold`           | Restore missing empty slots and instruction assets without replacing authored content |
| `npm run media:check`              | Collection report; incomplete slots are expected during collection                    |
| `npm run media:prepare`            | Prepare changed source media                                                          |
| `npm run media:check -- --release` | Final readiness check                                                                 |
| `npm run build`                    | Type-check and build into `dist`                                                      |
| `npm run preview`                  | Vite production preview                                                               |
| `npm start`                        | Local production server with HTTP byte ranges                                         |
| `npm run media:publish`            | Later media upload and hosted catalog generation                                      |
| `npm test`                         | Logic and media workflow checks                                                       |
| `npm run test:e2e`                 | Desktop and mobile browser journeys                                                   |

Playback and gallery code load on demand. Browsing does not fetch all twenty movie files. Reduced Motion disables decorative movement and automatic previews; playback also handles browsers that block autoplay.
