import postcss from "postcss";
import valueParser from "postcss-value-parser";
import namedColors from "color-name";
import ts from "typescript";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const spacing =
  /^(?:(?:margin|padding)(?:-[a-z-]+)?|(?:(?:row|column|grid|grid-row|grid-column)-)?gap)$/;
const number = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i;
const global = /^(?:inherit|initial|unset|revert(?:-layer)?)$/i;
const allowedSpacing = [
  // The shelf's margins are host geometry, not design spacing: they reserve
  // Spotify's own nav row and cancel its shell padding (--panel-gap).
  ...[
    ["margin-block-start", "calc(48px + var(--panel-gap, 8px))"],
    ["margin-block-end", "calc(var(--panel-gap, 8px) * -1)"],
    ["margin-inline", "calc(var(--panel-gap, 8px) * -1)"],
  ].map(([property, value]) => ({
    file: "src/shelf.scss",
    selector: ".wtg-shelf",
    property,
    value,
    reason: "Rafı Spotify kabuk ızgarasının üst çubuk satırına yerleştirir.",
  })),
  {
    file: "src/styles.scss",
    selector: ".main-trackInfo-genres",
    property: "column-gap",
    value: "10px",
    reason: "Tür, Komşular ve kaynak arasındaki 2.41.0 tasarım ölçüsü.",
  },
  {
    file: "src/track-family.scss",
    selector: ".wtg-family-all",
    property: "padding",
    value: "4px 10px",
    reason: "Komşular etkileşim çipinin tasarımda belirlenen iç boşluğu.",
  },
  // 2.56 raf satırı: dolu hap ve kenarlı hap 9 px yatay iç boşluk ister; nokta
  // ayırıcı 3 px olduğu için iki yanında 8 px kalması 11 px marja dayanır.
  {
    file: "src/shelf.scss",
    selector: ".wtg-shelf-bar > .genre-tag",
    property: "padding",
    value: "0 9px",
    reason: "Dolu tür hapının 2.56.0 ölçüsü.",
  },
  {
    file: "src/shelf.scss",
    selector: ".wtg-shelf-bar > .wtg-family-all",
    property: "padding",
    value: "0 9px",
    reason: "Kenarlı Komşular hapının 2.56.0 ölçüsü.",
  },
  {
    file: "src/shelf.scss",
    selector: ".wtg-shelf-bar > .wtg-family-all",
    property: "margin-left",
    value: "11px",
    reason: "3 px nokta ayırıcının iki yanında 8 px bırakır.",
  },
  {
    file: "src/shelf.scss",
    selector: ".wtg-shelf-bar > .main-trackInfo-genres",
    property: "gap",
    value: "10px",
    reason: "Komşular ile mikro kaynak arasındaki 2.56.0 grup ölçüsü.",
  },
];

function sources(root, rev) {
  const supported = (file) =>
    /\.(?:s?css|tsx?)$/.test(file) &&
    !file.split("/").includes("__tests__") &&
    !file.endsWith(".d.ts");
  if (rev)
    return execFileSync(
      "git",
      ["ls-tree", "-rz", "--name-only", rev, "--", "src"],
      { cwd: root, encoding: "utf8" },
    )
      .split("\0")
      .filter(supported)
      .sort()
      .map((file) => [
        file,
        execFileSync("git", ["show", `${rev}:${file}`], {
          cwd: root,
          encoding: "utf8",
        }),
      ]);
  const dir = join(root, "src");
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter(supported)
    .sort()
    .map((file) => [file, readFileSync(join(root, file), "utf8")]);
}

function stylesheet(file, text) {
  // These SCSS files use CSS-shaped declarations and Sass single-line comments.
  // Preserve offsets and avoid interpreting the // inside strings or URLs as comments.
  const css = file.endsWith(".scss")
    ? text.replace(
        /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\)|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/gi,
        (chunk) => (chunk.startsWith("//") ? chunk.replace(/./g, " ") : chunk),
      )
    : text;
  const entries = [];
  postcss.parse(css, { from: file }).walkDecls((node) => {
    const parents = [];
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.type === "rule")
        parents.unshift(parent.selector.replace(/\s+/g, " "));
      if (parent.type === "atrule")
        parents.unshift(`@${parent.name} ${parent.params}`);
    }
    entries.push({
      file,
      line: node.source.start.line,
      selector: parents.join(" > "),
      property: node.prop.toLowerCase(),
      value: node.value,
    });
  });
  return entries;
}

