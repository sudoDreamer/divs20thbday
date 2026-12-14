import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT,
  exists,
  readJson,
  writeJson,
  placeholderPaths,
  escapeXml,
  validatePeople,
} from './media-lib.mjs';

async function put(file, text, overwrite = false) {
  const destination = path.join(ROOT, file);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  if (overwrite || !(await exists(destination))) await fs.writeFile(destination, text);
}

export function posterSvg(index, tall = false) {
  const number = String(index).padStart(2, '0');
  const palettes = [
    ['#0e2423', '#618880', '#d7e4d7'],
    ['#301716', '#be704c', '#f8ddaf'],
    ['#181c34', '#697ab4', '#e0e0ff'],
    ['#32112b', '#b46785', '#f7d2cf'],
  ];
  const [dark, mid, light] = palettes[(index - 1) % palettes.length];
  const w = tall ? 600 : 1280,
    h = tall ? 900 : 720;
  const phrases = [
    ['A LITTLE', 'LOVE.'],
    ['GOOD', 'TIMES.'],
    ['DEAR', 'DIVISHA.'],
    ['THE NEXT', 'CHAPTER.'],
  ][(index - 1) % 4];
  const graphic =
    index % 4 === 1
      ? `<g transform="translate(${w * 0.72} ${h * 0.43}) rotate(-18)"><ellipse rx="${w * 0.29}" ry="${h * 0.3}" fill="none" stroke="${light}" stroke-width="${w * 0.025}" opacity=".45"/><ellipse rx="${w * 0.23}" ry="${h * 0.25}" fill="none" stroke="${light}" opacity=".24" stroke-width="2"/><path d="M-70,50 C-170,-40 -80,-150 0,-70 C80,-150 170,-40 70,50 L0,120Z" fill="url(#gloss)" opacity=".85"/></g>`
      : index % 4 === 2
        ? `<g transform="translate(${w * 0.7} ${h * 0.42}) rotate(16)"><rect x="-${w * 0.23}" y="-${h * 0.26}" width="${w * 0.45}" height="${h * 0.5}" rx="8" fill="${light}" opacity=".8"/><rect x="-${w * 0.205}" y="-${h * 0.235}" width="${w * 0.4}" height="${h * 0.37}" fill="${mid}"/><circle cy="-${h * 0.06}" r="${w * 0.11}" fill="${dark}" opacity=".55"/><path d="M-${w * 0.2},${h * 0.14} L0,-${h * 0.12} L${w * 0.2},${h * 0.14}Z" fill="${dark}" opacity=".7"/></g>`
        : index % 4 === 3
          ? `<g transform="translate(${w * 0.72} ${h * 0.43}) rotate(-16)"><circle r="${w * 0.22}" fill="url(#gloss)" opacity=".8"/><circle r="${w * 0.16}" fill="none" stroke="${dark}" stroke-width="${w * 0.045}"/><circle r="${w * 0.065}" fill="${dark}"/><g fill="${dark}"><circle cx="0" cy="-${w * 0.12}" r="${w * 0.04}"/><circle cx="${w * 0.115}" cy="${w * 0.04}" r="${w * 0.04}"/><circle cx="-${w * 0.09}" cy="${w * 0.08}" r="${w * 0.04}"/></g></g>`
          : `<g transform="translate(${w * 0.7} ${h * 0.42}) rotate(-13)"><rect x="-${w * 0.23}" y="-${h * 0.2}" width="${w * 0.46}" height="${h * 0.4}" rx="8" fill="url(#gloss)" opacity=".9"/><path d="M-${w * 0.23},-${h * 0.2} L0,${h * 0.025} L${w * 0.23},-${h * 0.2}" fill="none" stroke="${dark}" stroke-width="3" opacity=".6"/><path d="M-${w * 0.23},${h * 0.2} L-${w * 0.055},0 M${w * 0.23},${h * 0.2} L${w * 0.055},0" stroke="${dark}" stroke-width="2" opacity=".3"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${mid}"/><stop offset=".65" stop-color="${dark}"/><stop offset="1" stop-color="#08090c"/></linearGradient><linearGradient id="gloss" x2="1" y2="1"><stop stop-color="${light}"/><stop offset=".4" stop-color="${mid}"/><stop offset=".55" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient><linearGradient id="shade" x2="0" y2="1"><stop offset=".15" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient><radialGradient id="glow"><stop stop-color="${light}" stop-opacity=".25"/><stop offset="1" stop-color="${dark}" stop-opacity="0"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#bg)"/><ellipse cx="${w * 0.8}" cy="${h * 0.2}" rx="${w * 0.7}" ry="${h * 0.8}" fill="url(#glow)"/>${graphic}<path d="M0,${h * 0.2} L${w},${h * 0.6} M0,${h * 0.23} L${w},${h * 0.63}" stroke="${light}" opacity=".1"/><rect width="${w}" height="${h}" fill="url(#shade)"/><g font-family="Arial,Helvetica,sans-serif"><text x="${w * 0.06}" y="${h * 0.1}" fill="#fff" font-size="${tall ? 16 : 22}" letter-spacing="5">A BIRTHDAY ORIGINAL</text><text x="${w * 0.06}" y="${h * 0.68}" fill="${light}" font-size="${tall ? 65 : 92}" font-weight="900" letter-spacing="-4">${phrases[0]}</text><text x="${w * 0.06}" y="${h * 0.81}" fill="${light}" font-size="${tall ? 65 : 92}" font-weight="900" letter-spacing="-4">${phrases[1]}</text><text x="${w * 0.065}" y="${h * 0.91}" fill="#fff" font-size="${tall ? 16 : 24}" letter-spacing="4">PERSON ${number} · WISH ${number}</text><text x="${w * 0.93}" y="${h * 0.105}" text-anchor="end" fill="#fff" opacity=".65" font-size="${tall ? 25 : 36}" font-weight="700">${number}</text></g></svg>`;
}

