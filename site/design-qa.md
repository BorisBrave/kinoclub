# Design QA — Киноклуб

final result: passed

## Accepted user corrections — 13 December 2026

- The selected design is retained. The user explicitly requested uncropped posters, smoother card-back artwork without white/grey grain, dated selections instead of numbered rounds, and content filters instead of a status dropdown. These intentional changes supersede the corresponding details in the original generated mock.
- Poster images now use `object-fit: contain` in the reveal, catalog and history. Browser inspection confirmed all three reveal posters loaded and fit=contain; the full poster artwork, including the Tokyo Sonata title, is visible. Side space deliberately blends with the charcoal page rather than cropping the image.
- ImageGen edited the original green/orange/blue raster backs, preserving their circle motif while removing the noisy texture. New assets: `public/assets/card-green-v2.webp`, `card-orange-v2.webp`, `card-blue-v2.webp`, each 1024 × 1536, saved losslessly at native dimensions. The prompt set asked for flat solid charcoal, smooth coloured concentric arcs, no grain, noise, gradients, words or borders. Built-in ImageGen was used; no vector/CSS replacement was introduced. Source originals remain in the local `.cache/design-source/` directory.
- The visible heading, history title and ballot text use the original selection creation date, not today's date. Winner selection date is displayed separately. Calendar intervals are computed in Europe/Moscow, including midnight boundaries.
- Genre/decade/country/duration filters and old/new, short/long, title/rating/rank sorting work together. The status select is absent (browser locator count 0). Watched is a separate checkbox; badges remain on film cards.
- Browser combined-filter check: Animation + 2010–2019 + 91–120 minutes produced 7 films; adding Japan produced 3, with descending runtime sorting. Search/filter reset and checkbox were exercised. No horizontal overflow at CSS width 390 (client/scroll width 378, scrollbar excluded).
- Evidence: `qa/revised-closed.png`, `qa/revised-posters.png`, `qa/revised-mobile-filters.png`. Browser zoom is 130% (devicePixelRatio≈1.3); viewport controls were adjusted to obtain CSS sizes, and clip extents account for the capture backend's density scaling. These captures are used to verify the requested asset/content corrections, not to assert pixel-identical coordinates to the previous 100% reference capture.
- Focused before/after comparison opened together: `qa/poster-correction-comparison.png`. Both regions show the same Tokyo Sonata poster frame, with capture-size normalization. The old frame crops the bottom of the title; the revised frame contains the whole poster and blends its side space with the page background. This verifies the actual reported image defect in addition to the DOM fit check.
- Prior full-view and focused comparisons remain the layout baseline. No P0/P1/P2 regressions were found in the changed areas. The updated cards retain their original arrangement, colors and flip behavior; user-requested date labels and filters are intentional content changes. Eight Node tests pass, including composed filters, duration boundaries, exclusion of watched films, eligibility of losing candidates, and Moscow calendar intervals.

## Source and rendered evidence

- Source visual truth: `C:/Users/BB/.codex/generated_images/01a26ff2-a8c6-7bd1-8af5-2fc00fa3eb14/exec-80fc6da2-8d5b-4f3d-80fe-98f2d2e3f5ba.png` (selected second mockup).
- Local implementation: `http://127.0.0.1:4174/#round`.
- Source pixels: 1487 × 1058.
- Browser CSS viewport: 1488 × 1058. Client width is 1473 because of the browser scrollbar; captured screenshot pixels: 1473 × 1047. For comparison, the source was proportionally normalized to that screenshot extent; no layout claims are based on the 1% capture-size difference.
- Same state: first and second cards closed, third card revealed. Mockup film differs from actual published random candidate; real films intentionally replace mock data. No fabricated movie or watched-history data was published to reproduce the mockup.
- Initial implementation: `qa/desktop-initial.png`; combined initial source/rendered comparison: `qa/comparison-initial.jpg`.
- Revised implementation: `qa/desktop-final.png`; combined final source/rendered comparison: `qa/comparison-final.jpg`.
- Focused source/rendered comparison: `qa/header-comparison.jpg` (header and title region), opened alongside the full comparison. This region makes the typography and navigation adjustments readable.
- Additional rendered states: `qa/movie-dialog.png`, `qa/mobile-round.png`, `qa/mobile-catalog.png`. QA images remain local and are ignored by Git.

## Findings and comparison history

1. Initial P2: typography and primary-action scale were materially smaller than the selected source. Heading, introduction, movie metadata and button appeared less prominent. Evidence: `comparison-initial.jpg`.
   Fix: bundled Manrope Variable locally, increased desktop heading/introduction and metadata sizes, expanded primary button to 480px minimum, aligned page width and navigation spacing to the reference. Final visual comparison in `comparison-final.jpg` and `header-comparison.jpg` confirms consistent hierarchy, three-column proportions, CTA and progress-strip placement.
