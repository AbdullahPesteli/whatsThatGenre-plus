// Live E2E — ortak değerlendirici çekirdeği.
//
// İki kaynak aynı şemaya indirgenir:
//   ax  : Jack'in `get_app_state` metin dökümü (qa/live-e2e/fixtures/ax-258-open.txt)
//   dom : başsız Chrome'da gerçek dist'in DOM'undan çıkarılan gözlem (headless.mjs)
//
// Çekirdek yalnız "gözlem" (observation) nesnesini bilir; PASS/FAIL kararı burada verilir.
// Ürün dosyası yok, ağ yok, GUI yok: girdi metin + PNG, çıktı result.md/result.json.

export const ROLES = new Map([
  ["düğme", "button"],
  ["dugme", "button"],
  ["button", "button"],
  ["basılı düğme", "button"],
  ["metin alanı", "textfield"],
  ["text field", "textfield"],
  ["statik metin", "text"],
  ["metin", "text"],
  ["text", "text"],
  ["değer", "text"],
  ["value", "text"],
  ["başlık", "heading"],
  ["baslik", "heading"],
  ["heading", "heading"],
  ["satır", "row"],
  ["satir", "row"],
  ["row", "row"],
  ["liste öğesi", "listitem"],
  ["list item", "listitem"],
  ["listitem", "listitem"],
  ["liste", "list"],
  ["list", "list"],
  ["hücre", "cell"],
  ["cell", "cell"],
  ["grup", "group"],
  ["group", "group"],
  ["ayrıntı", "group"],
  ["pencere", "window"],
  ["window", "window"],
  ["bağlantı", "link"],
  ["link", "link"],
  ["onay kutusu", "checkbox"],
  ["checkbox", "checkbox"],
  ["radyo düğmesi", "radiobutton"],
  ["radio button", "radiobutton"],
  ["resim", "image"],
  ["image", "image"],
  ["kaydırma alanı", "scrollarea"],
  ["scroll area", "scrollarea"],
  ["ilerleme çubuğu", "progressbar"],
  ["progress indicator", "progressbar"],
]);
// Uzun token'lar önce denenir ("liste öğesi" → liste değil).
const ROLE_TOKENS = [...ROLES.keys()].sort((a, b) => b.length - a.length);

const FLAG_RE = /^\((expanded|collapsed|seçili|selected|checked|işaretli|devre dışı|disabled|gizli|hidden|odaklı|focused)\)\s*/i;

/** Türkçe küçük harfe indirger; regex'ler bunun üzerinde çalışır. */
export function norm(value) {
  return String(value ?? "").toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
}

export const ACTION_PATTERNS = {
  radio: /^(radyo|parça radyosu|tür radyosu|track radio|genre radio|radio)(\s*[:·].*)?$/,
  neighbors: /^(komşular|komsular|neighbors|neighbours)(\s*[:·].*\d+)?$/,
  explore: /^(keşfet|kesfet|tür kartı|tur karti|genre card|explore)(\s*[:·].*)?$/,
};

const OPEN_LABELS = [/^bir kademe kapat$/, /^kademe kapat$/, /^kapat$/, /^close shelf$/, /^close$/];
const CLOSED_LABELS = [/^rafı aç$/, /^rafi ac$/, /^open shelf$/];

const NEIGHBOR_LIST_RE = /(komşular|komsular|neighbors|neighbours|en yakın komşular|nearest)/;
const SECTION_BREAK_RE = /(tümünü aç|tumunu ac|open all|türler|turler|genres|detay|detail)/;

/**
 * Bilinen yanlış eşleşmeler: tanım metni, düğmede yazan türle çelişiyor.
 * Yeni bir çelişki kanıtlandığında buraya bir satır eklenir (test zayıflatılmaz).
 */
export const KNOWN_CONFLICTS = [
  {
    id: "urban-contemporary",
    genre: /(hip.?hop|rap)/,
    phrase: /urban contemporary/,
    why: 'Hip-Hop türünün tanımı "Urban contemporary" diyor — kullanıcı iki farklı tür adı görüyor.',
  },
];

