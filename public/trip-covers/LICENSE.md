# Trip covers

`cover-01.svg` … `cover-15.svg` are static SVGs generated once with
[Boring Avatars](https://boringavatars.com/) (`boring-avatars` 2.0.4, `marble` variant). The
package is **not** a TripShare dependency; only the rendered files are committed.

## How they were generated (M9-F4, 2026-10-20)

1. The same reviewed `boring-avatars` 2.0.4 tarball as `public/avatars/` (`npm pack boring-avatars
   --ignore-scripts` in an empty scratch directory outside the repository, tarball sha1
   `568524684aa15582248821a1c9c1e9ca81432f30`; the bundle imports only `react` and does no I/O).
2. A one-off Node script rendered `<Avatar variant="marble" size={80} square title={false} />` with
   `react-dom/server` `renderToStaticMarkup` and the TripShare palette from
   `src/shared/ui/destination-mark.tsx`: `#204ecf`, `#f26749`, `#ea9836`, `#83a5f2`, `#fcded6`.
3. Names `TripShare cover 1` … `15` were rendered, three per background colour, and numbered so
   neighbouring covers start from different colours: `cover-01`…`05` = names 3, 2, 1, 5, 4;
   `06`…`10` = 8, 7, 6, 10, 9; `11`…`15` = 12, 13, 14, 15, 11.
4. React's generated ids were replaced with `m` (mask) and `f` (blur filter). Each file keeps
   `viewBox="0 0 80 80"`, is square (no rounded mask) and has no scripts, `<style>` elements, links
   or external references; the only inline style is the artwork's `mix-blend-mode:overlay`.

`DestinationMark` (`src/shared/ui/destination-mark.tsx`) picks one file from a hash of the
normalized destination and crops it with `object-cover`; no destination name is stored in the SVGs.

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
