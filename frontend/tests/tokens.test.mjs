import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const GLOBALS_PATH = path.join(TESTS_DIR, "..", "app", "globals.css");
const css = readFileSync(GLOBALS_PATH, "utf8");

const LEGACY_COLORS = [
  "#f7f7f5",
  "#ecebe7",
  "#dad8d1",
  "#bfbcb2",
  "#9c988c",
  "#7d796e",
  "#635f56",
  "#4e4b44",
  "#383631",
  "#24231f",
  "#161512",
  "#eef4fa",
  "#d9e6f3",
  "#b6cde6",
  "#87acd3",
  "#5585bb",
  "#3567a0",
  "#285283",
  "#22436b",
  "#1f3959",
  "#1c304a",
  "#121f31",
  "#fff6ed",
  "#ffead4",
  "#ffd1a8",
  "#ffb070",
  "#ff8a3d",
  "#f76b15",
  "#e0520b",
  "#b93d0c",
  "#933212",
  "#772b12",
  "#401307",
];

function extractBlock(source, selector, startAt = 0) {
  const selectorIndex = source.indexOf(selector, startAt);
  assert.notEqual(selectorIndex, -1, `Bloco não encontrado: ${selector}`);

  const braceInSelector = selector.lastIndexOf("{");
  const openingBrace = braceInSelector >= 0
    ? selectorIndex + braceInSelector
    : source.indexOf("{", selectorIndex + selector.length);
  assert.notEqual(openingBrace, -1, `Abertura não encontrada: ${selector}`);

  let depth = 1;
  for (let index = openingBrace + 1; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(openingBrace + 1, index);
  }

  assert.fail(`Fechamento não encontrado: ${selector}`);
}

function parseTokens(block) {
  const tokens = new Map();
  const declaration = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;

  for (const match of block.matchAll(declaration)) {
    tokens.set(match[1], match[2].trim().replace(/\s+/g, " "));
  }

  return tokens;
}

function sortedEntries(tokens) {
  return [...tokens.entries()].sort(([left], [right]) => left.localeCompare(right));
}

function parseHex(value) {
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (!match) return null;

  const expanded = match[1].length === 3
    ? [...match[1]].map((character) => character.repeat(2)).join("")
    : match[1];

  return [0, 2, 4].map((offset) => Number.parseInt(expanded.slice(offset, offset + 2), 16));
}

function splitTopLevel(value) {
  const parts = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === "(") depth += 1;
    if (value[index] === ")") depth -= 1;
    if (value[index] === "," && depth === 0) {
      parts.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }

  parts.push(value.slice(start).trim());
  return parts;
}

function parseColorStop(stop) {
  const percentage = /\s+([\d.]+)%\s*$/.exec(stop);
  if (!percentage) return { expression: stop.trim(), weight: null };

  return {
    expression: stop.slice(0, percentage.index).trim(),
    weight: Number.parseFloat(percentage[1]),
  };
}

function mixColors(first, second, firstWeight, secondWeight) {
  const total = firstWeight + secondWeight;
  assert.ok(total > 0, "A soma dos pesos de color-mix deve ser positiva");

  return first.map((channel, index) => (
    (channel * firstWeight + second[index] * secondWeight) / total
  ));
}