function inlineStyles(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length)
    throw new Error(`${file}: TypeScript parse failed`);
  const entries = new Map();
  const nameOf = (node) =>
    node && (ts.isIdentifier(node) || ts.isStringLiteral(node))
      ? node.text
      : undefined;
  const declarations = new Map();
  const walk = (node, visitor) => {
    visitor(node);
    ts.forEachChild(node, (child) => walk(child, visitor));
  };
  walk(source, (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      const scope = node.parent.parent.parent;
      if (!declarations.has(scope)) declarations.set(scope, new Map());
      declarations.get(scope).set(nameOf(node.name), node.initializer);
    }
  });
  const unwrap = (node) =>
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
      ? unwrap(node.expression)
      : node;
  const add = (key, input, node, selector) => {
    if (!key) return;
    const property = key.startsWith("--")
      ? key
      : key
          .replace(/^ms(?=[A-Z])/, "-ms")
          .replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
    const n = unwrap(input);
    const string =
      ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);
    const numeric =
      ts.isNumericLiteral(n) ||
      (ts.isPrefixUnaryExpression(n) && ts.isNumericLiteral(n.operand));
    const line =
      source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    const value = string
      ? n.text
      : numeric
        ? n.getText(source) +
          (spacing.test(property) || property === "font-size" ? "px" : "")
        : n.getText(source);
    entries.set(node.pos, {
      file,
      line,
      selector,
      property,
      value,
      dynamic: !string && !numeric,
    });
  };
  const objectStyle = (expression, visited = new Set()) => {
    const node = unwrap(expression);
    if (visited.has(node)) return;
    visited.add(node);
    if (ts.isIdentifier(node)) {
      for (let scope = node.parent; scope; scope = scope.parent) {
        const initializer = declarations.get(scope)?.get(node.text);
        if (initializer) {
          objectStyle(initializer, visited);
          break;
        }
      }
    } else if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        if (ts.isPropertyAssignment(prop))
          add(nameOf(prop.name), prop.initializer, prop, "React style");
        else if (ts.isSpreadAssignment(prop))
          objectStyle(prop.expression, visited);
      }
    } else if (ts.isConditionalExpression(node)) {
      objectStyle(node.whenTrue, visited);
      objectStyle(node.whenFalse, visited);
    }
  };
  const access = (node) =>
    ts.isPropertyAccessExpression(node)
      ? node.name.text
      : ts.isElementAccessExpression(node) &&
          ts.isStringLiteral(node.argumentExpression)
        ? node.argumentExpression.text
        : undefined;
  walk(source, (node) => {
    if (ts.isPropertyAssignment(node) && nameOf(node.name) === "style")
      objectStyle(node.initializer);
    if (
      ts.isJsxAttribute(node) &&
      nameOf(node.name) === "style" &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression
    )
      objectStyle(node.initializer.expression);
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      node.left.expression &&
      access(node.left.expression) === "style"
    )
      add(
        access(node.left),
        node.right,
        node,
        `${node.left.expression.getText(source)}`,
      );
    if (
      ts.isCallExpression(node) &&
      access(node.expression) === "setProperty" &&
      access(node.expression.expression) === "style" &&
      node.arguments.length >= 2 &&
      ts.isStringLiteral(node.arguments[0])
    )
      add(
        node.arguments[0].text,
        node.arguments[1],
        node,
        node.expression.expression.getText(source),
      );
  });
  return [...entries.values()].sort((a, b) => a.line - b.line);
}

function offGrid(entry) {
  const invalid = [];
  if (entry.dynamic) return [entry.value];
  valueParser(entry.value).walk((node) => {
    if (
      node.type === "function" &&
      !/^(?:calc|min|max|clamp)$/i.test(node.value)
    ) {
      invalid.push(valueParser.stringify(node));
      return false;
    }
    if (
      node.type !== "word" ||
      /^[+*/-]$/.test(node.value) ||
      /^(?:auto|normal)$/i.test(node.value) ||
      global.test(node.value)
    )
      return;
    const amount = node.value.match(number)?.[0];
    const unit = amount && node.value.slice(amount.length).toLowerCase();
    if (
      !amount ||
      (unit !== "px" && !(Number(amount) === 0 && unit === "")) ||
      Number(amount) % 4 !== 0
    )
      invalid.push(node.value);
  });
  return invalid;
}