function heroSvg(mobile = false) {
  const w = mobile ? 1000 : 2560,
    h = mobile ? 1600 : 1440;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><radialGradient id="bg"><stop stop-color="#652721"/><stop offset=".55" stop-color="#281518"/><stop offset="1" stop-color="#0c0d11"/></radialGradient><linearGradient id="metal" x1="0" y1="0" x2="1" y2=".75"><stop stop-color="#fff1cf"/><stop offset=".16" stop-color="#b28a60"/><stop offset=".34" stop-color="#f9e0b8"/><stop offset=".51" stop-color="#6e392e"/><stop offset=".68" stop-color="#caa277"/><stop offset="1" stop-color="#5a2f2b"/></linearGradient><linearGradient id="fade"><stop stop-color="#0c0d11"/><stop offset=".65" stop-color="#0c0d11" stop-opacity="0"/></linearGradient><filter id="blur"><feGaussianBlur stdDeviation="50"/></filter></defs><rect width="${w}" height="${h}" fill="#0c0d11"/><ellipse cx="${w * 0.76}" cy="${h * 0.4}" rx="${w * 0.6}" ry="${h * 0.7}" fill="url(#bg)"/><ellipse cx="${w * 0.83}" cy="${h * 0.52}" rx="${w * 0.26}" ry="${h * 0.35}" fill="#b14b30" opacity=".13" filter="url(#blur)"/><g transform="translate(${mobile ? -60 : 550} ${mobile ? 90 : -80}) rotate(-11 ${w * 0.6} ${h * 0.5})"><text x="${w * 0.24}" y="${h * 0.8}" font-family="Georgia,Times New Roman,serif" font-size="${mobile ? 1020 : 1250}" font-weight="400" font-style="italic" letter-spacing="-${mobile ? 130 : 180}" fill="#000" opacity=".38" transform="translate(18 22)">20</text><text x="${w * 0.24}" y="${h * 0.8}" font-family="Georgia,Times New Roman,serif" font-size="${mobile ? 1020 : 1250}" font-weight="400" font-style="italic" letter-spacing="-${mobile ? 130 : 180}" fill="url(#metal)">20</text></g><g fill="none" stroke="#e8c6a1"><ellipse cx="${w * 0.79}" cy="${h * 0.48}" rx="${w * 0.42}" ry="${h * 0.15}" transform="rotate(-32 ${w * 0.79} ${h * 0.48})" opacity=".27" stroke-width="2"/><ellipse cx="${w * 0.81}" cy="${h * 0.48}" rx="${w * 0.44}" ry="${h * 0.16}" transform="rotate(-32 ${w * 0.81} ${h * 0.48})" opacity=".08"/></g><rect width="${w}" height="${h}" fill="url(#fade)"/><g fill="#efc7a4" opacity=".5">${Array.from({ length: 30 }, (_, i) => `<circle cx="${(i * 347 + 251) % w}" cy="${(i * 193 + 78) % h}" r="${(i % 3) + 0.5}"/>`).join('')}</g></svg>`;
}

const defaultDedication =
  'Here’s to the little things that make you, you.\n\nThe laughter that stays long after the moment. The people who feel like home. The stories we are still writing.\n\nTwenty years of you. And so much more to come.\n\nHappy birthday, Divisha. This little corner of the world is yours.';

await put('content/dedication.md', `${defaultDedication}\n`);
await put(
  'content/site.json',
  JSON.stringify(
    {
      wordmark: 'NETFLIX',
      recipient: 'Divisha',
      age: 20,
      heroArtwork: '/artwork/brand/hero.svg',
      heroMobileArtwork: '/artwork/brand/hero-mobile.svg',
      finalePhotos: [],
      dedication: defaultDedication,
    },
    null,
    2,
  ) + '\n',
);
await put(
  'content/profiles.json',
  JSON.stringify(
    [
      {
        id: 'divisha',
        name: 'Divisha',
        avatar: '/artwork/profiles/divisha.svg',
        mood: 'Classic cinema',
        tagline: '',
        heroEyebrow: 'BIRTHDAY ORIGINAL',
        heroTitle: 'DIVISHA: THE ORIGINAL',
        heroArtwork: '/artwork/brand/divisha-hero.svg',
        heroMobileArtwork: '/artwork/brand/divisha-hero-mobile.svg',
        heroDescription: 'Birthday messages from family and friends.',
      },
      {
        id: 'divu',
        name: 'Divu',
        avatar: '/artwork/profiles/divu.svg',
        mood: 'Playful collage',
        tagline: '',
        heroEyebrow: 'BIRTHDAY ORIGINAL',
        heroTitle: 'THE DIVU: ERA',
        heroArtwork: '/artwork/brand/divu-hero.svg',
        heroMobileArtwork: '/artwork/brand/divu-hero-mobile.svg',
        heroDescription: 'Wishes, clips and memories from your people.',
      },
      {
        id: 'divv',
        name: 'Divv',
        avatar: '/artwork/profiles/divv.svg',
        mood: 'After hours',
        tagline: '',
        heroEyebrow: 'BIRTHDAY ORIGINAL',
        heroTitle: 'DIVV: AFTER HOURS',
        heroArtwork: '/artwork/brand/divv-hero.svg',
        heroMobileArtwork: '/artwork/brand/divv-hero-mobile.svg',
        heroDescription: 'A birthday collection, in twenty parts.',
      },
    ],
    null,
    2,
  ) + '\n',
);

const defaults = Array.from({ length: 20 }, (_, i) => ({
  id: `person-${String(i + 1).padStart(2, '0')}`,
  contributorName: `Person ${String(i + 1).padStart(2, '0')}`,
  relationship: '',
  aliases: [],
  movieTitle: `Birthday Original ${String(i + 1).padStart(2, '0')}`,
  synopsis:
    'A little laughter, a few memories, and a birthday wish made just for Divisha. This premiere is on its way.',
  tags: [],
  displayOrder: i + 1,
  photoDurationSeconds: 5,
  photoCaptions: {},
}));
await put('content/people.json', JSON.stringify(defaults, null, 2) + '\n');
const people = await readJson(path.join(ROOT, 'content/people.json'));
const validation = validatePeople(people);
if (validation.length) throw new Error(validation.join('\n'));
for (const [i, person] of people.entries()) {
  for (const [folder, title, text] of [
    [
      'videos',
      'ADD-VIDEOS-HERE',
      'Add original video clips here. Name them 01-birthday-wish.mov, 02-memory.mp4, and so on. Numeric prefixes determine order. Keep this folder ID permanent.',
    ],
    [
      'photos',
      'ADD-PHOTOS-HERE',
      'Add photographs here. Name them 01-memory.jpg, 02-holiday.png, and so on. They follow the video clips in the movie. Defaults to five seconds each.',
    ],
    [
      'artwork',
      'ADD-OPTIONAL-COVER-HERE',
      'Optional: add one high-resolution cover.jpg. The preparation script creates landscape and portrait artwork using contain-fit; an SVG placeholder remains available.',
    ],
    [
      'captions',
      'ADD-OPTIONAL-CAPTIONS-HERE',
      'Optional: add one UTF-8 captions.vtt containing WEBVTT captions timed to the final combined movie. No automatic transcription is performed.',
    ],
  ])
    await put(
      `media-inbox/people/${person.id}/${folder}/${title}.md`,
      `# ${person.contributorName}: ${folder}\n\n${text}\n\nRun \`npm run media:check\`, then \`npm run media:prepare\` from the project root. See ASSET-GUIDE.md.\n`,
    );
  await put(
    `media-inbox/people/${person.id}/notes.md`,
    `# ${person.id}\n\nContributor: ${person.contributorName}\nRelationship: to be supplied\n\nAdd personal notes, preferred title, clip trims, or preview ideas here. Notes are never deployed. Put actual metadata in content/people.json.\n`,
  );
  await put(`public/artwork/placeholders/${person.id}.svg`, posterSvg(i + 1));
  await put(`public/artwork/placeholders/${person.id}-tall.svg`, posterSvg(i + 1, true));
}

