import {
  uid,
  dbGetAll,
  dbGet,
  dbPut,
  dbDelete,
  dbExportProject,
  dbImportProject
} from "./db.js";
import { parseScriptToScenes, guessElementsFromSceneText } from "./parser.js";

const $ = (sel) => document.querySelector(sel);
const view = $("#view");
const toast = $("#toast");
const modal = $("#modal");
const modalTitle = $("#modalTitle");
const modalBody = $("#modalBody");
const modalFooter = $("#modalFooter");

const state = {
  activeProjectId: null
};

function now() {
  return Date.now();
}

function fmtDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString();
}

function setToast(msg, kind = "info") {
  toast.textContent = msg;
  toast.dataset.kind = kind;
  toast.classList.add("show");
  window.clearTimeout(setToast._t);
  setToast._t = window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function setActiveNav(route) {
  document.querySelectorAll(".nav-item").forEach((a) => {
    a.classList.toggle("active", a.dataset.route === route);
  });
}

async function route() {
  const hash = location.hash || "#/projects";
  const m = hash.match(/^#(\/[a-z]+)(?:\?(.*))?$/i);
  const path = m?.[1] || "/projects";
  setActiveNav(path);
  try {
    switch (path) {
      case "/projects":
        await renderProjects();
        return;
      case "/breakdown":
        await renderBreakdown();
        return;
      case "/shots":
        await renderShots();
        return;
      case "/schedule":
        await renderSchedule();
        return;
      case "/callsheet":
        await renderCallSheet();
        return;
      default:
        location.hash = "#/projects";
    }
  } catch (e) {
    console.error(e);
    view.innerHTML = "";
    view.append(
      el(
        `<div class="card"><div class="h1">Something went wrong</div><div class="muted">${escapeHtml(
          e?.message || String(e)
        )}</div></div>`
      )
    );
    setToast(`Error: ${e?.message || e}`);
  }
}

function openModal({ title, bodyEl, footerEl }) {
  modalTitle.textContent = title || "Modal";
  modalBody.innerHTML = "";
  modalBody.append(bodyEl);
  modalFooter.innerHTML = "";
  if (footerEl) modalFooter.append(footerEl);
  else modalFooter.innerHTML = `<button class="btn secondary" value="cancel">Close</button>`;
  modal.showModal();
}

function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

async function ensureSeedProject() {
  const projects = await dbGetAll("projects");
  if (projects.length) return;
  const id = uid("proj");
  const ts = now();
  await dbPut("projects", {
    id,
    name: "My First Project",
    createdAt: ts,
    updatedAt: ts,
    activeScriptId: null
  });
  state.activeProjectId = id;
  localStorage.setItem("filmassist.activeProjectId", id);
}

function loadActiveProjectId() {
  state.activeProjectId = localStorage.getItem("filmassist.activeProjectId");
}

async function getActiveProject() {
  if (!state.activeProjectId) {
    const projects = await dbGetAll("projects");
    const p = projects.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    if (p) {
      state.activeProjectId = p.id;
      localStorage.setItem("filmassist.activeProjectId", p.id);
    }
  }
  return state.activeProjectId ? await dbGet("projects", state.activeProjectId) : null;
}

async function renderProjects() {
  const projects = (await dbGetAll("projects")).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  const active = await getActiveProject();

  const scripts = active ? await dbGetAll("scripts", "projectId", active.id) : [];
  const scenes = active ? await dbGetAll("scenes", "projectId", active.id) : [];
  const shots = active ? await dbGetAll("shots", "projectId", active.id) : [];

  view.innerHTML = "";
  view.append(
    el(`
      <div class="grid">
        <div class="col12">
          <div class="card">
            <div class="h1">Projects</div>
            <div class="muted">Create a project, import a script, and the app will extract scenes automatically.</div>
            <div class="divider"></div>
            <div class="row" style="align-items:flex-end">
              <div class="field" style="flex:2 1 380px">
                <label>New project name</label>
                <input id="projName" class="input" placeholder="e.g., Short Film - Week 3" />
              </div>
              <div style="flex: 0 0 auto">
                <button id="btnCreateProject" class="btn" type="button">Create project</button>
              </div>
            </div>
          </div>
        </div>

        <div class="col12">
          <div class="card">
            <div class="row" style="align-items:center">
              <div style="flex: 1 1 auto">
                <div class="h1" style="margin:0">Active project</div>
                <div class="muted small">${active ? `Last updated: ${fmtDateTime(active.updatedAt)}` : "No project yet"}</div>
              </div>
              <div style="flex: 0 0 auto; display:flex; gap:10px">
                <button id="btnImportScript" class="btn secondary" type="button">Import script</button>
                <button id="btnGoBreakdown" class="btn" type="button">Go to breakdown</button>
              </div>
            </div>

            <div class="divider"></div>
            <div class="grid">
              <div class="col6">
                <div class="kpi">
                  <div class="label">Script versions</div>
                  <div class="value">${scripts.length}</div>
                </div>
              </div>
              <div class="col6">
                <div class="kpi">
                  <div class="label">Scenes detected</div>
                  <div class="value">${scenes.length}</div>
                </div>
              </div>
              <div class="col6">
                <div class="kpi">
                  <div class="label">Shots</div>
                  <div class="value">${shots.length}</div>
                </div>
              </div>
              <div class="col6">
                <div class="kpi">
                  <div class="label">Schedule</div>
                  <div class="value">Build in Schedule tab</div>
                </div>
              </div>
            </div>

            <div class="divider"></div>
            <div class="muted small" style="margin-bottom:8px">Projects</div>
            <table class="table">
              <thead>
                <tr>
                  <th style="width:34%">Name</th>
                  <th style="width:33%">Updated</th>
                  <th style="width:33%">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${
                  projects.length
                    ? projects
                        .map(
                          (p) => `
                  <tr>
                    <td><b>${escapeHtml(p.name)}</b>${p.id === active?.id ? ` <span class="chip">Active</span>` : ""}</td>
                    <td class="muted">${fmtDateTime(p.updatedAt)}</td>
                    <td>
                      <button class="btn secondary" type="button" data-act="setActive" data-id="${p.id}">Open</button>
                      <button class="btn danger" type="button" data-act="deleteProject" data-id="${p.id}">Delete</button>
                    </td>
                  </tr>`
                        )
                        .join("")
                    : `<tr><td colspan="3" class="muted">No projects yet.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `)
  );

  $("#btnCreateProject").onclick = async () => {
    const name = ($("#projName").value || "").trim();
    if (!name) return setToast("Enter a project name.");
    const id = uid("proj");
    const ts = now();
    await dbPut("projects", { id, name, createdAt: ts, updatedAt: ts, activeScriptId: null });
    state.activeProjectId = id;
    localStorage.setItem("filmassist.activeProjectId", id);
    setToast("Project created.");
    route();
  };

  $("#btnImportScript").onclick = () => openScriptImportModal();
  $("#btnImportScript")?.toggleAttribute("disabled", !active);

  $("#btnGoBreakdown").onclick = () => (location.hash = "#/breakdown");
  $("#btnGoBreakdown")?.toggleAttribute("disabled", !active);

  view.querySelectorAll("button[data-act]").forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.id;
      const act = b.dataset.act;
      if (act === "setActive") {
        state.activeProjectId = id;
        localStorage.setItem("filmassist.activeProjectId", id);
        setToast("Active project set.");
        route();
      } else if (act === "deleteProject") {
        if (!confirm("Delete this project? (Local data will be removed.)")) return;
        await deleteProject(id);
        setToast("Project deleted.");
        route();
      }
    };
  });
}

async function deleteProject(projectId) {
  // Simple: delete project record; keep other objects for now (future: cascade).
  await dbDelete("projects", projectId);
  if (state.activeProjectId === projectId) {
    state.activeProjectId = null;
    localStorage.removeItem("filmassist.activeProjectId");
  }
}

function escapeHtml(str) {
  return (str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function openScriptImportModal() {
  const body = el(`
    <div>
      <div class="muted small" style="margin-bottom:10px">
        Upload a <b>PDF</b> or <b>.txt</b>, or paste text. The app detects scenes using headings like <b>INT.</b>, <b>EXT.</b>, <b>INT/EXT.</b>.
      </div>
      <div class="row">
        <div>
          <div class="field">
            <label>Script title</label>
            <input id="scriptTitle" class="input" placeholder="e.g., My Short Film v1" />
          </div>
          <div class="field">
            <label>Upload (.pdf or .txt)</label>
            <input id="scriptFile" class="input" type="file" accept=".pdf,application/pdf,.txt,text/plain" />
          </div>
          <div id="dropZone" class="card" style="box-shadow:none; background:rgba(255,255,255,.04); border-radius:12px; padding:12px">
            <div style="font-weight:800; margin-bottom:4px">Or drag & drop a PDF here</div>
            <div class="muted small">No renaming needed — we’ll use the file name as a default title.</div>
          </div>
        </div>
        <div>
          <div class="field">
            <label>Paste script text</label>
            <textarea id="scriptText" class="input" placeholder="Paste script here..."></textarea>
          </div>
        </div>
      </div>
    </div>
  `);

  const footer = el(`
    <div style="display:flex; gap:10px; width:100%; justify-content:flex-end">
      <button class="btn secondary" value="cancel">Cancel</button>
      <button id="btnDoImport" class="btn" value="default" type="button">Import</button>
    </div>
  `);

  footer.querySelector("#btnDoImport").onclick = async () => {
    try {
      const project = await getActiveProject();
      if (!project) return setToast("Create or open a project first.");

      const file = body.querySelector("#scriptFile").files?.[0] || null;
      const pasted = body.querySelector("#scriptText").value || "";

      const defaultTitleFromFile = file?.name ? file.name.replace(/\.(pdf|txt)$/i, "") : "";
      const title =
        (body.querySelector("#scriptTitle").value || "").trim() ||
        defaultTitleFromFile ||
        "Script";

      const rawText = file ? await readScriptFileAsText(file) : pasted;
      if (!rawText.trim()) return setToast("Paste text or upload a PDF/.txt file.");

      const scriptId = uid("script");
      const ts = now();
      await dbPut("scripts", {
        id: scriptId,
        projectId: project.id,
        title,
        rawText,
        createdAt: ts,
        updatedAt: ts
      });

      const parsedScenes = parseScriptToScenes(rawText);
      const normalizedScenes =
        parsedScenes.length > 0
          ? parsedScenes
          : [
              {
                idx: 1,
                heading: "FULL SCRIPT (no INT/EXT headings detected)",
                location: "",
                timeOfDay: "",
                rawBlock: rawText,
                notes: ""
              }
            ];

      const sceneRows = normalizedScenes.map((s) => ({
        id: uid("scene"),
        projectId: project.id,
        scriptId,
        idx: s.idx,
        heading: s.heading,
        location: s.location,
        timeOfDay: s.timeOfDay,
        rawBlock: s.rawBlock,
        notes: "",
        createdAt: ts,
        updatedAt: ts
      }));

      for (const row of sceneRows) await dbPut("scenes", row);

      await dbPut("projects", {
        ...project,
        updatedAt: ts,
        activeScriptId: scriptId
      });

      setToast(`Imported ${sceneRows.length} scenes.`);
      modal.close();
      location.hash = "#/breakdown";
    } catch (e) {
      console.error(e);
      setToast(`Import failed: ${e.message || e}`);
    }
  };

  const fileInput = body.querySelector("#scriptFile");
  fileInput.onchange = async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    const cur = (body.querySelector("#scriptTitle").value || "").trim();
    if (!cur && f.name) body.querySelector("#scriptTitle").value = f.name.replace(/\.(pdf|txt)$/i, "");
  };

  const dz = body.querySelector("#dropZone");
  dz.addEventListener("dragover", (e) => {
    e.preventDefault();
    dz.style.borderColor = "rgba(124,92,255,.55)";
  });
  dz.addEventListener("dragleave", () => {
    dz.style.borderColor = "rgba(255,255,255,.10)";
  });
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.style.borderColor = "rgba(255,255,255,.10)";
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    fileInput.files = e.dataTransfer.files;
    if (!(body.querySelector("#scriptTitle").value || "").trim() && f.name) {
      body.querySelector("#scriptTitle").value = f.name.replace(/\.(pdf|txt)$/i, "");
    }
    setToast("File selected.");
  });

  openModal({ title: "Import script", bodyEl: body, footerEl: footer });
}

async function readScriptFileAsText(file) {
  const name = (file?.name || "").toLowerCase();
  const type = (file?.type || "").toLowerCase();
  const isPdf = type === "application/pdf" || name.endsWith(".pdf");
  const isTxt = type.startsWith("text/") || name.endsWith(".txt");

  if (isTxt) return await file.text();
  if (isPdf) return await extractTextFromPdf(file);

  // Fallback: try as text
  return await file.text();
}

async function loadPdfJs() {
  if (window.pdfjsLib) return window.pdfjsLib;

  // Load locally vendored pdf.js module (no internet required).
  try {
    const pdfjsLib = await import("./vendor/pdf.min.mjs");
    // pdf.js expects a worker; point it to our local worker module.
    pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";
    window.pdfjsLib = pdfjsLib;
    return pdfjsLib;
  } catch (e) {
    throw new Error(
      "Failed to load PDF importer (pdf.js). Make sure `vendor/pdf.min.mjs` and `vendor/pdf.worker.min.mjs` exist."
    );
  }
}

async function extractTextFromPdf(file) {
  setToast("Reading PDF…");
  const pdfjsLib = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  let out = "";
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    // Reconstruct line breaks by grouping items by Y coordinate (PDF text often has no newlines).
    const items = (tc.items || [])
      .map((it) => {
        const str = typeof it.str === "string" ? it.str : "";
        const tr = it.transform || [];
        const x = tr[4] ?? 0;
        const y = tr[5] ?? 0;
        return { str, x, y };
      })
      .filter((it) => it.str.trim().length > 0);

    // Sort: top-to-bottom (y desc), left-to-right (x asc)
    items.sort((a, b) => (b.y - a.y) || (a.x - b.x));

    const lines = [];
    let curY = null;
    let cur = [];
    const yTol = 2.0; // tolerance for same line

    for (const it of items) {
      if (curY === null) {
        curY = it.y;
        cur.push(it);
        continue;
      }
      if (Math.abs(it.y - curY) <= yTol) {
        cur.push(it);
      } else {
        cur.sort((a, b) => a.x - b.x);
        lines.push(cur.map((c) => c.str).join(" ").replace(/\s{2,}/g, " ").trim());
        curY = it.y;
        cur = [it];
      }
    }
    if (cur.length) {
      cur.sort((a, b) => a.x - b.x);
      lines.push(cur.map((c) => c.str).join(" ").replace(/\s{2,}/g, " ").trim());
    }

    const pageText = lines.join("\n");
    out += `\n${pageText}\n`;
  }
  return out.trim();
}

async function renderBreakdown() {
  const project = await getActiveProject();
  if (!project) {
    view.innerHTML = "";
    view.append(el(`<div class="card"><div class="h1">Breakdown</div><div class="muted">Create a project first.</div></div>`));
    return;
  }

  const scenes = (await dbGetAll("scenes", "projectId", project.id)).sort((a, b) => a.idx - b.idx);
  const elements = await dbGetAll("elements", "projectId", project.id);

  const activeSceneId = localStorage.getItem("filmassist.activeSceneId") || scenes[0]?.id || null;
  const scene = scenes.find((s) => s.id === activeSceneId) || scenes[0] || null;
  if (scene) localStorage.setItem("filmassist.activeSceneId", scene.id);

  const sceneEls = scene ? elements.filter((e) => e.sceneId === scene.id) : [];
  const guessed = scene ? guessElementsFromSceneText(scene.rawBlock) : { characters: [], props: [], sfx: [] };

  view.innerHTML = "";
  view.append(
    el(`
      <div class="grid">
        <div class="col12">
          <div class="card">
            <div class="h1">Script breakdown</div>
            <div class="muted">Pick a scene, then tag cast/props/etc. Keep it simple—this is built for students.</div>
            ${
              scene
                ? `<div class="muted small" style="margin-top:8px"><b>Viewing:</b> Scene ${scene.idx} • ${escapeHtml(scene.heading || "")}</div>`
                : ""
            }
          </div>
        </div>

        <div class="col6">
          <div class="card">
            <div class="field">
              <label>Scene</label>
              <select id="sceneSel" class="input">
                ${
                  scenes.length
                    ? scenes
                        .map(
                          (s) => `<option value="${s.id}" ${scene?.id === s.id ? "selected" : ""}>${s.idx}. ${escapeHtml(s.heading || "")}</option>`
                        )
                        .join("")
                    : `<option value="">(No scenes yet — import a script)</option>`
                }
              </select>
            </div>
            ${
              scene
                ? `<div class="muted small"><b>Location:</b> ${escapeHtml(scene.location || "")} • <b>Time:</b> ${escapeHtml(scene.timeOfDay || "")}</div>`
                : `<div class="muted small">Import a script to begin.</div>`
            }
            <div class="divider"></div>
            <div class="muted small" style="margin-bottom:6px">Scene text</div>
            <div class="card" style="background:rgba(255,255,255,.04); box-shadow:none; border-radius:12px">
              <pre style="margin:0; white-space:pre-wrap; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; font-size:12px; color:var(--text)">${escapeHtml(scene?.rawBlock || "")}</pre>
            </div>
          </div>
        </div>

        <div class="col6">
          <div class="card">
            <div class="h1" style="margin:0 0 8px 0">Tags</div>
            <div class="muted small" style="margin-bottom:10px">Add items you’ll need on set. Keep notes optional.</div>
            <div class="row">
              <div>
                <div class="field">
                  <label>Type</label>
                  <select id="elType" class="input">
                    <option value="CAST">CAST</option>
                    <option value="PROPS">PROPS</option>
                    <option value="WARDROBE">WARDROBE</option>
                    <option value="MAKEUP">MAKEUP</option>
                    <option value="SFX">SFX/VFX</option>
                    <option value="LOCATION">LOCATION</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                </div>
              </div>
              <div>
                <div class="field">
                  <label>Name</label>
                  <input id="elName" class="input" placeholder="e.g., JORDAN, Backpack, Fake blood" />
                </div>
              </div>
            </div>
            <div class="field">
              <label>Notes (optional)</label>
              <input id="elNotes" class="input" placeholder="Anything important?" />
            </div>
            <button id="btnAddEl" class="btn" type="button" ${scene ? "" : "disabled"}>Add tag</button>

            <div class="divider"></div>
            <div class="muted small" style="margin-bottom:8px">Current scene tags</div>
            <div id="pillBox">
              ${
                sceneEls.length
                  ? sceneEls
                      .map(
                        (e) => `<span class="pill"><b>${escapeHtml(e.type)}</b> ${escapeHtml(
                          e.name
                        )}${e.notes ? ` <span class="muted small">(${escapeHtml(e.notes)})</span>` : ""} <span class="x" data-del="${e.id}">✕</span></span>`
                      )
                      .join("")
                  : `<div class="muted small">No tags yet.</div>`
              }
            </div>

            <div class="divider"></div>
            <div class="muted small" style="margin-bottom:6px">Suggestions (optional)</div>
            <div class="muted small">Tap to add quickly (you can edit later).</div>
            <div style="margin-top:8px">
              ${renderSuggestionPills("CAST", guessed.characters)}
              ${renderSuggestionPills("PROPS", guessed.props)}
              ${renderSuggestionPills("SFX", guessed.sfx)}
            </div>
          </div>
        </div>
      </div>
    `)
  );

  $("#sceneSel").onchange = () => {
    localStorage.setItem("filmassist.activeSceneId", $("#sceneSel").value);
    route();
  };
  $("#sceneSel").oninput = $("#sceneSel").onchange;

  $("#btnAddEl").onclick = async () => {
    const type = $("#elType").value;
    const name = ($("#elName").value || "").trim();
    const notes = ($("#elNotes").value || "").trim();
    if (!scene) return;
    if (!name) return setToast("Add a name.");
    const ts = now();
    await dbPut("elements", {
      id: uid("el"),
      projectId: project.id,
      sceneId: scene.id,
      type,
      name,
      notes,
      createdAt: ts,
      updatedAt: ts
    });
    $("#elName").value = "";
    $("#elNotes").value = "";
    setToast("Tag added.");
    route();
  };

  view.querySelectorAll("[data-del]").forEach((x) => {
    x.onclick = async () => {
      await dbDelete("elements", x.dataset.del);
      setToast("Removed.");
      route();
    };
  });

  view.querySelectorAll("[data-suggest]").forEach((p) => {
    p.onclick = async () => {
      if (!scene) return;
      const type = p.dataset.type;
      const name = p.dataset.suggest;
      const ts = now();
      await dbPut("elements", {
        id: uid("el"),
        projectId: project.id,
        sceneId: scene.id,
        type,
        name,
        notes: "Suggested",
        createdAt: ts,
        updatedAt: ts
      });
      setToast("Added suggestion.");
      route();
    };
  });
}

function renderSuggestionPills(type, items) {
  if (!items?.length) return "";
  return items
    .slice(0, 12)
    .map(
      (t) =>
        `<span class="pill" data-suggest="${escapeHtml(t)}" data-type="${escapeHtml(type)}"><b>${escapeHtml(type)}</b> ${escapeHtml(t)}</span>`
    )
    .join("");
}

async function renderShots() {
  const project = await getActiveProject();
  if (!project) return (view.innerHTML = `<div class="card"><div class="h1">Shots</div><div class="muted">Create a project first.</div></div>`);
  const scenes = (await dbGetAll("scenes", "projectId", project.id)).sort((a, b) => a.idx - b.idx);
  const shots = await dbGetAll("shots", "projectId", project.id);

  view.innerHTML = "";
  view.append(
    el(`
      <div class="card">
        <div class="h1">Shot list (simple)</div>
        <div class="muted">Add shots per scene. Keep it light: ID + description + notes.</div>
        <div class="divider"></div>
        <div class="row">
          <div class="field">
            <label>Scene</label>
            <select id="shotScene" class="input">
              ${scenes.map((s) => `<option value="${s.id}">${s.idx}. ${escapeHtml(s.heading)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Shot ID</label>
            <input id="shotId" class="input" placeholder="e.g., 12A, 12B" />
          </div>
        </div>
        <div class="field">
          <label>Description</label>
          <input id="shotDesc" class="input" placeholder="e.g., CU JORDAN reacts to the text message" />
        </div>
        <div class="field">
          <label>Notes</label>
          <input id="shotNotes" class="input" placeholder="optional" />
        </div>
        <button id="btnAddShot" class="btn" type="button">Add shot</button>

        <div class="divider"></div>
        <table class="table">
          <thead><tr><th>Scene</th><th>Shot</th><th>Description</th><th>Notes</th><th>Actions</th></tr></thead>
          <tbody>
            ${
              shots.length
                ? shots
                    .sort((a, b) => (a.shotId || "").localeCompare(b.shotId || ""))
                    .map((sh) => {
                      const sc = scenes.find((s) => s.id === sh.sceneId);
                      return `<tr>
                        <td class="muted">${sc ? `${sc.idx}` : "?"}</td>
                        <td><b>${escapeHtml(sh.shotId || "")}</b></td>
                        <td>${escapeHtml(sh.description || "")}</td>
                        <td class="muted">${escapeHtml(sh.notes || "")}</td>
                        <td><button class="btn danger" type="button" data-delshot="${sh.id}">Delete</button></td>
                      </tr>`;
                    })
                    .join("")
                : `<tr><td colspan="5" class="muted">No shots yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `)
  );

  $("#btnAddShot").onclick = async () => {
    const sceneId = $("#shotScene").value;
    const shotId = ($("#shotId").value || "").trim();
    const description = ($("#shotDesc").value || "").trim();
    const notes = ($("#shotNotes").value || "").trim();
    if (!sceneId || !shotId || !description) return setToast("Scene, Shot ID, and Description are required.");
    const ts = now();
    await dbPut("shots", {
      id: uid("shot"),
      projectId: project.id,
      sceneId,
      shotId,
      description,
      notes,
      createdAt: ts,
      updatedAt: ts
    });
    $("#shotId").value = "";
    $("#shotDesc").value = "";
    $("#shotNotes").value = "";
    setToast("Shot added.");
    route();
  };

  view.querySelectorAll("[data-delshot]").forEach((b) => {
    b.onclick = async () => {
      await dbDelete("shots", b.dataset.delshot);
      setToast("Deleted.");
      route();
    };
  });
}

async function renderSchedule() {
  const project = await getActiveProject();
  if (!project) return (view.innerHTML = `<div class="card"><div class="h1">Schedule</div><div class="muted">Create a project first.</div></div>`);
  const scenes = (await dbGetAll("scenes", "projectId", project.id)).sort((a, b) => a.idx - b.idx);
  const days = (await dbGetAll("shootDays", "projectId", project.id)).sort((a, b) => a.dayNumber - b.dayNumber);
  const links = await dbGetAll("shootDayScenes", "projectId", project.id);

  view.innerHTML = "";
  view.append(
    el(`
      <div class="card">
        <div class="h1">Schedule</div>
        <div class="muted">Create shoot days and assign scenes. (Simple, student-friendly.)</div>
        <div class="divider"></div>

        <div class="row">
          <div class="field">
            <label>New shoot day #</label>
            <input id="dayNum" class="input" type="number" min="1" placeholder="1" />
          </div>
          <div class="field">
            <label>Date (optional)</label>
            <input id="dayDate" class="input" type="date" />
          </div>
          <div class="field">
            <label>Location (optional)</label>
            <input id="dayLoc" class="input" placeholder="e.g., Campus hallway" />
          </div>
        </div>
        <button id="btnAddDay" class="btn" type="button">Add shoot day</button>

        <div class="divider"></div>
        <div class="row">
          <div class="card" style="flex:1 1 420px; background:rgba(255,255,255,.04); box-shadow:none">
            <div class="muted small" style="margin-bottom:8px">Unscheduled scenes</div>
            <div id="unscheduled">
              ${renderSceneList(scenes, new Set(links.map((l) => l.sceneId)))}
            </div>
          </div>
          <div class="card" style="flex:1 1 420px; background:rgba(255,255,255,.04); box-shadow:none">
            <div class="muted small" style="margin-bottom:8px">Shoot days</div>
            <div id="days">
              ${
                days.length
                  ? days
                      .map((d) => {
                        const assigned = links
                          .filter((l) => l.shootDayId === d.id)
                          .sort((a, b) => a.orderIdx - b.orderIdx)
                          .map((l) => scenes.find((s) => s.id === l.sceneId))
                          .filter(Boolean);
                        return `
                          <div class="card" style="margin-bottom:12px; box-shadow:none; background:rgba(18,28,58,.55)">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px">
                              <div>
                                <b>Day ${d.dayNumber}</b>
                                <div class="muted small">${d.dateISO || ""} ${d.location ? "• " + escapeHtml(d.location) : ""}</div>
                              </div>
                              <div style="display:flex; gap:8px">
                                <button class="btn secondary" type="button" data-open-callsheet="${d.id}">Call sheet</button>
                                <button class="btn danger" type="button" data-delday="${d.id}">Delete</button>
                              </div>
                            </div>
                            <div class="divider"></div>
                            <div class="muted small" style="margin-bottom:6px">Assign a scene</div>
                            <div style="display:flex; gap:10px; flex-wrap:wrap">
                              <select class="input" data-assign-sel="${d.id}" style="flex:1 1 260px">
                                ${scenes.map((s) => `<option value="${s.id}">${s.idx}. ${escapeHtml(s.heading)}</option>`).join("")}
                              </select>
                              <button class="btn" type="button" data-assign-btn="${d.id}">Assign</button>
                            </div>
                            <div class="divider"></div>
                            <div class="muted small" style="margin-bottom:6px">Assigned scenes</div>
                            ${
                              assigned.length
                                ? `<ul style="margin:0; padding-left:18px">
                                    ${assigned
                                      .map(
                                        (s) =>
                                          `<li><b>${s.idx}</b> <span class="muted">${escapeHtml(s.heading)}</span> <button class="btn secondary" style="padding:4px 8px; margin-left:8px" type="button" data-unassign="${d.id}:${s.id}">Remove</button></li>`
                                      )
                                      .join("")}
                                   </ul>`
                                : `<div class="muted small">None yet.</div>`
                            }
                          </div>
                        `;
                      })
                      .join("")
                  : `<div class="muted small">No shoot days yet.</div>`
              }
            </div>
          </div>
        </div>
      </div>
    `)
  );

  $("#btnAddDay").onclick = async () => {
    const dayNumber = parseInt($("#dayNum").value || "", 10);
    if (!Number.isFinite(dayNumber) || dayNumber <= 0) return setToast("Enter a valid day number.");
    const dateISO = ($("#dayDate").value || "").trim();
    const location = ($("#dayLoc").value || "").trim();
    const ts = now();
    await dbPut("shootDays", {
      id: uid("day"),
      projectId: project.id,
      dayNumber,
      dateISO,
      location,
      notes: "",
      createdAt: ts,
      updatedAt: ts
    });
    setToast("Shoot day added.");
    route();
  };

  view.querySelectorAll("[data-delday]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete this shoot day?")) return;
      await dbDelete("shootDays", b.dataset.delday);
      setToast("Deleted.");
      route();
    };
  });

  view.querySelectorAll("[data-assign-btn]").forEach((b) => {
    b.onclick = async () => {
      const dayId = b.dataset.assignBtn;
      const sel = view.querySelector(`[data-assign-sel="${dayId}"]`);
      const sceneId = sel.value;
      const orderIdx =
        links.filter((l) => l.shootDayId === dayId).sort((a, b) => b.orderIdx - a.orderIdx)[0]?.orderIdx + 1 || 1;
      await dbPut("shootDayScenes", {
        id: uid("dsc"),
        projectId: project.id,
        shootDayId: dayId,
        sceneId,
        orderIdx,
        createdAt: now()
      });
      setToast("Assigned.");
      route();
    };
  });

  view.querySelectorAll("[data-unassign]").forEach((b) => {
    b.onclick = async () => {
      const [dayId, sceneId] = b.dataset.unassign.split(":");
      const link = links.find((l) => l.shootDayId === dayId && l.sceneId === sceneId);
      if (!link) return;
      await dbDelete("shootDayScenes", link.id);
      setToast("Removed.");
      route();
    };
  });

  view.querySelectorAll("[data-open-callsheet]").forEach((b) => {
    b.onclick = () => {
      localStorage.setItem("filmassist.activeShootDayId", b.dataset.openCallsheet);
      location.hash = "#/callsheet";
    };
  });
}

function renderSceneList(scenes, scheduledSet) {
  const uns = scenes.filter((s) => !scheduledSet.has(s.id));
  if (!uns.length) return `<div class="muted small">All scenes scheduled.</div>`;
  return `<ul style="margin:0; padding-left:18px">${uns
    .map((s) => `<li><b>${s.idx}</b> <span class="muted">${escapeHtml(s.heading)}</span></li>`)
    .join("")}</ul>`;
}

async function renderCallSheet() {
  const project = await getActiveProject();
  if (!project) return (view.innerHTML = `<div class="card"><div class="h1">Call Sheet</div><div class="muted">Create a project first.</div></div>`);
  const days = (await dbGetAll("shootDays", "projectId", project.id)).sort((a, b) => a.dayNumber - b.dayNumber);
  const scenes = (await dbGetAll("scenes", "projectId", project.id)).sort((a, b) => a.idx - b.idx);
  const links = await dbGetAll("shootDayScenes", "projectId", project.id);
  const elements = await dbGetAll("elements", "projectId", project.id);
  const callSheets = await dbGetAll("callSheets", "projectId", project.id);

  const activeShootDayId = localStorage.getItem("filmassist.activeShootDayId") || days[0]?.id || null;
  const day = days.find((d) => d.id === activeShootDayId) || days[0] || null;
  if (day) localStorage.setItem("filmassist.activeShootDayId", day.id);

  const assignedScenes = day
    ? links
        .filter((l) => l.shootDayId === day.id)
        .sort((a, b) => a.orderIdx - b.orderIdx)
        .map((l) => scenes.find((s) => s.id === l.sceneId))
        .filter(Boolean)
    : [];

  const sceneIds = new Set(assignedScenes.map((s) => s.id));
  const dayElements = elements.filter((e) => sceneIds.has(e.sceneId));

  const cast = uniqByName(dayElements.filter((e) => e.type === "CAST"));
  const props = uniqByName(dayElements.filter((e) => e.type === "PROPS"));

  const existing = day ? callSheets.find((c) => c.shootDayId === day.id) : null;
  const cs = existing || {
    id: day ? uid("cs") : null,
    projectId: project.id,
    shootDayId: day?.id || "",
    callTime: "09:00",
    crewCallTime: "08:00",
    weather: "",
    notes: ""
  };

  view.innerHTML = "";
  view.append(
    el(`
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap">
          <div>
            <div class="h1" style="margin:0">Call sheet</div>
            <div class="muted small">Print this page to PDF for sharing.</div>
          </div>
          <div style="display:flex; gap:10px">
            <button id="btnPrint" class="btn secondary" type="button">Print / Save PDF</button>
            <button id="btnSaveCS" class="btn" type="button">Save</button>
          </div>
        </div>
        <div class="divider"></div>

        <div class="row">
          <div class="field">
            <label>Shoot day</label>
            <select id="daySel" class="input">
              ${days.map((d) => `<option value="${d.id}" ${day?.id === d.id ? "selected" : ""}>Day ${d.dayNumber}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Date</label>
            <input id="csDate" class="input" value="${escapeHtml(day?.dateISO || "")}" placeholder="YYYY-MM-DD" />
          </div>
          <div class="field">
            <label>Location</label>
            <input id="csLoc" class="input" value="${escapeHtml(day?.location || "")}" placeholder="Location" />
          </div>
        </div>

        <div class="row">
          <div class="field">
            <label>Crew call</label>
            <input id="crewCall" class="input" value="${escapeHtml(cs.crewCallTime || "")}" placeholder="08:00" />
          </div>
          <div class="field">
            <label>Call time</label>
            <input id="callTime" class="input" value="${escapeHtml(cs.callTime || "")}" placeholder="09:00" />
          </div>
          <div class="field">
            <label>Weather (optional)</label>
            <input id="weather" class="input" value="${escapeHtml(cs.weather || "")}" placeholder="Sunny, 65°F" />
          </div>
        </div>

        <div class="field">
          <label>Notes</label>
          <textarea id="csNotes" class="input" placeholder="Safety, parking, meal, gear...">${escapeHtml(cs.notes || "")}</textarea>
        </div>

        <div class="divider"></div>
        <div class="h1" style="font-size:16px; margin:0 0 8px 0">Scenes</div>
        ${
          assignedScenes.length
            ? `<ul style="margin:0; padding-left:18px">
                ${assignedScenes.map((s) => `<li><b>${s.idx}</b> ${escapeHtml(s.heading)}</li>`).join("")}
               </ul>`
            : `<div class="muted">No scenes assigned to this shoot day yet. Add them in the Schedule tab.</div>`
        }

        <div class="divider"></div>
        <div class="row">
          <div class="card" style="background:rgba(255,255,255,.04); box-shadow:none">
            <div class="h1" style="font-size:16px; margin:0 0 8px 0">Cast</div>
            ${cast.length ? cast.map((c) => `<div class="pill"><b>CAST</b> ${escapeHtml(c.name)}</div>`).join("") : `<div class="muted small">None tagged yet.</div>`}
          </div>
          <div class="card" style="background:rgba(255,255,255,.04); box-shadow:none">
            <div class="h1" style="font-size:16px; margin:0 0 8px 0">Props</div>
            ${props.length ? props.map((p) => `<div class="pill"><b>PROPS</b> ${escapeHtml(p.name)}</div>`).join("") : `<div class="muted small">None tagged yet.</div>`}
          </div>
        </div>
      </div>
    `)
  );

  $("#btnPrint").onclick = () => window.print();

  $("#daySel").onchange = () => {
    localStorage.setItem("filmassist.activeShootDayId", $("#daySel").value);
    route();
  };

  $("#btnSaveCS").onclick = async () => {
    if (!day) return setToast("Create a shoot day first.");
    const ts = now();
    const updatedDay = {
      ...day,
      dateISO: ($("#csDate").value || "").trim(),
      location: ($("#csLoc").value || "").trim(),
      updatedAt: ts
    };
    await dbPut("shootDays", updatedDay);

    const obj = {
      id: existing?.id || uid("cs"),
      projectId: project.id,
      shootDayId: day.id,
      crewCallTime: ($("#crewCall").value || "").trim(),
      callTime: ($("#callTime").value || "").trim(),
      weather: ($("#weather").value || "").trim(),
      notes: ($("#csNotes").value || "").trim(),
      createdAt: existing?.createdAt || ts,
      updatedAt: ts
    };
    await dbPut("callSheets", obj);
    setToast("Saved.");
  };
}

function uniqByName(items) {
  const seen = new Set();
  const out = [];
  for (const i of items) {
    const key = (i.name || "").toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(i);
  }
  return out;
}

async function openExportModal() {
  const project = await getActiveProject();
  if (!project) return setToast("Open a project first.");
  const data = await dbExportProject(project.id);
  const json = JSON.stringify(data, null, 2);

  const body = el(`
    <div>
      <div class="muted small" style="margin-bottom:10px">This exports your project as a JSON file you can share or back up.</div>
      <div class="field">
        <label>Preview</label>
        <textarea class="input" style="min-height:240px">${escapeHtml(json)}</textarea>
      </div>
    </div>
  `);
  const footer = el(`
    <div style="display:flex; gap:10px; width:100%; justify-content:flex-end">
      <button class="btn secondary" value="cancel">Close</button>
      <button id="btnDownload" class="btn" type="button">Download .json</button>
    </div>
  `);
  footer.querySelector("#btnDownload").onclick = () => {
    const blob = new Blob([json], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(project.name || "project").replaceAll(/\s+/g, "_")}.filmassist.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  openModal({ title: "Export project", bodyEl: body, footerEl: footer });
}

async function openImportModal() {
  const body = el(`
    <div>
      <div class="muted small" style="margin-bottom:10px">Import a previously exported <b>.filmassist.json</b> file.</div>
      <div class="field">
        <label>Select file</label>
        <input id="importFile" class="input" type="file" accept="application/json,.json" />
      </div>
      <div class="muted small">Note: this doesn’t delete existing projects.</div>
    </div>
  `);
  const footer = el(`
    <div style="display:flex; gap:10px; width:100%; justify-content:flex-end">
      <button class="btn secondary" value="cancel">Cancel</button>
      <button id="btnDoImportJson" class="btn" type="button">Import</button>
    </div>
  `);
  footer.querySelector("#btnDoImportJson").onclick = async () => {
    const f = body.querySelector("#importFile").files?.[0];
    if (!f) return setToast("Pick a JSON file.");
    try {
      const payload = JSON.parse(await f.text());
      const projectId = await dbImportProject(payload);
      state.activeProjectId = projectId;
      localStorage.setItem("filmassist.activeProjectId", projectId);
      setToast("Imported.");
      modal.close();
      location.hash = "#/projects";
      route();
    } catch (e) {
      console.error(e);
      setToast(`Import failed: ${e.message || e}`);
    }
  };

  openModal({ title: "Import project", bodyEl: body, footerEl: footer });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("SW registration failed", e));
}

function wireTopButtons() {
  $("#btnExport").onclick = () => openExportModal();
  $("#btnImport").onclick = () => openImportModal();
  $("#btnSyncStatus").onclick = () =>
    setToast("Offline-first: your data is stored locally in this browser.");
}

window.addEventListener("hashchange", route);
window.addEventListener("load", async () => {
  loadActiveProjectId();
  await ensureSeedProject();
  wireTopButtons();
  registerServiceWorker();
  route();
});

window.addEventListener("unhandledrejection", (event) => {
  console.error("Unhandled promise rejection:", event.reason);
  setToast(`Error: ${event.reason?.message || event.reason || "Unknown error"}`);
});

