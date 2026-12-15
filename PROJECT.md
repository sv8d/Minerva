# MINERVA — Project Documentation

> Status: **Phase 6 complete** (Cloud & advanced)
> Last updated: 2026-12-15

---

## 1. Product overview

**MINERVA** is a visual-first creative planning workspace for developers.
Product philosophy: *"Collect freely. Explore creatively. Turn ideas into reality."*

MINERVA bridges inspiration and implementation:

- **Collect** visual references (images, screenshots, photos, UI references, web links), sticky notes, text, colors, shapes and connectors on an infinite canvas.
- **Explore** ideas through three canvas appearances (Studio / Canvas / Board) that share identical underlying board data.
- **Turn ideas into reality** via the AI Creative Director, project identity, product brief and development blueprint.

MINERVA is a desktop-first application (Tauri 2, target OS: Windows) with a React/TypeScript/Vite frontend that can later run in the browser. Local-first: no account required for basic use.

---

## 2. Architecture (Phase 0 decisions)

### 2.1 High-level stack

| Layer | Technology | Rationale |
| --- | --- | --- |
| Desktop shell | Tauri 2 (Rust backend) | Native window, filesystem access, IPC, system integration. Target: Windows (WebView2). |
| Frontend | React 19 + TypeScript (strict) + Vite | UI, canvas interaction model, design system. |
| Styling | Tailwind CSS + shadcn/ui-style primitives (custom MINERVA design system on top) | Progressive disclosure, refined typography. |
| State | Zustand (frontend/UI state) + TanStack Query-style async (AI, storage) | Small, no boilerplate. |
| Backend language | Rust (idiomatic) | Native ops, persistence, background processing. |
| Database | SQLite via `sqlx` (queries) + `sqlx::migrate` (schema migrations) | Local-first, embedded, zero-config. |
| AI | Provider-agnostic abstraction (OpenAI-compatible + Anthropic-compatible endpoints, structured outputs via JSON schema) | No hardcoding; keys stored in OS keychain via Tauri secure store, never in frontend source. |
| Validation | Zod (frontend), `serde` + `validator` on Rust types | Contract between frontend and backend. |

### 2.2 Frontend / Rust communication

- **Commands (Rust → frontend):** `invoke('project_create', { name })`, `invoke('board_save', ...)`, etc.
- **Events:** Rust emits `projects:changed`, `board:saved:<boardId>`; frontend listens via `listen`.
- All domain data crosses the boundary as **validated, versioned JSON**. Frontend owns Zod schemas; Rust owns serde structs. Values crossing are the same shared TypeScript types mirrored in Rust (see `packages/shared` or `crates/minerva-core`).
- Async work (AI, image processing) is spawned as Tauri async commands (`#[tauri::command]` async fns) or via Tokio tasks; never on the UI thread.

### 2.3 Shared business logic

- Domain types, zod schemas, context-preparation logic, palette utilities → shared TS package (`@minerva/shared`) and Rust crate (`minerva-core`) kept in sync manually during Phase 0/1 (documented duplication decision; revisit when codegen is introduced).
- Persistence logic stays in Rust; frontend never writes to SQLite directly.

### 2.4 Platform split (browser later)

- Desktop persistence: SQLite via Rust (Tauri).
- Browser persistence: IndexedDB adapter in the frontend, selected by a storage interface (`IStorageAdapter`). Same TS domain API on both.
- File access: Tauri filesystem capability on desktop; browser `File`/`Blob` APIs on web.
- All platform differences behind interfaces (`IFileSystem`, `IStorage`).

---

## 3. Canvas engine evaluation and decision

### 3.1 Requirements (from the product spec)

Custom elements, infinite panning and zooming, drag & drop, resize, rotation, selection & multi-selection, grouping, connectors, image support, custom rendering, serialization/persistence, undo/redo, clipboard, duplicate, delete, context menus, keyboard shortcuts, three shared-data appearances (Studio / Canvas / Board), optional presentation mode.

### 3.2 Candidate engines