await put('public/artwork/brand/hero.svg', heroSvg());
await put('public/artwork/brand/hero-mobile.svg', heroSvg(true));
for (const [index, id] of ['divisha', 'divu', 'divv'].entries()) {
  const colors = [
    ['#bd1d35', '#6a0a28'],
    ['#357d76', '#103f47'],
    ['#c49554', '#57412e'],
  ][index];
  const glyph =
    index === 0
      ? '<path d="M65 78C65 54 88 49 100 67C112 49 135 54 135 78C135 96 100 119 100 119S65 96 65 78Z" fill="#ffe1e7"/>'
      : index === 1
        ? '<circle cx="74" cy="76" r="7" fill="#dcf2db"/><circle cx="126" cy="76" r="7" fill="#dcf2db"/><path d="M65 111Q100 146 135 111" fill="none" stroke="#dcf2db" stroke-width="8" stroke-linecap="round"/>'
        : '<path d="M100 43L111 77L147 78L118 100L128 135L100 114L72 135L82 100L53 78L89 77Z" fill="#ffe5af"/>';
  await put(
    `public/artwork/profiles/${id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient></defs><rect width="200" height="200" rx="8" fill="url(#g)"/><circle cx="170" cy="22" r="82" fill="#fff" opacity=".04"/><circle cx="16" cy="201" r="100" fill="#000" opacity=".1"/>${glyph}<text x="100" y="174" text-anchor="middle" fill="#fff" opacity=".4" font-family="Arial,sans-serif" font-size="12" letter-spacing="5">${escapeXml(id.toUpperCase())}</text></svg>`,
  );
}
for (const folder of ['profile-photos', 'hero-photos', 'finale-photos', 'music'])
  await put(
    `media-inbox/shared/${folder}/ADD-FILES-HERE.md`,
    `# ${folder}\n\nAdd your original files here. See ASSET-GUIDE.md for preparing shared artwork and configuring the website. These originals are never deployed.\n`,
  );
