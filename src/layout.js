// Where the tiles go. The page and the CPU preview share it, and COBSTAT.cob is
// told the result (TILES-ACROSS, TILE-W, TILE-H), so the HTML links over the
// canvas line up with the tiles the shader draws.
export const TARGET_WIDTH = 240;   // CSS pixels a tile would like to be
export const ASPECT = 0.52;        // height over width

export function layout(cssWidth, count) {
  const across = Math.max(1, Math.floor(cssWidth / TARGET_WIDTH));
  const tileW = cssWidth / across, tileH = Math.round(Math.max(118, tileW * ASPECT));
  const rows = Math.max(1, Math.ceil(count / across));
  return { across, rows, tileW, tileH, height: rows * tileH };
}