function resolveExpression(expression, tokens, stack = new Set()) {
  const value = expression.trim();
  const direct = parseHex(value);
  if (direct) return direct;
  if (value.toLowerCase() === "black") return [0, 0, 0];
  if (value.toLowerCase() === "white") return [255, 255, 255];

  const variable = /^var\((--[a-z0-9-]+)\)$/i.exec(value);
  if (variable) return resolveToken(variable[1], tokens, stack);

  if (/^color-mix\(/i.test(value) && value.endsWith(")")) {
    const body = value.slice(value.indexOf("(") + 1, -1).trim();
    const prefix = /^in\s+srgb\s*,/i.exec(body);
    assert.ok(prefix, `Espaço de cor não suportado: ${value}`);

    const stops = splitTopLevel(body.slice(prefix[0].length));
    assert.equal(stops.length, 2, `color-mix deve ter duas cores: ${value}`);

    const first = parseColorStop(stops[0]);
    const second = parseColorStop(stops[1]);
    let firstWeight = first.weight;
    let secondWeight = second.weight;

    if (firstWeight === null && secondWeight === null) {
      firstWeight = 50;
      secondWeight = 50;
    } else if (firstWeight === null) {
      firstWeight = 100 - secondWeight;
    } else if (secondWeight === null) {
      secondWeight = 100 - firstWeight;
    }

    return mixColors(
      resolveExpression(first.expression, tokens, new Set(stack)),
      resolveExpression(second.expression, tokens, new Set(stack)),
      firstWeight,
      secondWeight,
    );
  }

  assert.fail(`Cor não suportada: ${value}`);
}

function resolveToken(name, tokens, stack = new Set()) {
  assert.ok(tokens.has(name), `Token ausente: ${name}`);
  assert.ok(!stack.has(name), `Ciclo de tokens detectado em ${name}`);

  const nextStack = new Set(stack);
  nextStack.add(name);
  return resolveExpression(tokens.get(name), tokens, nextStack);
}

function relativeLuminance(color) {
  const channels = color.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(first, second) {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function canonicalColor(color) {
  return color.map((channel) => Math.round(channel)).join(",");
}

function colorsInCss(source) {
  const colors = new Set();

  for (const match of source.matchAll(/#[\da-f]{3}(?:[\da-f]{3})?\b/gi)) {
    colors.add(canonicalColor(parseHex(match[0])));
  }

  for (const match of source.matchAll(/\brgba?\(([^)]+)\)/gi)) {
    const channels = match[1]
      .split("/")[0]
      .trim()
      .split(/[\s,]+/)
      .slice(0, 3)
      .map(Number);
    if (channels.length === 3 && channels.every(Number.isFinite)) {
      colors.add(canonicalColor(channels));
    }
  }

  return colors;
}

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function randomColor(random) {
  return Array.from({ length: 3 }, () => Math.floor(random() * 256));
}

function toHex(color) {
  return `#${color.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function assertColorClose(actual, expected, context) {
  actual.forEach((channel, index) => {
    assert.ok(
      Math.abs(channel - expected[index]) < 1e-9,
      `${context}: canal ${index} deveria ser ${expected[index]}, recebeu ${channel}`,
    );
  });
}

const lightTokens = parseTokens(extractBlock(css, ":root {"));
const systemDarkTokens = parseTokens(extractBlock(css, ":root:not([data-theme=\"light\"]) {"));
const explicitDarkTokens = parseTokens(extractBlock(css, ":root[data-theme=\"dark\"] {"));
const darkTokens = new Map([...lightTokens, ...explicitDarkTokens]);

test("importa tw-animate-css imediatamente depois do Tailwind", () => {
  assert.match(css, /^@import "tailwindcss";\r?\n@import "tw-animate-css";/);
});

test("declara os tokens industriais e aliases globais aprovados", () => {
  const expectedLight = new Map([
    ["--background", "#F4F4F3"],
    ["--surface", "#FFFFFF"],
    ["--primary", "#A51F2B"],
    ["--secondary", "#414141"],
    ["--accent", "#B77943"],
    ["--foreground", "#252525"],
    ["--border", "#DDDDDA"],
    ["--primary-foreground", "#FFFFFF"],
    ["--accent-foreground", "#252525"],
  ]);
  const expectedDark = new Map([
    ["--background", "#18191B"],
    ["--surface", "#25272A"],
    ["--primary", "#D64C58"],
    ["--secondary", "#A5A5A5"],
    ["--accent", "#D9A16F"],
    ["--foreground", "#F2F2F2"],
    ["--border", "#3D4043"],
    ["--primary-foreground", "#080809"],
    ["--accent-foreground", "#252525"],
  ]);

  for (const [token, expected] of expectedLight) {
    assert.equal(lightTokens.get(token), expected, `${token} no tema claro`);
  }
  for (const [token, expected] of expectedDark) {
    assert.equal(explicitDarkTokens.get(token), expected, `${token} no tema escuro`);
  }

  for (const token of [
    "--chart-1",
    "--chart-2",
    "--chart-3",
    "--chart-4",
    "--chart-5",
    "--sidebar",
    "--sidebar-foreground",
    "--sidebar-primary",
    "--sidebar-primary-foreground",
    "--sidebar-accent",
    "--sidebar-accent-foreground",
    "--sidebar-border",
    "--sidebar-ring",
  ]) {
    assert.ok(lightTokens.has(token), `Token global ausente: ${token}`);
  }

  assert.match(css, /--color-secondary:\s*var\(--secondary\);/);
  assert.match(css, /--color-primary-text:\s*var\(--primary-text\);/);
  assert.match(css, /\.text-primary\s*{\s*color:\s*var\(--primary-text\);\s*}/);
});

// Feature: frontend-melhorias-ui-ux, Property 1: Resolução de cores preserva a semântica.
// **Validates: Requirements 1.32**
test("resolve grafos de var() e color-mix(in srgb) para qualquer cor gerada", () => {
  const random = createRandom(0x71ac0123);

  for (let caseIndex = 0; caseIndex < 150; caseIndex += 1) {
    const first = randomColor(random);
    const second = randomColor(random);
    const firstWeight = 1 + Math.floor(random() * 99);
    const secondWeight = 1 + Math.floor(random() * 99);
    const namedColor = caseIndex % 2 === 0 ? "white" : "black";
    const namedRgb = namedColor === "white" ? [255, 255, 255] : [0, 0, 0];
    const tokens = new Map([
      ["--first", toHex(first)],
      ["--second", toHex(second)],
      ["--alias", "var(--first)"],
      ["--first-mix", `color-mix(in srgb, var(--alias) ${firstWeight}%, ${namedColor})`],
      ["--result", `color-mix(in srgb, var(--first-mix) ${secondWeight}%, var(--second))`],
    ]);

    const expectedFirstMix = mixColors(first, namedRgb, firstWeight, 100 - firstWeight);
    const expected = mixColors(expectedFirstMix, second, secondWeight, 100 - secondWeight);
    assertColorClose(resolveToken("--result", tokens), expected, `caso ${caseIndex}`);
  }
});

// Feature: frontend-melhorias-ui-ux, Property 2: A paleta anterior não aparece no CSS global.
// **Validates: Requirements 1.33**
test("não contém nenhuma cor da paleta anterior em hexadecimal ou rgb", () => {
  const presentColors = colorsInCss(css);

  for (const legacyColor of LEGACY_COLORS) {
    const canonicalLegacyColor = canonicalColor(parseHex(legacyColor));
    assert.ok(!presentColors.has(canonicalLegacyColor), `Cor anterior encontrada: ${legacyColor}`);
  }
});

// Feature: frontend-melhorias-ui-ux, Property 3: Os dois temas escuros são equivalentes.
// **Validates: Requirements 1.8, 1.35**
test("mantém os dois blocos escuros com os mesmos tokens e valores", () => {
  assert.deepEqual(sortedEntries(systemDarkTokens), sortedEntries(explicitDarkTokens));
});

// Feature: frontend-melhorias-ui-ux, Property 4: Todos os pares atendem ao contraste mínimo.
// **Validates: Requirements 1.36, 1.37, 1.38, 1.39**
test("atende aos contrastes mínimos nos temas claro e escuro", async (context) => {
  const textPairs = [
    ["--foreground", "--background"],
    ["--foreground", "--surface"],
    ["--muted", "--surface"],
    ["--muted", "--surface-muted"],
    ["--primary-foreground", "--primary"],
    ["--primary-foreground", "--primary-hover"],
    ["--primary-text", "--surface"],
  ];
  const controlPairs = [
    ["--border-input", "--surface"],
    ["--ring", "--surface"],
  ];

  for (const [themeName, tokens] of [["claro", lightTokens], ["escuro", darkTokens]]) {
    await context.test(themeName, () => {
      for (const [foreground, background] of textPairs) {
        const ratio = contrastRatio(
          resolveToken(foreground, tokens),
          resolveToken(background, tokens),
        );
        assert.ok(
          ratio >= 4.5,
          `${foreground}/${background} no tema ${themeName}: ${ratio.toFixed(2)} < 4.5`,
        );
      }

      for (const [foreground, background] of controlPairs) {
        const ratio = contrastRatio(
          resolveToken(foreground, tokens),
          resolveToken(background, tokens),
        );
        assert.ok(
          ratio >= 3,
          `${foreground}/${background} no tema ${themeName}: ${ratio.toFixed(2)} < 3`,
        );
      }
    });
  }
});