| Engine | License | Infinite pan/zoom | Drag/resize | Rotation | Multi-select | Grouping | Connectors w/ endpoints | Image support | Custom rendering | Serialization | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **tldraw** | Custom "tldraw license": source-available, **not** open source. Production requires a license key (100-day trial, paid commercial, or hobby w/ watermark). | ✅ | ✅ | ✅ (selection rotation handle) | ✅ | partial | partial | ✅ | custom shapes via ShapeUtil | scene JSON | **Rejected** — cannot ship MINERVA without per-project license negotiation; minor-version breakage. |
| **Excalidraw** (`@excalidraw/excalidraw`) | **MIT** | ✅ | ✅ | ✅ (rotate handle for selected shapes) | ✅ | partial | lines/arrows exist; endpoint config minimal | ✅ (upload/paste) | limited (custom element rendering is an open feature request, issue #4957) | scene JSON | **Rejected as sole engine** — MIT is fine, but native grouping, configurable connector endpoints, MINERVA-specific custom element types (image cards, sticky notes, color swatches, web references), and the three shared-data appearances are not provided out of the box; would need heavy adapter layer. |
| **React Flow (@xyflow/react)** | MIT | ✅ | ✅ (nodes) | ❌ (no rotation) | ✅ | manual | manual | ✅ | ✅ (custom nodes) | custom (JSON) | Rejected — lacks rotation and grouping primitives. |
| **Custom in-house engine** | — | ✅ (built) | ✅ (built) | ✅ (built) | ✅ (built) | ✅ (built) | ✅ (built) | ✅ (built) | ✅ (built) | ✅ (built) | **Recommended** — full control of MINERVA semantics; no license risk; engine isolated behind a `CanvasEngine` interface for future replacement. |

### 3.3 Decision

**Build a purpose-designed, in-house canvas engine**, isolated behind a small interface (`CanvasEngine`), because:

1. tldraw's license blocks production use without a key (unacceptable for a product expected to be shipped freely).
2. Excalidraw's MIT license is acceptable, but its feature gaps (grouping, configurable connector endpoints, MINERVA-specific custom element types, three shared-data appearance modes, presentation navigation) make it a poor base without a large, risky adapter.
3. MINERVA's requirements (rotation of arbitrary nodes, groups moving together, appearance modes that only change presentation, presentation mode navigation) demand first-class engine semantics that no MIT candidate provides.

Trade-off: we accept development cost of the engine now to avoid license/adapter risk later. The engine is kept modular and replaceable (interface + adapters), so it can be swapped for Excalidraw/React Flow later if licensing constraints change.

### 3.4 Engine design principles

- Coordinate system: world coordinates (infinite), viewport transform (pan/zoom) kept in engine state; screen = world × viewport.
- Element model (shared by all appearances): `type, id, x, y, w, h, rotation (deg), opacity, text, color, url, parent (group id | null), z (layer order)`.
- Rendering: DOM/SVG-based rendering layer with React components for element visuals (fast iteration, easy styling per appearance mode). A Canvas2D/WebGL path may replace DOM rendering later if profiling requires it.
- Interactions: pointer events; transient interaction state in memory; persisted changes debounced.
- Undo/redo: command stack (snapshots or inverse commands), flushed on discrete commits.

---

## 4. Proposed folder structure (Phase 1 baseline)

```
minerva/
├── PROJECT.md
├── package.json                 # npm workspaces root
├── pnpm-workspace.yaml          # or "workspaces" in package.json
├── tsconfig.base.json
├── apps/
│   └── web/                     # React + TS + Vite frontend
│       ├── src/
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── features/
│       │   │   ├── dashboard/     # workspace dashboard (projects CRUD, search, favorites)
│       │   │   ├── project/       # project workspace shell
│       │   │   ├── canvas/        # canvas engine, elements, appearances, selection, export
│       │   │   ├── ai/           # AI Creative Director (provider abstraction, suggestions)
│       │   │   ├── identity/     # project identity & branding
│       │   │   ├── docs/         # product brief, development blueprint
│       │   │   └── library/      # inspiration & asset library
│       │   ├── state/           # Zustand stores
│       │   ├── canvas-engine/   # custom infinite canvas engine (core interactions)
│       │   ├── design-system/   # MINERVA design tokens + UI primitives
│       │   ├── lib/            # shared TS utils, types
│       └── index.html
├── crates/
│   ├── minerva-core/            # domain models, serde types, zod-mirror schemas, context prep
│   ├── minerva-storage/         # SQLite access, migrations
│   ├── minerva-ai/              # provider abstraction, prompt building, structured outputs
│   └── minerva-tauri/          # Tauri commands, events, permissions, app setup
├── src-tauri/                  # Tauri 2 app shell (or the tauri crate lives here)
│   ├── migrations/             # SQL migrations (sqlx)
│   └── capabilities/           # Tauri permission files
└── docs/                       # architecture decision records (ADRs)
```

Recommended concrete layout (Tauri 2 default):

```
minerva/
├── apps/web/                  # React frontend (Vite)
├── src-tauri/                 # Rust backend (Tauri 2)
├── shared/                    # TypeScript shared domain types + Zod schemas
└── packages/                  # optional shared packages (design system, canvas engine)
```

`shared/` is the single source of truth for domain types in TS; Rust mirrors them (serde). Cross-language drift is mitigated by tests.

---

## 5. Database design (SQLite, sqlx migrations)

Migrations in `src-tauri/migrations`. Tables (initial):

```sql
projects (
  id TEXT PRIMARY KEY,           -- uuid
  name TEXT NOT NULL,
  description TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  cover TEXT,                   -- asset id or path
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

boards (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

elements (   -- one row per canvas element; `data` holds type-specific fields
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  type TEXT NOT NULL,          -- image | note | text | swatch | link | shape | connector | frame
  x REAL NOT NULL, y REAL NOT NULL,
  w REAL NOT NULL, h REAL NOT NULL,
  rotation REAL NOT NULL DEFAULT 0,
  opacity REAL NOT NULL DEFAULT 1,
  parent_id TEXT REFERENCES elements(id),   -- group/frame parent
  z INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,         -- JSON (type-specific payload: url, text, color, caption, annotation, endpoints...)
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

assets (      -- image/file blobs are stored on disk (or blob store), metadata here
  id TEXT PRIMARY KEY,
  project_id TEXT,           -- nullable: assets can be board-scoped or global
  path TEXT NOT NULL,       -- absolute or project-relative path
  mime TEXT,
  width INTEGER, height INTEGER,
  created_at INTEGER NOT NULL
);

project_identity (   -- key/value pairs for product name, tagline, description, palette, typography, etc.
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  kv TEXT NOT NULL   -- JSON object
);

docs (        -- product brief / development blueprint documents
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,  -- brief | blueprint
  title TEXT NOT NULL,
  content TEXT NOT NULL,  -- Markdown
  updated_at INTEGER NOT NULL
);

settings (  -- key/value pairs (e.g. AI provider config as JSON)
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

ai_suggestions (  -- every AI suggestion is persisted with status: pending | accepted | rejected | modified
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,   -- palette | naming | typography | uix | ideation | direction | analysis
  payload TEXT NOT NULL, -- JSON
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);

accepted_decisions (  -- user-approved decisions become persistent project context
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
```

Notes:

- Element-specific payloads live in `data` JSON (avoids N tables); queries filter by `type`, `board_id`, `parent_id`.
- Image blobs: stored via Tauri filesystem API into a local assets directory (e.g. `{appData}/minerva/assets`); DB stores metadata only. No large binaries in element JSON.
- Indexes: `elements(board_id)`, `elements(parent_id)`, `elements(type)`.
- Later: sync metadata table (Supabase) with a version/row-hash column for conflict detection; do not overwrite whole boards.

---

## 6. Milestone plan (incremental, per product spec)

- **M0 — Phase 0 (this doc).** Repository inspection, architecture, engine evaluation, data model, milestone plan.
- **M1 — Phase 1: Application foundation.** Tauri 2 shell (Rust), React+Vite+TS strict, Tailwind design system, workspace dashboard (create/rename/duplicate/archive/delete/search/favorite, description, thumbnail), project workspace shell, SQLite persistence + migrations, basic navigation. Checkpoint: `PROJECT.md` updated.
- **M2 — Phase 2: Canvas engine.** Custom infinite canvas core (pan/zoom, wheel/trackpad, zoom-to-fit/selection, drag/drop, resize, rotate, multi-select, grouping, layer order, undo/redo, clipboard/copy-paste/duplicate/delete, context menu, keyboard shortcuts, autosave/debounced persistence). Elements: image cards, sticky notes, text blocks, color swatches, web references, shapes, connectors, frames. Three appearances (Studio corkboard style, Canvas clean with dot grid, Board distraction-free) sharing identical data; appearance switching never mutates content.
- **M3 — Phase 3: Canvas refinement.** Contextual property panel (dimensions, rotation, opacity, color, layer position, annotation), keyboard shortcut map, minimap, focus mode, presentation mode (hide chrome/handles, navigate frames/areas, optional project title, exit anytime), layer management, image annotations, export (PNG, PDF, selected area, full board, Markdown).
- **M4 — Phase 4: AI Creative Director.** Provider abstraction (structured outputs, error/rate-limit/loading/cancel handling, key storage), project context engine (collects projects, elements, annotations, colors, links, groups, accepted decisions; no AI call on every move), explicit "Analyze Board", palette generation (hex, names, rationale, contrast), naming & branding suggestions, typography recommendations, UI/UX direction, ideation, multiple creative directions (compare/combine/save/select), suggestion management (accept/reject/modify/save/add-to-board/alternative) with persistent accepted decisions.
- **M5 — Phase 5: Documentation outputs.** Project identity area (name, tagline, description, personality, palette, typography, logo refs, visual direction), editable product brief (14 sections, per-section regeneration), development blueprint (overview, functional/non-functional requirements, feature breakdown, user stories, flows, UI/UX guidance, design system, data models, architecture, stack, API, security, milestones, acceptance criteria), export as Markdown and PDF.
- **M6 — Phase 6: Cloud & advanced.** Optional Supabase (auth, cloud backup, asset storage, cross-device sync) with offline edits, conflict detection (row hashes/versions), retry; browser compatibility (IndexedDB adapter); browser extension deliberately deferred.

---

## 7. Performance considerations (baseline requirements)

- UI thread: only React rendering and pointer handling; no DB writes during pointer movement. DB writes debounced (e.g. 500 ms) + flush on discrete commits.
- Canvas: DOM/SVG rendering for MVP (easier theming per appearance); switch to Canvas2D/WebGL only after profiling large boards.
- Images: load via object URLs; cache decoded images; lazy-render offscreen; background processing (resize/compress) in Rust/Tokio tasks.
- Large boards: keep element count and query patterns indexed; avoid re-rendering all elements on every selection change (memoize element views; only selected/transformed elements re-render).
- Rust: use parameterized queries; batched inserts for element saves.

---

## 8. Technical risks & mitigations

| Risk | Mitigation |
| --- | --- |
| tldraw license blocks production | Evaluated; rejected. Custom engine chosen. |
| Excalidraw feature gaps (grouping, custom elements, connector endpoints) | Evaluated; rejected as sole engine; gaps documented as motivation for custom engine. |
| Rotation drift / interaction bugs (common in canvas engines) | Use rotation around a fixed anchor (selection center); add tests for geometry math. |
| Cross-language type drift (TS ↔ Rust) | Keep domain types small & versioned; add contract tests in Phase 1. |
| AI provider schema drift / bad structured output | Provider abstraction with JSON-schema prompt; validate with Zod; retry with backoff; store raw payload for debugging. |
| Sync conflicts (future Supabase) | Version rows (updated_at/hash); last-writer-wins with merge for content-addressed assets; document strategy before Phase 6. |
| Windows/WebView2 quirks | Target WebView2; test pointer/trackpad behavior; keep web fallback possible. |

---

## 9. Important decisions (summary)

1. **Custom in-house canvas engine** (interface `CanvasEngine`), because tldraw's license is unacceptable and Excalidraw/React Flow lack required semantics (rotation of arbitrary nodes, grouping, connector endpoints, three shared-data appearance modes).
2. **Tauri 2 + Rust + SQLite (sqlx)** for desktop persistence; IndexedDB adapter later for browser.
3. **Excalidraw and other MIT engines are recorded here for provenance** (decision record in `docs/adr/`).
4. **AI is provider-agnostic**, never called implicitly; explicit "Analyze Board" and meaningful-change triggers only.
5. **AI never modifies the board silently**; every suggestion requires explicit accept/reject/modify.

---

## 10. Implemented functionality (Phase 1)

### Application foundation
- **Tauri 2 application**: Rust backend (`src-tauri/`) with `build.rs` + `tauri-build`, config `tauri.conf.json` (identifier `com.minerva`), placeholder app icon (`icons/icon.ico`).
- **Frontend**: React 19 + TypeScript (strict) + Vite 6 + Tailwind CSS 4 (via `@tailwindcss/vite`), npm workspaces (`apps/web`, root scripts incl. `npm run tauri`).
- **Design system seed**: MINERVA design tokens in `apps/web/src/index.css` (warm neutral canvas, ink, accent terracotta, refined typography); minimal UI primitives built with Tailwind.
- **IPC**: Tauri commands (`invoke`) + serde DTOs with camelCase fields mirroring TS types in `apps/web/src/lib/api.ts`.

### Workspace dashboard
- Create / rename / set description / duplicate / archive / unarchive / delete (with confirmation dialog) projects.
- Favorite (star) toggle, search by name and description, creation and modification dates.
- Project card grid; opening a project navigates to the project workspace.

### Project workspace (basic)
- Back navigation to dashboard.
- Create and list boards per project; no canvas yet (deliberately deferred to Phase 2).

### Persistence & data
- SQLite through sqlx with compile-time embedded migration `001_init.sql` (tables: `projects`, `boards`).
- DB file: `%APPDATA%\com.minerva\minerva.db` (auto-created via `create_if_missing(true)`).
- `ON DELETE CASCADE` for boards; project duplication also copies boards.
- Validated inputs (non-empty name), parameterized queries, typed DTOs.

### Verification performed
- `npm run build --workspace apps/web` — TypeScript strict check + Vite production build passed.
- `cargo build` / `cargo test` in `src-tauri` — 3 unit tests passed (DTO camelCase serialization, migration schema creation, duplication semantics).
- Launched `target/debug/minerva.exe` — app starts and stays running (no panic); DB file created. GUI interaction testing in this environment was not possible; interactions are wired through IPC and typechecked.

### Phase 2 additions

- **Canvas engine** (`apps/web/src/canvas-engine/`): world/screen coordinate transforms, infinite pan & zoom (wheel/trackpad, zoom-to-fit, zoom-to-selection), marquee and multi-selection, drag, resize, rotation (15° snap with Shift), grouping/ungrouping via frames, layer ordering, alignment tools, undo/redo, internal clipboard, duplicate, delete, context menu, keyboard shortcuts.
- **Elements**: image cards (upload / drag & drop / Ctrl+V paste), sticky notes, text blocks, color swatches, web references, shapes (rectangle / ellipse / line), connectors with configurable endpoints, frames. Image annotations are editable in the property panel.
- **Three appearances**: Studio (warm cork/paper styling), Canvas (white + dot grid), Board (clean, distraction-free). All three render the same board data; switching never mutates content.
- **Presentation mode**: hides toolbars/handles, shows project/board title and frame-navigation buttons, exits at any time.
- **Autosave**: debounced (600 ms) full-board element save via Rust `board_save_elements`, with flush on unmount; no DB writes during pointer movement. Status indicator in the workspace.
- **Asset storage**: dropped/pasted images are written to `%APPDATA%\com.minerva\assets` by Rust `asset_store` and displayed via the Tauri asset protocol; no binary blobs in board JSON.
- **IPC**: new commands `board_load_elements`, `board_save_elements`, `asset_store`; migration `002_elements.sql` (`elements`, `assets` tables).
- **Verification**: frontend build passed; 6 Vitest tests passed (geometry round-trip, union bounds, add/undo/redo, duplicate, group/ungroup, delete-with-children); 3 Rust tests passed; app starts cleanly and DB contains all expected tables.

### Phase 3 additions

- **Minimap** (`Minimap.tsx`): scaled board overview with viewport rectangle; click to navigate.
- **Focus mode** (`F` key / toolbar): dims all unselected elements and connectors.
- **Layer management** (`LayersPanel.tsx`): z-ordered list, select, hide/show, move up/down.
- **Keyboard shortcut help**: `?` button in the toolbar with a complete shortcut card; `Esc` closes overlays.
- **Export** (`export.ts`): PNG, PDF (lazy-loaded jsPDF), Markdown, and JSON; full board or selected area; native save dialog via `tauri-plugin-dialog`; Rust `asset_data` and `export_write_file` commands. SVG is generated from board data and rasterized to PNG; embedded image assets are read from disk, so no binary data lives in board JSON.
- **Performance**: element rows are memoized (`React.memo`) with stable callbacks so pointer drags only re-render affected elements; PDF dependency is code-split.
- **Verification**: frontend build passed; 8 Vitest tests passed (including SVG generation and selection-only export); Rust tests passed; app starts cleanly.

### Phase 4 additions (AI Creative Director)

- **Provider abstraction** (`src-tauri/src/ai.rs`): provider-agnostic request command (`ai_request`) with OpenAI-compatible (`/chat/completions`, bearer auth, `response_format: json_object`) and Anthropic-compatible (`/messages`, `x-api-key` + `anthropic-version`) paths, configurable base URL + model, explicit model defaults per provider. Errors surface HTTP status with a truncated body; HTTP 429 is reported as "Rate limit reached. Please retry in a moment."
- **Key storage**: API keys are stored via the Rust `keyring` crate (Windows Credential Manager, service `minerva`) through `ai_key_set` / `ai_key_has`. Keys are never stored in the frontend or in the `settings` DB table.
- **Settings persistence**: `settings` table (migration `003_ai.sql`) stores provider config; commands `ai_settings_get` / `ai_settings_set`.
- **Structured outputs**: frontend Zod schemas per suggestion kind (`apps/web/src/features/ai/schemas.ts`); prompts embed the JSON shape in `apps/web/src/features/ai/prompts.ts` and the shared system prompt; fenced JSON is unwrapped and validated. Only explicit actions (buttons) trigger AI calls; the project context (project name/description, board elements with annotations/colors/links/groups, accepted decisions) is built on demand via `buildProjectContext` (`context.ts`) — never on canvas moves.
- **Suggestion kinds**: `analysis` (Analyze Board: summary, mood, patterns, colors, inconsistencies, intentionalContrasts, improvements), `palette` (colors with hex/name/rationale, contrastNotes), `naming`, `typography`, `uix`, `ideation`, `directions` (min 2 directions, with per-direction Compare (side-by-side view against another direction) and Combine (merged direction with deduplicated palette)). Suggestions persist in `ai_suggestions` with status pending/accepted/rejected/modified/saved; accepted ones also persist in `accepted_decisions` (they become part of project context).
- **Suggestion management** (AIPanel): Accept (records decision), Reject, Modify (edit payload JSON, re-validated with Zod), Save, Alternative (regenerate), Add to board (palette swatches / naming text / direction notes / key-value summary note). Rate-limit/empty-response/timeout produce a visible error with Retry; a cancel button aborts in-flight generation (request-id guard).
- **UI**: "AI Director" toolbar toggle, floating AI panel (provider/key settings, per-kind tabs, generate buttons, suggestion history, accepted decisions list).

### Phase 4 verification

- Frontend build passed; 11 Vitest tests passed (3 new: suggestion schema validation incl. fenced JSON, malformed rejection, project context prep with annotations and decisions).
- Rust `cargo build` / `cargo test` passed (3 tests, extended to assert the new `settings`, `ai_suggestions`, `accepted_decisions` tables exist); app starts cleanly and the DB contains the new tables.

### Phase 5 additions (Documentation outputs)

- **Migration** `004_identity_docs.sql`: `project_identity` (project_id, kv JSON blob) and `docs` (id, project_id, kind `brief | blueprint`, title, content Markdown, updated_at) tables.
- **Identity** (`src-tauri/src/docs.rs` + `apps/web/src/features/docs/api.ts`): `identity_get` / `identity_set` commands with `ProjectIdentityDto` (name, tagline, description, personality, palette [{name, hex}], typography {headingFont, bodyFont, personality, usage, rationale}, logoRefs, visualDirection). Missing identity defaults from the project name. TS zod schema (`identitySchema`) validates edits.
- **Docs** (`doc_list`, `doc_get`, `doc_save`, `doc_delete`, `doc_ensure`): the brief has 14 sections and the blueprint has 14 sections (see `apps/web/src/features/docs/sections.ts`, mirrored in Rust `BRIEF_SECTIONS` / `BLUEPRINT_SECTIONS`). `doc_ensure` creates the default set on first use.
- **Brief & blueprint editing** (`DocsPanel.tsx`): select a section, edit title + Markdown content, save via `doc_save`; per-section **Regenerate** calls the AI provider through `ai_request` (doc-section prompt, response parsed with a `{"content": string}` Zod schema).
- **Export** (`apps/web/src/features/docs/exportDocs.ts`): `buildDocsMarkdown(identity, docs)` renders identity + brief/blueprint sections as Markdown; `exportDocs("markdown" | "pdf", projectId)` saves via the native dialog + `exportWriteFile` (PDF via lazy jsPDF text rendering).
- **UI**: "Docs" toolbar toggle (`CanvasWorkspace` / `Toolbar`) opens the docs panel (identity editor + doc list/editor) next to the AI panel.
- **Tests**: 6 new Vitest tests (section counts 14/14, identity parse, doc-section parse incl. fenced JSON, markdown rendering). Rust tests extended to assert the new tables; 6 Rust tests total.

### Phase 5 verification

- Frontend build passed; 18 Vitest tests passed.
- Rust `cargo build` / `cargo test` passed (6 tests, incl. new `docs::tests` for section counts and default identity).

### Phase 6 additions (Cloud & advanced)

- **Cloud config** (`src-tauri/src/cloud.rs`): `cloud_config_get` / `cloud_config_set` commands storing `{ url, anonKey }` (Supabase project URL + anon key) in the `settings` table. In the browser build the config falls back to `localStorage`. The anon key is a public client key; data protection relies on Supabase Row Level Security policies.
- **Generic save commands**: `project_save`, `board_save`, `board_delete` (Rust) with matching TS bindings, enabling the sync engine to apply remote records through the same storage path as local edits.
- **Storage adapter** (`apps/web/src/features/storage/`): `IStorageAdapter` interface with two full implementations — `TauriAdapter` (SQLite via Rust commands) and `IndexedDbAdapter` (browser IndexedDB, database `minerva`, stores `projects`/`boards`/`elements`/`identity`/`docs` with `byProject`/`byBoard` indexes) — selected by platform via `createStorageAdapter()`.
- **Sync engine** (`apps/web/src/features/cloud/sync.ts`): content hashing (stable stringify + FNV-1a), 3-way planning against stored base hashes (push / pull / conflict), exponential-backoff retry (`withRetry`), and a Supabase PostgREST transport (`createSupabaseTransport`: GET select + POST upsert with `Prefer: resolution=merge-duplicates`). Offline edits are naturally supported: local changes queue as records and push on the next sync. Tables synced: `projects`, `boards`, `elements`, `project_identity`, `docs`.
- **Conflict policy**: when both sides changed a record, nothing is overwritten automatically — the Cloud panel lists each conflict with **Use local** / **Use remote** actions (`resolveConflict`). This was the user-selected policy.
- **Supabase schema** (`supabase/schema.sql`): table definitions (`id`, `project_id`, `payload` jsonb, `hash`, `updated_at`) plus Row Level Security policies (permissive examples to be restricted per user). No live Supabase project was available during development, so tests use in-memory fakes (`FakeAdapter`/`FakeTransport`).
- **UI**: "Cloud" toolbar toggle opens `CloudPanel` (config form, Sync now with retry + error display, conflict resolution list).
- **Tests**: 10 new sync tests (hash stability, plan scenarios, retry, end-to-end push/pull/conflict/resolve against fakes) and 2 IndexedDB adapter tests (via `fake-indexeddb` devDependency). Totals: 30 Vitest tests, 6 Rust tests.

### Phase 6 verification

- Frontend build passed; 30 Vitest tests passed.
- Rust `cargo build` / `cargo test` passed (6 tests).

### Post-Phase-6 follow-ups (tombstones, app icon, inspiration library)

- **Sync deletion tombstones**: `planSync` now compares base records too — a record missing locally (unchanged remotely) pushes a delete; missing remotely (unchanged locally) pulls a delete; delete-vs-edit surfaces as a conflict for manual resolution. `CloudTransport.deleteRecords` issues PostgREST `DELETE ... ?id=in.(...)`. Base persistence moved to v2 (`minerva.sync.base.v2`, entries carry `{hash, projectId, boardId}`) with v1 migration. `identity_delete` command + adapter `deleteIdentity` added. 6 new sync tests (16 total in `sync.test.ts`).
- **Designed app icon**: cream block-"M" monogram on the MINERVA terracotta (`#c2410c`) rounded square, generated at 16–512px into `src-tauri/icons/icon.ico` (replacing the placeholder).
- **Inspiration library** (`apps/web/src/features/library/`, migration `005_library.sql`): `library_items` (kind `image | link | note`, title, url, asset_path, JSON `tags`, optional `project_id` scope — null means global). Commands `library_list` (project items + globals), `library_add`, `library_delete`. `LibraryPanel` (toolbar "Library" toggle) supports adding items (image upload via `assetStore`), lists thumbnails/tags, deletes items, and drops items onto the board at the viewport center (`libraryItemToInsert` mapping: image → image element, link → web reference, note → sticky note). 5 new Vitest tests.

### Follow-up verification

- Frontend build passed; 41 Vitest tests passed.
- Rust `cargo build` / `cargo test` passed (6 tests, incl. `library_items` migration assertion).

### Remaining-work pass (transport verification, logo uploads, bulk docs, postcss fix, image downscaling)

- **Supabase transport verified over real HTTP**: `transport.test.ts` spins up a local fake PostgREST server (GET select / POST upsert / DELETE `id=in.(...)`, apikey check) and exercises `createSupabaseTransport` + a full `runSync` round-trip (push → no-op → delete) through actual HTTP. Live-project verification still needs credentials; the wire format is now proven locally.
- **Logo uploads**: `IdentityEditor` gained an "Upload logo" file picker (stores via `asset_store`, appends the path to `logoRefs`) and renders thumbnails for local image refs (manual URLs/paths still editable as text).
- **Bulk doc generation**: DocsPanel "Fill empty" button regenerates every empty brief/blueprint section sequentially via the AI provider (stops on first error, keeps already-saved sections); save/regenerate now preserve the selected section.
- **PostCSS workaround removed**: root cause found — a UTF-8 BOM in root `package.json` broke Vite's PostCSS config search. BOM stripped; `apps/web/postcss.config.js` deleted; `@types/node` added as a devDependency (needed by the HTTP transport test).
- **Image downscaling in Rust**: `asset_store` now runs `process_image` (new `image` crate dependency, png/jpeg/webp features): images with a longest edge over 2048px are thumbnailed and re-encoded in the same format; small/undecodable inputs are stored unchanged. 4 new Rust unit tests.

### Remaining-work verification

- Frontend build passed (without `postcss.config.js`); 45 Vitest tests passed.
- Rust `cargo build` / `cargo test` passed (10 tests, incl. 4 image-processing tests).

### Canvas refinements (rotation-aware resize, connector edges, large-board profiling)

- **Rotation-aware resize** (`resizeElement` in `geometry.ts`, used by `CanvasSurface`): the pointer delta is rotated into the element's local frame, sizes clamp to a 20px minimum, and the opposite anchor corner stays fixed in world space. At rotation 0 it matches the previous axis-aligned behavior exactly.
- **Connector edge endpoints**: connectors store `fromSide` / `toSide` (`center | top | right | bottom | left`; absent means `center`, so old boards are unaffected). `connectorAnchor` computes rotation-aware world points used by both `ConnectorLayer` and SVG export; the property panel gained From-side / To-side selects.
- **Large-board profiling** (`perf.test.ts`, 1500 elements on this machine): marquee hit-test 0.7ms, union bounds 0.5ms, autosave JSON serialization 1.7ms (325 KiB payload), duplicate-selection 5.5ms, undo 5.3ms, drag commit 0.7ms — each guarded by a 5s regression budget. Data-layer work is not the bottleneck; DOM node count is the remaining ceiling.

### Canvas-refinement verification

- Frontend build passed; 55 Vitest tests passed (7 new geometry tests, 2 new export connector tests, 1 perf smoke test).
- Rust unchanged in this pass (`cargo test` still passes, 10 tests).

### Live-stack verification (local Postgres + PostgREST)

- Stood up the exact server stack Supabase runs — embedded PostgreSQL 19 + official PostgREST 12.2.0 Windows binary — applied `supabase/schema.sql`, created `authenticator`/`anon` roles with grants, and authenticated with a signed HS256 anon JWT.
- New env-gated `live.test.ts` (`MINERVA_SUPABASE_URL` / `MINERVA_SUPABASE_ANON_KEY`; skipped in normal runs) verified upsert/fetch/delete and a full sync round-trip over real HTTP against that stack: **2/2 passed**.
- Bug found and fixed by the live run: bare PostgREST mounts tables at the root while hosted Supabase uses the `/rest/v1` gateway prefix. `resolveRestBase()` now appends `/rest/v1` for hosted URLs, honors an explicit suffix, and uses bare local PostgREST at root (unit-tested).
- Environment note: the Windows PostgREST binary needs `libpq.dll` on PATH (provided by the embedded Postgres binaries).
- Verification: frontend build passed; 58 Vitest tests passed + 2 live tests skipped without env (2/2 passed with the stack up); Rust unchanged (10 tests).

---

## 11. Current milestone

**Phase 6 - complete.** Cloud & advanced: Supabase-backed cloud sync (config-driven, upsert-based) with content-hash conflict detection and user-resolved conflicts, exponential-backoff retry, offline edits via the local record model, and a full IndexedDB storage adapter for browser persistence selected by platform. Supabase tables/policies are provided in `supabase/schema.sql`; no live project was available, so the engine is verified against in-memory fakes. All preceding phases were approved by the user.

## 12. Known limitations

- Identity editing supports the implemented fields; logo refs accept uploaded image assets (stored via `asset_store`) or manual paths/URLs, with thumbnails for local image files. Richer branding metadata may be extended later.
- Brief/blueprint sections are created with empty content; full content authoring is manual (per-section regeneration is AI-assisted, and "Fill empty" bulk-generates all empty sections).
- Cloud sync supports per-user accounts: sign in with email/password in the Cloud panel; rows are scoped by `auth.uid()` via RLS policies in `supabase/schema.sql`, and the access token is sent as the bearer credential (anon key only for apikey). The transport is verified live against a local Postgres + PostgREST stack using `supabase/schema-local.sql` (no auth.uid() available there). A hosted Supabase project still needs to be created by the user (account + email verification) — no browser session with a Supabase login was available to automate it.
- Images are downscaled in Rust on store (longest edge capped at 2048px, re-encoded as PNG/JPEG/WebP); formats the `image` crate cannot decode are stored as-is.
- PNG/PDF export renders board content as SVG→canvas; exact CSS appearance (e.g. texture) is approximated. Legacy images without `assetPath` are now embedded from inline `data:` URIs or fetched/inlined from URLs (falling back to a live href if CORS blocks).
- Large-board data operations are profiled (all core ops <10ms at 1500 elements), and rendering now culls off-screen elements/connectors to the viewport (+margin) via `visibleElements`, so DOM node count scales with the visible area rather than total board size. No Canvas2D/WebGL renderer yet.
- TS ↔ Rust DTOs are generated from `src-tauri/src/models.rs` by `scripts/generate-types.mjs` (`npm run types:generate`) into `apps/web/src/lib/generated-types.ts`; feature API modules re-export the generated interfaces. Input-only DTOs with optional serde fields (e.g. `NewProjectInput.description`) remain hand-written.
- Structured logging writes timestamped levels to `%APPDATA%\com.minerva\minerva.log` (capped at 2 MiB, trimmed on init) via `logger.rs`; the `log_tail` command exposes recent lines to the UI. AI requests and cloud config saves are logged.
- The in-app browser can reach Supabase but could not drive the Tauri desktop window (separate process); UI verification was done via screenshots supplied by the user. The hosted project was created and configured through the logged-in Supabase dashboard in the in-app browser.

### Hosted Supabase setup (completed via the logged-in browser session)

- Organization "MINERVA" (Free), project "MINERVA Cloud" (`jtslczkfckjitvxjcvzp`, region eu-west-1) created in the user's Supabase account.
- `supabase/schema.sql` applied in the SQL Editor; first attempt revealed missing grants (`42501 permission denied for table projects`) — fixed by adding `grant usage on schema public to authenticated` and per-table `grant select, insert, update, delete ... to authenticated` to the schema, then re-applied.
- Auth user `minerva@minerva.app` created (auto-confirmed) in Supabase Auth; app config (`cloud`) and session (`cloud_session`: access + refresh tokens) seeded in `%APPDATA%\com.minerva\minerva.db`.
- Rust commands `cloud_session_get/set`, `cloud_sign_in`, `cloud_refresh` persist and refresh the Supabase session; the Cloud panel restores the session on mount and refreshes before each sync/resolve.
- Live verification against hosted Supabase: upsert 201, select 200 (`user_id = 40eed224-…`), delete 204, and anon-only select 401 (RLS enforced).
- Verification: frontend build passed; 67 Vitest tests passed; Rust `cargo test` passed (12 tests).

## 13. Next steps

1. Cloud is now **live**: project `jtslczkfckjitvxjcvzp` (`https://jtslczkfckjitvxjcvzp.supabase.co`, organization MINERVA) with `supabase/schema.sql` applied, auth user `minerva@minerva.app` created, and URL/anon key/session seeded into the app's local settings. Verified: authenticated upsert/select/delete round-trip works with `user_id` scoped by RLS; anon requests are denied (401). Access tokens refresh automatically via `cloud_refresh` (stored access + refresh tokens in settings).
2. Update this document after each milestone.

### Final polish pass (all remaining optional items)

- **Structured logging** (`logger.rs`, `log_commands.rs`): timestamped levels (DEBUG/INFO/WARN/ERROR) appended to `{app_data}/minerva.log` (2 MiB cap, trimmed on init), `log_tail` command for the last N lines, startup + AI + cloud events logged. 2 Rust tests (ISO-like timestamps, write/tail).
- **Identity timestamp**: migration `006_identity_timestamp.sql` adds `updated_at` to `project_identity`; `identity_set` stamps it, reads backfill legacy rows, and cloud sync now uses the real timestamp instead of 0.
- **Per-user cloud auth + RLS**: `supabase/schema.sql` now scopes every sync table to `auth.uid()` with four RLS policies per table (no permissive anon access); `supabase/schema-local.sql` keeps a permissive mirror for the credential-free local verification stack. Cloud panel gained Supabase email/password sign-in (`cloudSignIn` via `/auth/v1/token`), token storage, sign-out, and sync gated on sign-in; the transport sends the access token as bearer (apikey stays the anon key).
- **TS↔Rust codegen**: `scripts/generate-types.mjs` parses Rust structs (serde renames, Option/Vec/nested DTOs) into `apps/web/src/lib/generated-types.ts`; `npm run types:generate`. API modules now re-export generated types; input-only DTOs with optional fields stay hand-written.
- **Higher-fidelity export**: SVG export embeds legacy images from inline `data:` URIs, or fetches/inlines remote URLs with a live-href fallback on CORS failure (new test).
- **Viewport culling**: `visibleElements()` filters elements and connectors to the viewport (+200px margin) each render, with `ResizeObserver`-tracked surface size; connectors keep the full element map for endpoint anchoring. New culling test.
- **Verification**: frontend build passed; 67 Vitest tests passed (2 live tests re-verified against the rebuilt local Postgres + PostgREST stack); Rust `cargo test` passed (12 tests).

---