await put(
  'public/favicon.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="12" fill="#141414"/><path d="M22 14H34L58 66H45Z" fill="#e50914"/><path d="M22 14H34V66H22ZM46 14H58V66H46Z" fill="#b20710"/></svg>',
);
await put(
  'public/share-card.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#101014"/><text x="600" y="270" text-anchor="middle" fill="#e50914" font-family="Arial,sans-serif" font-size="96" font-weight="900" letter-spacing="9">NETFLIX</text><text x="600" y="355" text-anchor="middle" fill="#eee" font-family="Arial,sans-serif" font-size="28" letter-spacing="6">SOMETHING SPECIAL IS WAITING.</text></svg>',
);
const current = await readJson(path.join(ROOT, 'src/generated/catalog.json'), { movies: [] });
const movies = people.map(
  (person) =>
    current.movies.find((movie) => movie.id === person.id && movie.status === 'ready') ?? {
      id: person.id,
      contributorName: person.contributorName,
      relationship: person.relationship,
      aliases: person.aliases ?? [],
      movieTitle: person.movieTitle,
      synopsis: person.synopsis,
      tags: person.tags ?? [],
      displayOrder: person.displayOrder,
      status: 'pending',
      revision: 'placeholder',
      ...placeholderPaths(person.id),
      duration: 0,
      sources: {},
      photos: [],
      chapters: [],
    },
);
await writeJson(path.join(ROOT, 'src/generated/catalog.json'), { movies });
await writeJson(path.join(ROOT, 'public/catalog.json'), { movies });
console.log(
  `Scaffold ready: ${people.length} contributor folders, posters, shared folders, and catalog. Existing content and originals preserved.`,
);
