# NETFLIX · Made for Divisha

A local birthday streaming experience with three viewing profiles, a Developer workspace, twenty contributor movies, cinematic browsing, saved lists, photo galleries, and a birthday finale.

The initial library intentionally contains **20 pending originals**. Their illustrated covers and details work immediately. Playback becomes available after you add and prepare real media; there are no fake video files or invented contributor names.

## Run the website

On Windows, double-click **StartBirthday.bat**, keep its terminal open, and visit [http://127.0.0.1:5173](http://127.0.0.1:5173). Once the local server is running, uploads and contributor edits happen entirely in the website.

Use Node.js 24 or newer with npm. From this project folder:

```powershell
npm install
npm run dev
```

Open the local URL printed in the terminal, normally [http://127.0.0.1:5173](http://127.0.0.1:5173). Keep that terminal open while viewing.

If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm` in these commands.

Choose Divisha, Divu, or Divv. They share the library and have separate local preferences, saved titles, likes, and watch history. Browser storage stays on that device.

The opening includes an original Tudum-style two-hit cue. Select **Enter** to start it; **Sound on/off** remembers your choice. Use **Replay intro** on the profile picker to hear it again. The bundled audio is original synthesized sound, rather than Netflix’s recorded logo.

## Add your collected videos and photos

Choose **Developer** on the profile screen, or open [the local admin page](http://127.0.0.1:5173/admin).

1. Select one of the twenty contributor slots.
2. Edit **Contributor name**, **Movie title**, relationship, and the optional description. Choose Family or Friends to place the title in those collections, then select **Save changes**.
3. Use **Upload videos**, **Upload photos**, and the optional **Upload cover** controls. The server saves the selected files into the correct contributor folder and assigns their numeric ordering prefixes.
4. Select **Prepare movie**. The page shows the background job status while the server builds the combined video and photo montage, previews, artwork, and both video qualities.
5. When the movie is ready, open the viewing site. The updated title and media are available immediately; no JSON editing, terminal command, or frontend rebuild is required.

Names and titles save to the project itself, rather than only to browser storage. Original uploads remain in `media-inbox/people/`. Keep the local server running while uploading or preparing media.

Files play in upload order. For a specific sequence, upload them in that order. **Remove** archives an upload in `.admin-trash/` rather than permanently deleting it; prepare the movie again to apply a removal. Uploading a new cover also archives the previous cover.

The Developer workspace works through this app's **local Node server**, including the development server. The Vercel build contains the guest viewing experience. Use the local Studio to publish updates.

### Optional folder workflow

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

The preparation command creates continuous video-plus-photo movies, mobile and desktop versions, gallery images, previews, artwork, chapter timestamps, and the public catalog. Originals are preserved. The local server serves current media and catalog files directly; the command-line workflow remains available for advanced preparation settings.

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

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). `npm start` serves the built frontend with seeking and direct-route support, plus current local media and catalog files. Contributor edits and prepared media do not need a frontend rebuild; rebuild when changing the website's source code or imported site/profile configuration.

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

## Publish to Vercel

Open the local website with `StartBirthday.bat` and select **Developer**. Save your edits, prepare any changed movies, then click **Publish to Vercel**. Keep the local server open until Studio shows **Site updated**. Use **Copy link** to share the production address. Guests can watch while this computer is off.

Publishing uploads prepared media to Blob and deploys the viewing build. New titles stay pending until a prepared revision is published. Profile preferences, lists and watch progress are stored in the browser where they were set. Anyone with the unlisted site or public media link can view it.

See [Vercel setup and recovery](ASSET-GUIDE.md#7-publish-to-vercel) if Studio needs the account or store connected again.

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
| `npm run build:hosted`             | Build the Vercel viewing site in `dist-hosted`                                         |
| `npm run media:publish`            | Upload prepared media and refresh hosted snapshots                                    |
| `npm test`                         | Logic and media workflow checks                                                       |
| `npm run test:e2e`                 | Desktop and mobile browser journeys                                                   |

Playback and gallery code load on demand. Browsing does not fetch all twenty movie files. Reduced Motion disables decorative movement and automatic previews; playback also handles browsers that block autoplay.
