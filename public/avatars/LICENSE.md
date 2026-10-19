# Default avatars

`avatar-01.svg` … `avatar-15.svg` are static SVGs generated once with
[Boring Avatars](https://boringavatars.com/) (`boring-avatars` 2.0.4, `beam` variant). The package
is **not** a TripShare dependency; only the rendered files are committed.

## How they were generated (M9-F3, 2026-10-20)

1. `npm pack boring-avatars --ignore-scripts` in an empty scratch directory outside the repository
   (tarball sha1 `568524684aa15582248821a1c9c1e9ca81432f30`). The bundle (`dist/index.js`) was read
   first: it imports only `react` and does no I/O.
2. A one-off Node script rendered `<Avatar variant="beam" size={36} square={false} title={false} />`
   with `react-dom/server` `renderToStaticMarkup` and the TripShare palette from
   `src/shared/ui/destination-mark.tsx`: `#204ecf`, `#f26749`, `#ea9836`, `#83a5f2`, `#fcded6`.
3. Names `TripShare traveler 1`, `2`, … were tried in order and kept when they added a new look
   (background, shape, colour and mouth), at most three per colour pairing, until 15 were chosen:
   `avatar-01`…`06` = names 1–6, `07`…`10` = 15–18, `11`…`15` = 40–44.
4. React's generated mask id was replaced with `m`. Each file keeps `viewBox="0 0 36 36"` and has
   no scripts, styles, links or external references.

The app picks one file per person from a hash of the user id (or name) in
`src/shared/ui/avatar.tsx`; no name is stored in the SVGs.

## Licence

MIT License

Copyright (c) 2021 boringdesigners

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