function rgbFromHex(hex) {
  const digits = hex.slice(1);
  return digits.length <= 4
    ? [...digits.slice(0, 3)].map((x) => parseInt(x + x, 16))
    : digits
        .slice(0, 6)
        .match(/../g)
        .map((x) => parseInt(x, 16));
}

function colorCheck(entry, fail) {
  const { selector, value } = entry;
  const accent = (rgb, label) => {
    if (rgb.every((channel) => channel === rgb[0])) return;
    if (rgb.join() === "229,72,77") return;
    if (
      rgb.join() === "30,215,96" &&
      (/(?:^| > )\.genre-source-badge(?:::before)?$/.test(selector) ||
        (entry.file === "src/claude-surfaces.scss" && selector.endsWith(" > .wtg-design-source > &::before")))
    )
      return;
    fail("accent", `third accent or green outside the source badge: ${label}`);
  };
  valueParser(value).walk((node) => {
    const token = node.value.toLowerCase();
    if (node.type === "function" && /gradient$/.test(token)) {
      fail("gradient", `${token} is prohibited`);
    }
    if (node.type === "function" && /^(?:url|local|attr)$/.test(token))
      return false;
    if (node.type === "function" && /^rgba?$/.test(token)) {
      const parts = node.nodes
        .filter((part) => part.type === "word" || part.type === "function")
        .slice(0, 3);
      // Spotify owns these theme values; literal fallbacks are still visited.
      if (
        parts[0]?.type === "function" &&
        valueParser.stringify(parts[0]).startsWith("var(--spice-rgb-")
      )
        return;
      const rgb = parts.map((part) =>
        part.type === "word"
          ? part.value.endsWith("%")
            ? (Number(part.value.slice(0, -1)) * 255) / 100
            : Number(part.value)
          : NaN,
      );
      if (rgb.length === 3 && rgb.every(Number.isFinite))
        accent(rgb, valueParser.stringify(node));
      else fail("accent", `unverifiable color: ${valueParser.stringify(node)}`);
      return false;
    }
    if (
      node.type === "function" &&
      /^(?:hsla?|hwb|(?:ok)?lab|(?:ok)?lch|color(?:-mix)?|light-dark|device-cmyk)$/.test(
        token,
      )
    ) {
      fail(
        "accent",
        `use a neutral or permitted hex/rgb color instead of ${token}()`,
      );
      return false;
    }
    if (node.type === "word") {
      if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(token))
        accent(rgbFromHex(token), token);
      else if (Object.hasOwn(namedColors, token))
        accent(namedColors[token], token);
    }
  });
}

function surface({ file, selector }) {
  if (file.endsWith("settings/panel.ts")) return "Ayarlar";
  if (file.endsWith("track-family.scss")) return "Komşular";
  if (
    file.endsWith("artist-panel.scss") ||
    /wtg-artist-|wtg-info-related/.test(selector)
  )
    return "Sanatçı paneli ve benzerler";
  if (
    /genre-(?:more|source|retry|tag|loading|unavailable|local)|main-trackInfo-genres|genreContainer\.style/.test(
      selector,
    )
  )
    return "Çip satırı";
  return "Tür kartı";
}

