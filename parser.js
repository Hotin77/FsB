const SCENE_HEADING_RE = /^(?:\s*)(INT\.|EXT\.|INT\/EXT\.|I\/E\.)(.*)$/i;

export function normalizeNewlines(text) {
  return (text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function parseSceneHeading(headingLine) {
  const line = (headingLine || "").trim();
  const m = line.match(SCENE_HEADING_RE);
  if (!m) return null;

  const rest = (m[2] || "").trim().replace(/\s{2,}/g, " ");
  const parts = rest.split(" - ").map((p) => p.trim()).filter(Boolean);
  const location = parts[0] || rest || "UNKNOWN";
  const timeOfDay = parts.length > 1 ? parts[parts.length - 1] : "";

  return {
    heading: `${m[1].toUpperCase()} ${rest}`.trim(),
    location,
    timeOfDay
  };
}

export function parseScriptToScenes(rawText) {
  const text = normalizeNewlines(rawText);
  const lines = text.split("\n");

  const scenes = [];
  let cur = null;
  let curLines = [];

  function pushCurrent() {
    if (!cur) return;
    cur.rawBlock = curLines.join("\n").trimEnd();
    scenes.push(cur);
    cur = null;
    curLines = [];
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = parseSceneHeading(line);
    if (heading) {
      pushCurrent();
      cur = {
        idx: scenes.length + 1,
        heading: heading.heading,
        location: heading.location,
        timeOfDay: heading.timeOfDay,
        rawBlock: "",
        notes: ""
      };
      curLines.push(line);
    } else if (cur) {
      curLines.push(line);
    }
  }
  pushCurrent();

  return scenes;
}

export function guessElementsFromSceneText(sceneRawBlock) {
  // Intentionally conservative for students: we only offer lightweight suggestions.
  // - ALL CAPS words that look like character cues
  // - Simple "PROP:" or "SFX:" tags if students use them
  const text = normalizeNewlines(sceneRawBlock);
  const lines = text.split("\n");

  const characters = new Set();
  const props = new Set();
  const sfx = new Set();

  for (const l of lines) {
    const line = l.trim();
    if (!line) continue;

    const tag = line.match(/^(PROP|PROPS|SFX|VFX|WARDROBE|MAKEUP)\s*:\s*(.+)$/i);
    if (tag) {
      const t = tag[1].toUpperCase();
      const val = tag[2].trim();
      if (!val) continue;
      if (t === "SFX" || t === "VFX") sfx.add(val);
      else props.add(val);
      continue;
    }

    // Character cue heuristic: centered-ish, all caps, short
    if (
      line.length <= 28 &&
      line === line.toUpperCase() &&
      /^[A-Z0-9 ()'".-]+$/.test(line) &&
      !SCENE_HEADING_RE.test(line)
    ) {
      characters.add(line.replace(/\s{2,}/g, " ").trim());
    }
  }

  return {
    characters: [...characters].slice(0, 50),
    props: [...props].slice(0, 50),
    sfx: [...sfx].slice(0, 50)
  };
}