2. Initial accessibility issue: focus remained on the hidden back of a revealed card. Fix: focus moves to the revealed film button. Verified in the rendered accessibility tree after opening card three: focused element is “О фильме «Токийская соната»”; closed back is absent from accessible content.
3. During functional inspection the catalog version displayed one day early because a localized date string passed through UTC conversion. Fix: catalog version stored as ISO calendar date `2026-12-07`; explicit Moscow date formatting. Correct date confirmed in the browser catalog.
4. Mobile introduction lost a space when its line break was hidden. Added an explicit separating space.

No actionable P0/P1/P2 visual findings remain.

## Required fidelity surfaces

- Fonts and typography: local Manrope Variable with Cyrillic; strong sans-serif headline, readable secondary text and consistent hierarchy. Source generated typography is approximated by a real web font. Minor character-width differences are P3.
- Spacing and layout rhythm: dark full-page surface, simple header/navigation, large title with a divided intro, three equal portrait card columns, centered reveal control and flat progress strip. Mobile uses a single vertical card column. No nested dashboard cards were added.
- Colors and tokens: charcoal `#14181c`, off-white foreground, emerald `#27cd86`, orange `#f08a32`, blue `#43a4e8`, muted slate text. Focus states and controls remain visible.
- Images and asset fidelity: actual Letterboxd poster URLs, tested loaded; original generated raster card backs preserve the mockup's concentric-circle motif. Raster brand mark, Phosphor library icons, and optimized WebP backs are used. No CSS-drawn substitutes were used for the image assets. Minor generated circle placement/tint differences are P3.
- Copy and content: Russian product labels; truthful empty/pending states; no invented votes, reviews or watched films. First three films have Russian summaries and sourced awards. Other catalog films have original titles and brief English synopsis excerpts; these are an explicitly documented content limitation, not a visual defect.

## Browser checks

- Card three opens individually; open-all reveals remaining two with staggered animation.
- Open-all changes to copying/Telegram action; replay closes cards without changing candidate IDs.
- Reload retains local reveal state and the same three shared films.
- Native modal opens with poster, year, director, genres, runtime, rating, Russian annotation and sourced award. Escape closes it; focus is restored by the native dialog.
- Clipboard action visibly reports successful copying. Clipboard inspection through the browser wrapper did not expose text, so the separate clipboard-read mechanism is not asserted as verified.
- Catalog search by director and original title, no-results/reset, genre filter, runtime sorting, grid/list switching and “show 60 more” tested. Rendered count increased from 60 to 120.
- History navigation and pending round display tested. Lifecycle, winner exclusion and prior-round updates are covered by Node tests; a completed-round visual was not fabricated in the real club data.
- Mobile tested at 390 × 844: round scrollWidth 390 and catalog client/scrollWidth 375 within a 390px viewport. No horizontal overflow; all three front panels report no overflowing captions.
- Browser warning/error log inspection: none reported in final session.
- No live GitHub Actions run or deployment is claimed: no remote repository is configured.

## Validation and follow-up

- Six Node tests pass: metadata completeness, nonrepeating draw/exclusions, complete lifecycle, invalid input rejection, older-round updates, catalog filtering/sorting.
- Production Vite build succeeds. Relative base paths support a GitHub Pages repository subpath.
- P3 only: generated card motifs and font letter widths do not reproduce the raster mock pixel for pixel.
- Restore normal browser viewport and leave the local preview open for the user.

## 2026-12-13 — Supabase voting update

The earlier deployment notes above describe the initial prototype. GitHub Pages and Supabase are now configured; README documents the live architecture.

- 18 Node tests pass, including the adaptive IMDb vote thresholds, animation inclusion and documentary exclusion.
- PostgreSQL integration assertions pass inside a rolled-back transaction: permissions, single ballot per member, closed/stale ballot rejection, ties, winner exclusion, reroll plurality, two Letterboxd plus one eligible IMDb film, confirmation and weight settlement.
- All six generated PINs were verified against the actual Edge Function; Boris receives organizer permissions. Anonymous voting is rejected. Test reads do not disclose PIN hashes or session hashes.
- Supabase security/performance/health checks completed with no warning-level issues.
- Desktop browser check confirms reveal animation, the third film's poster/directors/synopsis/IMDb score and source links, login, four voting options, participant weights and organizer-only controls. No test votes were left in the club.
- Vite production build succeeds. PINs are absent from tracked source and remain only in the encrypted ignored local backup.