function audit(root, rev) {
  const files = sources(root, rev);
  const entries = files.flatMap(([file, text]) =>
    /css$/.test(file) ? stylesheet(file, text) : inlineStyles(file, text),
  );
  const inventory = [];
  const violations = [];
  for (const entry of entries) {
    const { file, line, selector, property, value, dynamic } = entry;
    const fail = (rule, reason) =>
      violations.push({ file, line, selector, property, value, rule, reason });
    if (spacing.test(property)) {
      const invalid = offGrid(entry);
      const permit = allowedSpacing.find(
        (x) =>
          x.file === file &&
          x.selector === selector &&
          x.property === property &&
          x.value === value,
      );
      inventory.push({
        surface: surface(entry),
        file,
        line,
        selector,
        property,
        value,
        invalid,
        ...(invalid.length && permit ? { allowed: permit.reason } : {}),
      });
      if (invalid.length && !permit)
        fail("spacing", `outside 4px half-grid: ${invalid.join(", ")}`);
    }
    if (
      /(?:^|[\s>+~,])\.genre-source-badge(?:\[[^\]]*\]|:(?!:)[\w-]+)*(?=\s*(?:,|$))/.test(selector) &&
      /^(?:border|outline)(?:-[a-z-]+)?$/.test(property) &&
      !/^(?:0(?:px)?|none)$/.test(value)
    )
      fail("source-label-box", "the chip-row source label must not have a border or outline");
    if (file === "src/claude-surfaces.scss" && selector.endsWith(" > :is(.wtg-design-label, h3, h5)") && property === "font-size" && value !== "11px")
      fail("section-label", "Claude Design section label must be 11px");
    if (property === "font-size" || property === "font") {
      const size =
        property === "font"
          ? value
              .split(/\s|\//)
              .find((word) => /^(?:[+-]?[\d.]+)(?:px|rem|em|pt|%)$/i.test(word))
          : value.trim();
      const match = size?.match(
        /^([+-]?(?:\d+\.?\d*|\.\d+))(px|rem|em|pt|%|)$/i,
      );
      // The stylesheet's existing em/rem tokens are evaluated against a 16px reference.
      const scales = { px: 1, rem: 16, em: 16, pt: 4 / 3, "%": 0.16, "": 1 };
      if (match && Number(match[1]) * scales[match[2].toLowerCase()] < 10)
        fail("font-size", "minimum is 10px");
      else if (
        property === "font-size" &&
        (dynamic || (!match && !global.test(value)))
      )
        fail("font-size", "size cannot be verified against the 10px floor");
    }
    if (
      /^(?:-(?:webkit|moz)-)?box-shadow$/.test(property) &&
      !/^(?:none|initial|unset)$/i.test(value)
    )
      fail("shadow", "box-shadow must be none");
    // Color variables are checked where defined; host theme variables remain dynamic.
    if (
      !dynamic &&
      !/^(?:content|font-family|font|animation(?:-name)?|transition(?:-property)?)$/.test(
        property,
      )
    )
      colorCheck(entry, fail);
  }
  const surfaces = {};
  for (const entry of inventory) {
    const counts = (surfaces[entry.surface] ??= {
      declarations: 0,
      deviations: 0,
      allowed: 0,
    });
    counts.declarations++;
    if (entry.allowed) counts.allowed++;
    else if (entry.invalid.length) counts.deviations++;
  }
  return {
    declarations: inventory.length,
    deviations: violations.filter((x) => x.rule === "spacing").length,
    allowed: inventory.filter((x) => x.allowed).length,
    surfaces,
    violations,
    inventory,
  };
}

try {
  const { values } = parseArgs({
    options: {
      root: { type: "string" },
      baseline: { type: "string" },
      report: { type: "string" },
    },
  });
  const root = resolve(values.root ?? repo);
  if (values.report && !values.baseline)
    throw new Error("--report requires --baseline <commit>");
  const before = values.baseline && audit(root, values.baseline);
  const after = !before || values.report ? audit(root) : undefined;
  if (values.report)
    writeFileSync(
      resolve(values.report),
      JSON.stringify(
        {
          baseline: values.baseline,
          historicalA1: {
            declarations: 220,
            deviations: 64,
            reproduced: false,
            note: "Karttaki A1 özeti; özgün envanter ve ölçüm yöntemi taban ağacında yok. Kaynak ölçümü ile birleştirilmedi.",
          },
          scope:
            "src CSS/SCSS ve statik React/DOM inline stilleri (testler hariç). Shorthand bir bildirim; 4px yarım ızgara; boyut ve konum özellikleri boşluk değil.",
          spacingExceptions: allowedSpacing,
          before,
          after,
        },
        null,
        2,
      ) + "\n",
    );
  const result = after ?? before;
  for (const finding of result.violations) {
    console.error(
      `${finding.file}:${finding.line} [${finding.rule}] ${finding.selector} ${finding.property}: ${finding.value} — ${finding.reason}`,
    );
  }
  const label = after ? "source" : values.baseline;
  console.log(
    `design-lint ${result.violations.length ? "FAIL" : "PASS"} (${label}): ${result.violations.length} violations; spacing ${result.deviations}/${result.declarations}, ${result.allowed} allowed`,
  );
  process.exitCode = result.violations.length ? 1 : 0;
} catch (error) {
  console.error(`design-lint FAIL: ${error.message}`);
  process.exitCode = 1;
}