(function (global) {
  "use strict";

  const font = global.BlockTypeGlyphs;
  if (!font) throw new Error("glyphs.js must be loaded before core.js");

  const CELL = Object.freeze({
    BLOCK: "block",
    SLAB_TOP: "slab_top",
    SLAB_BOTTOM: "slab_bottom",
    STAIR_UP_LEFT: "stair_up_left",
    STAIR_UP_RIGHT: "stair_up_right",
    STAIR_DOWN_LEFT: "stair_down_left",
    STAIR_DOWN_RIGHT: "stair_down_right",
  });

  const MIRROR_CELL = Object.freeze({
    [CELL.BLOCK]: CELL.BLOCK,
    [CELL.SLAB_TOP]: CELL.SLAB_TOP,
    [CELL.SLAB_BOTTOM]: CELL.SLAB_BOTTOM,
    [CELL.STAIR_UP_LEFT]: CELL.STAIR_UP_RIGHT,
    [CELL.STAIR_UP_RIGHT]: CELL.STAIR_UP_LEFT,
    [CELL.STAIR_DOWN_LEFT]: CELL.STAIR_DOWN_RIGHT,
    [CELL.STAIR_DOWN_RIGHT]: CELL.STAIR_DOWN_LEFT,
  });

  const FONT_STYLES = Object.freeze(["classic", "bold", "outline", "italic"]);
  const DETAIL_MODES = Object.freeze(["blocks", "slabs", "stairs", "all"]);

  const clamp = (value, min, max, fallback) => {
    const parsed = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(parsed) ? Math.round(parsed) : fallback));
  };

  function normalizeText(value) {
    return String(value ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\t/g, "    ")
      .replace(/\u00a0/g, " ")
      .replace(/…/g, "...")
      .toLocaleUpperCase("ru-RU");
  }

  function unsupportedCharacters(value) {
    const unsupported = new Set();
    for (const character of Array.from(normalizeText(value))) {
      if (character !== "\n" && !font.glyphs[character]) unsupported.add(character);
    }
    return Array.from(unsupported);
  }

  function sourcePixel(bitmap, targetX, targetY, glyphWidth, glyphHeight) {
    const sourceX = Math.min(font.width - 1, Math.floor(((targetX + 0.5) / (glyphWidth * 2)) * font.width));
    const sourceY = Math.min(font.height - 1, Math.floor(((targetY + 0.5) / (glyphHeight * 2)) * font.height));
    return Boolean((bitmap[sourceY] >>> (font.width - 1 - sourceX)) & 1);
  }

  function classifyCell(quarters, detailMode) {
    const [topLeft, topRight, bottomLeft, bottomRight] = quarters;
    const count = quarters.filter(Boolean).length;
    if (count === 0) return null;
    if (detailMode === "blocks" || count === 4) return CELL.BLOCK;

    const slabsEnabled = detailMode === "slabs" || detailMode === "all";
    const stairsEnabled = detailMode === "stairs" || detailMode === "all";
    if (slabsEnabled && topLeft && topRight && !bottomLeft && !bottomRight) return CELL.SLAB_TOP;
    if (slabsEnabled && !topLeft && !topRight && bottomLeft && bottomRight) return CELL.SLAB_BOTTOM;

    if (stairsEnabled && count === 3) {
      if (!topRight) return CELL.STAIR_UP_LEFT;
      if (!topLeft) return CELL.STAIR_UP_RIGHT;
      if (!bottomRight) return CELL.STAIR_DOWN_LEFT;
      if (!bottomLeft) return CELL.STAIR_DOWN_RIGHT;
    }

    // A resized diagonal often crosses two opposite quarters. A stair is the
    // closest placeable Minecraft element and keeps that diagonal continuous.
    if (stairsEnabled && topLeft && bottomRight && !topRight && !bottomLeft) {
      return CELL.STAIR_UP_LEFT;
    }
    if (stairsEnabled && topRight && bottomLeft && !topLeft && !bottomRight) {
      return CELL.STAIR_UP_RIGHT;
    }

    return CELL.BLOCK;
  }

  function createQuarterGrid(bitmap, glyphWidth, glyphHeight) {
    const quarterWidth = glyphWidth * 2;
    const quarterHeight = glyphHeight * 2;
    return Array.from({ length: quarterHeight }, (_, y) =>
      Array.from({ length: quarterWidth }, (_, x) =>
        sourcePixel(bitmap, x, y, glyphWidth, glyphHeight),
      ),
    );
  }

  function boldQuarterGrid(grid) {
    const height = grid.length;
    const width = grid[0]?.length || 0;
    const result = Array.from({ length: height }, () => Array(width).fill(false));
    const neighbours = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];

    grid.forEach((row, y) => row.forEach((occupied, x) => {
      if (!occupied) return;
      neighbours.forEach(([dx, dy]) => {
        const targetX = x + dx;
        const targetY = y + dy;
        if (targetX >= 0 && targetX < width && targetY >= 0 && targetY < height) {
          result[targetY][targetX] = true;
        }
      });
    }));
    return result;
  }

  function outlineQuarterGrid(grid) {
    const height = grid.length;
    const width = grid[0]?.length || 0;
    return grid.map((row, y) => row.map((occupied, x) => {
      if (!occupied) return false;
      return y === 0 || y === height - 1 || x === 0 || x === width - 1
        || !grid[y - 1][x] || !grid[y + 1][x]
        || !row[x - 1] || !row[x + 1];
    }));
  }

  function italicQuarterGrid(grid) {
    const height = grid.length;
    const width = grid[0]?.length || 0;
    if (width < 2 || height < 2) return grid.map((row) => row.slice());

    // Reserve a narrow horizontal band for the shear so upper rows can lean
    // right without changing the configured glyph dimensions.
    const maxShift = Math.min(width - 1, Math.max(1, Math.round(width * 0.14)));
    const contentWidth = width - maxShift;
    const result = Array.from({ length: height }, () => Array(width).fill(false));

    grid.forEach((row, y) => {
      const shift = Math.round(maxShift * (height - 1 - y) / (height - 1));
      row.forEach((occupied, x) => {
        if (!occupied) return;
        const compressedX = contentWidth === 1
          ? 0
          : Math.round((x / (width - 1)) * (contentWidth - 1));
        result[y][compressedX + shift] = true;
      });
    });
    return result;
  }

  function styleQuarterGrid(grid, fontStyle) {
    if (fontStyle === "bold") return boldQuarterGrid(grid);
    if (fontStyle === "outline") return outlineQuarterGrid(grid);
    if (fontStyle === "italic") return italicQuarterGrid(grid);
    return grid;
  }

  function rasterGlyph(character, glyphWidth, glyphHeight, detailMode, fontStyle = "classic") {
    const bitmap = font.glyphs[character] || font.glyphs[font.fallback];
    const safeFontStyle = FONT_STYLES.includes(fontStyle) ? fontStyle : "classic";
    const quarters = styleQuarterGrid(createQuarterGrid(bitmap, glyphWidth, glyphHeight), safeFontStyle);
    return Array.from({ length: glyphHeight }, (_, y) =>
      Array.from({ length: glyphWidth }, (_, x) => {
        const qx = x * 2;
        const qy = y * 2;
        return classifyCell([
          quarters[qy][qx],
          quarters[qy][qx + 1],
          quarters[qy + 1][qx],
          quarters[qy + 1][qx + 1],
        ], detailMode);
      }),
    );
  }

  function countCells(matrix) {
    const counts = { blocks: 0, slabs: 0, stairs: 0, total: 0 };
    matrix.forEach((row) => row.forEach((cell) => {
      if (!cell) return;
      counts.total += 1;
      if (cell === CELL.BLOCK) counts.blocks += 1;
      else if (cell === CELL.SLAB_TOP || cell === CELL.SLAB_BOTTOM) counts.slabs += 1;
      else counts.stairs += 1;
    }));
    return counts;
  }

  function renderText(value, options = {}) {
    const normalized = normalizeText(value);
    const fontStyle = FONT_STYLES.includes(options.fontStyle) ? options.fontStyle : "classic";
    if (!normalized.length) {
      return { normalized, matrix: [], width: 0, height: 0, counts: countCells([]), unsupported: [], fontStyle };
    }

    const glyphWidth = clamp(options.glyphWidth, 3, 24, 7);
    const glyphHeight = clamp(options.glyphHeight, 5, 32, 10);
    const letterSpacing = clamp(options.letterSpacing, 0, 12, 1);
    const lineSpacing = clamp(options.lineSpacing, 0, 12, 2);
    const detailMode = DETAIL_MODES.includes(options.detailMode) ? options.detailMode : "all";
    const spaceWidth = Math.max(2, Math.round(glyphWidth * 0.58));
    const lines = normalized.split("\n");
    const characterWidth = (character) => character === " " ? spaceWidth : glyphWidth;
    const lineWidths = lines.map((line) => {
      const characters = Array.from(line);
      return characters.reduce((sum, character) => sum + characterWidth(character), 0) + Math.max(0, characters.length - 1) * letterSpacing;
    });
    const width = Math.max(0, ...lineWidths);
    const height = lines.length * glyphHeight + Math.max(0, lines.length - 1) * lineSpacing;
    const matrix = Array.from({ length: height }, () => Array(width).fill(null));
    const glyphCache = new Map();

    lines.forEach((line, lineIndex) => {
      let offsetX = 0;
      const offsetY = lineIndex * (glyphHeight + lineSpacing);
      Array.from(line).forEach((character, characterIndex, characters) => {
        const cellWidth = characterWidth(character);
        if (character !== " ") {
          const cacheKey = font.glyphs[character] ? character : font.fallback;
          if (!glyphCache.has(cacheKey)) {
            glyphCache.set(cacheKey, rasterGlyph(cacheKey, glyphWidth, glyphHeight, detailMode, fontStyle));
          }
          const glyph = glyphCache.get(cacheKey);
          glyph.forEach((row, y) => row.forEach((cell, x) => {
            if (cell) matrix[offsetY + y][offsetX + x] = cell;
          }));
        }
        offsetX += cellWidth;
        if (characterIndex < characters.length - 1) offsetX += letterSpacing;
      });
    });

    if (options.mirror) {
      matrix.forEach((row) => {
        row.reverse();
        for (let index = 0; index < row.length; index += 1) {
          if (row[index]) row[index] = MIRROR_CELL[row[index]];
        }
      });
    }

    return {
      normalized,
      matrix,
      width,
      height,
      counts: countCells(matrix),
      unsupported: unsupportedCharacters(value),
      glyphWidth,
      glyphHeight,
      fontStyle,
      detailMode,
    };
  }

  function safeFilename(value, extension) {
    const base = normalizeText(value).split("\n")[0]
      .replace(/[^0-9A-ZА-ЯЁ]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .toLocaleLowerCase("ru-RU") || "nadpis";
    return `${base}.${extension}`;
  }

  global.BlockTypeCore = Object.freeze({
    CELL,
    normalizeText,
    unsupportedCharacters,
    classifyCell,
    rasterGlyph,
    renderText,
    safeFilename,
  });
})(typeof window !== "undefined" ? window : globalThis);