function splitRole(rest) {
  const lower = norm(rest);
  for (const token of ROLE_TOKENS) {
    if (lower === token) return { role: ROLES.get(token), rest: "" };
    if (lower.startsWith(`${token} `)) return { role: ROLES.get(token), rest: rest.slice(token.length).trim() };
  }
  return { role: null, rest };
}

function splitNameHelp(rest) {
  const m = rest.match(/\s+(?:Help|Yardım|Yardim)\s*:\s*/i);
  if (!m) return { name: rest.trim(), help: null };
  const at = m.index;
  return { name: rest.slice(0, at).trim(), help: rest.slice(at + m[0].length).trim() || null };
}

function cleanName(value) {
  return value.replace(/^["'“”«»]+|["'“”«»]+$/g, "").trim();
}

/**
 * AX metin dökümünü düğüm listesine çevirir.
 * Beklenen satır biçimi (Jack'in 2.58 canlı dökümü):
 *   29 düğme (expanded) Bir kademe kapat
 *   26 düğme Electronica Help: … Source: iTunes
 * Rolü tanınmayan satırlar "unknown" olur; uzun olanlar tanım metni sayılır.
 */
export function parseAx(text) {
  const nodes = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim() || /^\s*(#|\/\/)/.test(line)) continue;
    const m = line.match(/^\s*(\d+)\s+(.*)$/);
    if (!m) {
      // Devam satırı: son düğümün adına ekle (sarma'lı dökümler).
      const last = nodes.at(-1);
      if (last) {
        last.name = `${last.name} ${line.trim()}`.trim();
        if (line.trim().length > 3) last.continuation = true;
      }
      continue;
    }
    const index = Number(m[1]);
    const { role, rest } = splitRole(m[2]);
    const flags = {};
    let tail = rest;
    let flag;
    while ((flag = tail.match(FLAG_RE))) {
      flags[flag[1].toLocaleLowerCase("tr")] = true;
      tail = tail.slice(flag[0].length);
    }
    const { name, help } = splitNameHelp(tail);
    nodes.push({
      index,
      role: role ?? "unknown",
      flags,
      name: cleanName(name),
      help: help ? help.trim() : null,
    });
  }
  return nodes;
}

function pickToggle(buttons) {
  let best = null;
  for (const node of buttons) {
    const name = norm(node.name);
    let score = 0;
    if (OPEN_LABELS[0].test(name)) score = 100;
    else if (OPEN_LABELS[1].test(name)) score = 95;
    else if (CLOSED_LABELS.some((re) => re.test(name))) score = 70;
    else if (OPEN_LABELS[2].test(name) && node.flags.expanded !== undefined) score = 80;
    else if (OPEN_LABELS[2].test(name)) score = 40;
    else if (OPEN_LABELS[3].test(name) || OPEN_LABELS[4].test(name)) score = 85;
    if (score > 0 && (!best || score > best.score)) best = { node, score, name };
  }
  return best;
}

function pickGenreChip(buttons) {
  return buttons.find((node) => node.help && /(source|kaynak)\s*:/i.test(node.help) && node.name) ?? null;
}

function matchAction(buttons, kind, exclude) {
  return buttons.find((node) => {
    if (exclude.has(node)) return false;
    return ACTION_PATTERNS[kind].test(norm(node.name));
  }) ?? null;
}

/**
 * Düğüm listesini ortak gözlem şemasına indirger.
 * {source, scenario, toggle, genreChip, actions, neighborRows, neighborSource, descriptions, genres}
 */
export function observe(nodes) {
  const buttons = nodes.filter((node) => node.role === "button");
  const toggle = pickToggle(buttons);
  const chip = pickGenreChip(buttons);
  const exclude = new Set([toggle?.node, chip].filter(Boolean));
  const found = { radio: matchAction(buttons, "radio", exclude), neighbors: matchAction(buttons, "neighbors", exclude), explore: matchAction(buttons, "explore", exclude) };
  if (found.radio) exclude.add(found.radio);
  if (found.neighbors) exclude.add(found.neighbors);
  if (found.explore) exclude.add(found.explore);

  const state = toggle ? (toggle.node.flags.expanded === true || OPEN_LABELS.some((re) => re.test(toggle.name)) ? "open" : "collapsed") : null;

  // Komşu satırları: "Komşular" listesi varsa onun bloğu, yoksa satır/listitem rolleri.
  const listAt = nodes.findIndex((node) => (node.role === "list" || node.role === "group") && NEIGHBOR_LIST_RE.test(norm(node.name)));
  let neighborRows = 0;
  let neighborSource = "none";
  if (listAt >= 0) {
    let end = nodes.length;
    for (let i = listAt + 1; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.role === "list" || node.role === "group") { end = i; break; }
      if (node.role === "heading" && SECTION_BREAK_RE.test(norm(node.name))) { end = i; break; }
    }
    neighborRows = nodes.slice(listAt + 1, end).filter((node) => ["row", "listitem", "button"].includes(node.role) && node.name && !exclude.has(node)).length;
    neighborSource = "list";
  } else {
    const rows = nodes.filter((node) => ["row", "listitem"].includes(node.role) && node.name && !exclude.has(node));
    if (rows.length) { neighborRows = rows.length; neighborSource = "rows"; }
  }

  const descriptions = nodes
    .filter((node) => ["text", "heading", "unknown"].includes(node.role) && node.name.length > 40 && !node.flags.hidden)
    .map((node) => node.name);

  return {
    source: "ax",
    scenario: state,
    toggle: toggle ? { label: toggle.node.name, expanded: toggle.node.flags.expanded === true } : null,
    genreChip: chip ? { name: chip.name, help: chip.help } : null,
    actions: {
      radio: found.radio ? found.radio.name : null,
      neighbors: found.neighbors ? found.neighbors.name : null,
      explore: found.explore ? found.explore.name : null,
    },
    neighborRows,
    neighborSource,
    descriptions,
    nodes: nodes.length,
  };
}

const STATUS = { PASS: "PASS", FAIL: "FAIL", UNVERIFIED: "UNVERIFIED" };

function check(id, title, status, detail) {
  return { id, title, status, detail };
}

/**
 * Gözlem + kare bilgisi → satır satır PASS/FAIL/UNVERIFIED.
 * expect (opsiyonel, run-dir/expect.json): {scenario, neighbors, actions: ["radio","neighbors","explore"]}
 */
export function evaluate(obs, { expect = {}, frame = null, source = "ax" } = {}) {
  const checks = [];

  // (f) Kare: kanıt yoksa PASS yok.
  if (!frame) {
    checks.push(check("frame", "Kare (frame.png) geçerli", STATUS.FAIL, "frame.png verilmedi"));
  } else if (!frame.exists) {
    checks.push(check("frame", "Kare (frame.png) geçerli", STATUS.FAIL, `bulunamadı: ${frame.path}`));
  } else if (!frame.png) {
    checks.push(check("frame", "Kare (frame.png) geçerli", STATUS.FAIL, `PNG imzası yok: ${frame.path}`));
  } else if (frame.width < 640 || frame.height < 480) {
    checks.push(check("frame", "Kare (frame.png) geçerli", STATUS.FAIL, `${frame.width}×${frame.height} — en az 640×480 bekleniyor`));
  } else {
    checks.push(check("frame", "Kare (frame.png) geçerli", STATUS.PASS, `${frame.width}×${frame.height}, ${Math.round(frame.bytes / 1024)} KB, ${frame.sha256.slice(0, 12)}`));
  }

  const sourceTitle = source === "dom" ? "Gözlem (DOM) okunabildi" : "AX dökümü okunabildi";
  if (!obs || obs.nodes === 0) {
    checks.push(check("ax", sourceTitle, STATUS.UNVERIFIED, source === "dom" ? "DOM'da raf düğümü bulunamadı" : "dökümde ayrıştırılabilir düğüm yok — yakalama yapılmamış veya Accessibility izni yok"));
    return checks;
  }
  checks.push(check("ax", sourceTitle, STATUS.PASS, `${obs.nodes} düğüm`));

  const scenario = expect.scenario ?? obs.scenario ?? "unknown";
  checks.push(
    check(
      "scenario",
      "Senaryo belirlendi",
      scenario === "unknown" ? STATUS.UNVERIFIED : STATUS.PASS,
      scenario === "unknown" ? "raf düğmesi bulunamadı, senaryo çıkarılamadı" : scenario,
    ),
  );

  // (a) Raf düğmesi
  const toggleOk = Boolean(obs.toggle);
  if (!toggleOk) {
    checks.push(check("toggle", "(a) `Rafı aç` / `Bir kademe kapat` düğmesi", STATUS.FAIL, "AX dökümünde raf düğmesi yok"));
  } else {
    const expected = scenario === "collapsed" ? "Rafı aç" : "Bir kademe kapat";
    const labelOk = scenario === "collapsed"
      ? CLOSED_LABELS.some((re) => re.test(norm(obs.toggle.label)))
      : OPEN_LABELS.some((re) => re.test(norm(obs.toggle.label)));
    checks.push(
      check(
        "toggle",
        "(a) `Rafı aç` / `Bir kademe kapat` düğmesi",
        labelOk ? STATUS.PASS : STATUS.FAIL,
        `etiket: "${obs.toggle.label}"${obs.toggle.expanded ? " (expanded)" : ""} — ${scenario} için beklenen: ${expected}`,
      ),
    );
  }

  // (b) Tür düğmesi + Source yardımı
  if (!obs.genreChip) {
    checks.push(check("genre", "(b) Tür düğmesi (Help: `Source: …`)", STATUS.FAIL, "Help/Tooltip'inde `Source:` / `Kaynak:` taşıyan tür düğmesi yok"));
  } else {
    checks.push(check("genre", "(b) Tür düğmesi (Help: `Source: …`)", STATUS.PASS, `"${obs.genreChip.name}" — ${obs.genreChip.help}`));
  }

  // (c) Açıkken üç eylem düğmesi
  if (scenario !== "open") {
    checks.push(check("actions", "(c) Üç eylem düğmesi", STATUS.PASS, `senaryo ${scenario} — koşul yalnız açık panelde geçerli`));
  } else {
    const missing = Object.entries(ACTION_PATTERNS)
      .filter(([kind]) => !obs.actions[kind])
      .map(([kind]) => kind);
    const labels = ["radio", "neighbors", "explore"].map((kind) => `${kind}=${obs.actions[kind] ?? "YOK"}`).join(", ");
    const raw = obs.actionLabels?.length ? ` — panelde görülen: ${obs.actionLabels.map((label) => `"${label}"`).join(", ")}` : "";
    checks.push(
      check(
        "actions",
        "(c) Üç eylem düğmesi (Radyo · Komşular · Keşfet)",
        missing.length ? STATUS.FAIL : STATUS.PASS,
        missing.length ? `eksik: ${missing.join(", ")} — ${labels}${raw}` : labels,
      ),
    );
  }

  // (d) Komşu satırı sayısı
  if (expect.neighbors !== undefined) {
    const ok = obs.neighborRows === expect.neighbors;
    checks.push(
      check(
        "neighbors",
        "(d) Komşu satırı sayısı",
        ok ? STATUS.PASS : STATUS.FAIL,
        `${obs.neighborRows} satır (beklenen ${expect.neighbors}, kaynak: ${obs.neighborSource})`,
      ),
    );
  } else {
    checks.push(
      check(
        "neighbors",
        "(d) Komşu satırı sayısı",
        STATUS.PASS,
        `${obs.neighborRows} satır (kaynak: ${obs.neighborSource}; beklenti bildirilmedi — expect.json ile sabitlenebilir)`,
      ),
    );
  }

  // (e) Tanım ↔ tür çelişkisi
  const genreName = obs.genreChip?.name ?? null;
  if (!genreName) {
    checks.push(check("conflict", "(e) Tanım/tür çelişkisi", STATUS.UNVERIFIED, "tür adı okunamadığı için çelişki taranamadı"));
  } else {
    const texts = obs.descriptions.join(" \n ");
    const hits = KNOWN_CONFLICTS.filter((entry) => entry.genre.test(norm(genreName)) && entry.phrase.test(norm(texts)));
    checks.push(
      check(
        "conflict",
        "(e) Tanım/tür çelişkisi",
        hits.length ? STATUS.FAIL : STATUS.PASS,
        hits.length
          ? hits.map((hit) => `${hit.id}: ${hit.why}`).join(" | ")
          : `çelişki yok${texts.trim() ? "" : " (dökümde tanım metni yok)"}`,
      ),
    );
  }

  // Derin panel: yalnız DOM tarafında tür listesi ölçülebiliyor.
  if (scenario === "deep" && Array.isArray(obs.genres)) {
    checks.push(
      check(
        "genres",
        "Derin panelde tür listesi",
        obs.genres.length >= 2 ? STATUS.PASS : STATUS.FAIL,
        `${obs.genres.length} tür: ${obs.genres.join(", ")}`,
      ),
    );
  }

  return checks;
}

export function verdict(checks) {
  if (checks.some((c) => c.status === STATUS.FAIL)) return STATUS.FAIL;
  if (checks.some((c) => c.status === STATUS.UNVERIFIED)) return STATUS.UNVERIFIED;
  return STATUS.PASS;
}

/** PNG baytları → {png, bytes, width, height}; check.mjs ve headless.mjs aynı ölçümü kullanır. */
export function pngInfo(bytes) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const png = bytes.length > 24 && bytes.subarray(0, 8).equals(signature) && bytes.toString("latin1", 12, 16) === "IHDR";
  return { png, bytes: bytes.length, width: png ? bytes.readUInt32BE(16) : 0, height: png ? bytes.readUInt32BE(20) : 0 };
}

export function renderResult({ runDir, source, obs, checks, frame, expect, extra = {} }) {
  const overall = verdict(checks);
  const counts = {
    PASS: checks.filter((c) => c.status === STATUS.PASS).length,
    FAIL: checks.filter((c) => c.status === STATUS.FAIL).length,
    UNVERIFIED: checks.filter((c) => c.status === STATUS.UNVERIFIED).length,
  };
  const lines = [];
  lines.push(`# Canlı E2E sonucu — ${runDir}`, "");
  lines.push(`- **Genel: ${overall}** (${counts.PASS} PASS / ${counts.FAIL} FAIL / ${counts.UNVERIFIED} UNVERIFIED)`);
  lines.push(`- Kaynak: \`${source}\``);
  lines.push(`- Senaryo: \`${expect.scenario ?? obs?.scenario ?? "bilinmiyor"}\``);
  if (frame) lines.push(`- frame.png: ${frame.exists ? `${frame.width}×${frame.height}, ${Math.round(frame.bytes / 1024)} KB, sha256 ${frame.sha256?.slice(0, 16) ?? "-"}` : "yok"}`);
  if (extra.axSha256) lines.push(`- ax.txt sha256: ${extra.axSha256.slice(0, 16)}`);
  if (extra.distSha256) lines.push(`- dist sha256: ${extra.distSha256.slice(0, 16)}`);
  if (extra.frames?.length) lines.push(`- Kareler: ${extra.frames.join(", ")}`);
  if (extra.note) lines.push(`- Not: ${extra.note}`);
  lines.push("", "| # | Kontrol | Sonuç | Ayrıntı |", "|---|---|---|---|");
  for (const item of checks) {
    const detail = String(item.detail).replaceAll("|", "\\|").replaceAll(/\r?\n/g, " ⏎ ");
    lines.push(`| ${item.id} | ${item.title} | **${item.status}** | ${detail} |`);
  }
  if (obs && obs.source === "ax") {
    lines.push("", "## Gözlem", "");
    lines.push("```json", JSON.stringify({ scenario: obs.scenario, toggle: obs.toggle, genreChip: obs.genreChip, actions: obs.actions, neighborRows: obs.neighborRows, neighborSource: obs.neighborSource, descriptions: obs.descriptions.length, nodes: obs.nodes }, null, 2), "```");
  }
  lines.push("");
  return { markdown: lines.join("\n"), overall, counts };
}
