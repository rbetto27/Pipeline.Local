/**
 * Pipeline de Eventos — app estática
 *
 * Capas:
 *  - DataStore: estado en memoria + lectura/escritura de events.json y assets
 *  - Persistence: File System Access API (desktop) o descarga Blob (fallback)
 *  - UI: timeline, formularios, modales, banner de modo
 *
 * Detección de modo:
 *  - Si existe window.showDirectoryPicker → modo "direct" (edición en disco)
 *  - Si no → modo "fallback" (solo lectura + descarga manual)
 *
 * Ruta por defecto (relativa a index.html):
 *  ./data/events.json  y  ./assets/
 *  Estructura: assets/, css/, data/, js/, index.html
 *  La carpeta elegida se recuerda en IndexedDB y se puede cambiar en cualquier momento.
 *
 * file:// / CORS (mejora #4):
 *  - fetch("data/events.json") suele fallar al abrir index.html como file://
 *  - En ese caso se pide cargar el JSON con <input type="file">
 *
 * Conflictos (OneDrive):
 *  - Antes de escribir se relee events.json y se compara un hash simple
 *    del contenido con el de la última lectura exitosa.
 */

(() => {
  "use strict";

  const ALLOWED_EXT = new Set([
    "jpg",
    "jpeg",
    "png",
    "pdf",
    "doc",
    "docx",
    "mp4",
    "webm",
    "mov",
    "m4v",
    "mp3",
    "wav",
    "ogg",
    "m4a",
    "aac",
  ]);
  const EXT_TO_TYPE = {
    jpg: "image",
    jpeg: "image",
    png: "image",
    pdf: "pdf",
    doc: "word",
    docx: "word",
    mp4: "video",
    webm: "video",
    mov: "video",
    m4v: "video",
    mp3: "audio",
    wav: "audio",
    ogg: "audio",
    m4a: "audio",
    aac: "audio",
  };

  const MAMMOTH_CDN =
    "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js";

  /**
   * Estructura por defecto del proyecto (ruta relativa a index.html):
   * ./
   *   assets/
   *     Documentos/
   *     Imagenes/
   *     videos/
   *     audios/
   *   css/
   *   data/events.json
   *   js/
   *   index.html
   */
  const PROJECT = {
    pickerId: "pipeline-Local-root",
    relativeRoot: "./",
    dataDir: "data",
    assetsDir: "assets",
    eventsFile: "events.json",
    eventsRelativePath: "data/events.json",
    assetsRelativePrefix: "assets/",
    assetFolders: {
      document: "Documentos",
      image: "Imagenes",
      video: "videos",
      audio: "audios",
    },
    expectedFolders: ["assets", "css", "data", "js"],
    idbName: "pipeline-Local-fs",
    idbStore: "handles",
    idbKey: "projectRoot",
  };

  function assetFolderForType(fileType) {
    if (fileType === "image") return PROJECT.assetFolders.image;
    if (fileType === "video") return PROJECT.assetFolders.video;
    if (fileType === "audio") return PROJECT.assetFolders.audio;
    return PROJECT.assetFolders.document;
  }

  function assetRelativePath(fileType, fileName) {
    return `${PROJECT.assetsRelativePrefix}${assetFolderForType(fileType)}/${fileName}`;
  }

  const ICONS = {
    open: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42 9.3-9.29H14V3zM5 5h6v2H7v10h10v-4h2v6H5V5z"/></svg>`,
    download: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 20h14v-2H5v2zM12 2 6.5 9H10v6h4V9h3.5L12 2z"/></svg>`,
    trash: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>`,
    edit: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"/></svg>`,
    expand: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>`,
    star: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>`,
    starOutline: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z"/></svg>`,
    view: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>`,
    chevronLeft: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>`,
    chevronRight: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>`,
  };

  // ─── Utils ───────────────────────────────────────────────────────────────

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  /** Hash simple FNV-1a 32-bit → hex (suficiente para detectar cambios de contenido). */
  function simpleHash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateLabel(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    try {
      return new Intl.DateTimeFormat("es", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(y, m - 1, d));
    } catch {
      return iso;
    }
  }

  /** Normaliza "HH:mm" o "HH:mm:ss" → "HH:mm", o "" si vacío/inválido. */
  function normalizeTime(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match) return "";
    const h = Number(match[1]);
    const min = Number(match[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return "";
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }

  function formatTimeLabel(time) {
    const t = normalizeTime(time);
    if (!t) return "";
    const [h, m] = t.split(":").map(Number);
    try {
      return new Intl.DateTimeFormat("es", {
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(2000, 0, 1, h, m));
    } catch {
      return t;
    }
  }

  function formatEventWhen(ev) {
    const dateLabel = formatDateLabel(ev.date);
    const timeLabel = formatTimeLabel(ev.time);
    return timeLabel ? `${dateLabel} · ${timeLabel}` : dateLabel;
  }

  function eventDateTimeAttr(ev) {
    const t = normalizeTime(ev.time);
    return t ? `${ev.date}T${t}` : ev.date;
  }

  /** Clave de orden: fecha + hora (sin hora → 00:00) + id. */
  function eventSortKey(ev) {
    const time = normalizeTime(ev.time) || "00:00";
    return `${ev.date}T${time}|${ev.id}`;
  }

  function fileExtension(name) {
    const i = String(name || "").lastIndexOf(".");
    return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
  }

  /** Determina el tipo real del adjunto (prioriza MIME y heurística de grabaciones). */
  function resolveAttachmentType(attachment, file) {
    const fileName = attachment?.fileName || file?.name || "";
    const ext = fileExtension(fileName);
    const mime = String(file?.type || "").toLowerCase();
    const nameLower = fileName.toLowerCase();

    if (mime.startsWith("audio/")) return "audio";
    if (mime.startsWith("image/")) return "image";
    if (mime === "application/pdf") return "pdf";
    if (
      mime.includes("word") ||
      mime.includes("officedocument.wordprocessingml")
    ) {
      return "word";
    }

    // Grabaciones de voz exportadas como contenedor de video (.mp4/.webm/.mov)
    // Ej: WhatsApp / notas de voz → "AUDIO-....mp4"
    const containerExt = new Set(["mp4", "m4v", "mov", "webm", "m4a"]);
    if (
      containerExt.has(ext) &&
      /(^|[^a-z])(audio|voz|voice|nota|grabacion|grabación|recording)([^a-z]|$)/i.test(
        nameLower
      )
    ) {
      return "audio";
    }

    if (mime.startsWith("video/")) return "video";
    if (EXT_TO_TYPE[ext]) return EXT_TO_TYPE[ext];
    if (attachment?.fileType) return String(attachment.fileType);
    return "pdf";
  }

  function sanitizeFileName(name) {
    return name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) || "archivo";
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function supportsDirectoryPicker() {
    return typeof window.showDirectoryPicker === "function";
  }

  // ─── Data layer ──────────────────────────────────────────────────────────

  const store = {
    events: [],
    contentHash: null,
    dirty: false,
    sortOrder: "desc",
    filterText: "",
    favoritesOnly: false,
    // eventId → Map(fileName → File) para modo fallback con múltiples adjuntos
    pendingAttachmentFiles: new Map(),
  };

  /** Sort estable: date + time (opcional) + id. */
  function sortedEvents(list = store.events) {
    const mult = store.sortOrder === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const ka = eventSortKey(a);
      const kb = eventSortKey(b);
      if (ka === kb) return 0;
      return ka < kb ? -1 * mult : 1 * mult;
    });
  }

  function normalizeSearchText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function filteredEvents() {
    const query = normalizeSearchText(store.filterText.trim());
    return store.events.filter((ev) => {
      if (store.favoritesOnly && !ev.favorite) return false;
      if (!query) return true;
      const title = normalizeSearchText(ev.title);
      const description = normalizeSearchText(ev.description);
      return title.includes(query) || description.includes(query);
    });
  }

  function serializeEvents() {
    return JSON.stringify({ events: store.events }, null, 2);
  }

  function applyParsedData(data, rawText) {
    if (!data || !Array.isArray(data.events)) {
      throw new Error('JSON inválido: se esperaba un objeto con arreglo "events".');
    }
    store.events = data.events.map(normalizeEvent);
    store.contentHash = simpleHash(rawText ?? serializeEvents());
    store.dirty = false;
  }

  function normalizeAttachmentItem(att) {
    if (!att || typeof att !== "object") return null;
    const fileName = String(att.fileName || "");
    const filePath = String(att.filePath || "");
    if (!fileName && !filePath) return null;
    return {
      fileName,
      fileType: resolveAttachmentType({
        fileName,
        fileType: att.fileType,
      }),
      filePath,
    };
  }

  function hasAttachment(ev) {
    return getAttachments(ev).length > 0;
  }

  function getAttachments(ev) {
    if (!ev) return [];
    if (Array.isArray(ev.attachments) && ev.attachments.length) {
      return ev.attachments.filter(Boolean);
    }
    if (ev.attachment?.filePath || ev.attachment?.fileName) {
      return [ev.attachment];
    }
    return [];
  }

  function getImageAttachments(ev) {
    return getAttachments(ev).filter((a) => resolveAttachmentType(a) === "image");
  }

  function syncPrimaryAttachment(attachments) {
    return attachments.length ? attachments[0] : null;
  }

  function normalizeEvent(ev) {
    const fromArray = Array.isArray(ev.attachments)
      ? ev.attachments.map(normalizeAttachmentItem).filter(Boolean)
      : [];
    const fromSingle = normalizeAttachmentItem(ev.attachment);
    const attachments = fromArray.length ? fromArray : fromSingle ? [fromSingle] : [];

    return {
      id: String(ev.id || uuid()),
      date: String(ev.date || ""),
      time: normalizeTime(ev.time),
      title: String(ev.title || ""),
      description: String(ev.description || ""),
      favorite: Boolean(ev.favorite),
      attachments,
      // Compatibilidad con lecturas antiguas
      attachment: syncPrimaryAttachment(attachments),
    };
  }

  function setPendingFile(eventId, fileName, file) {
    if (!store.pendingAttachmentFiles.has(eventId)) {
      store.pendingAttachmentFiles.set(eventId, new Map());
    }
    store.pendingAttachmentFiles.get(eventId).set(fileName, file);
  }

  function getPendingFile(eventId, fileName) {
    return store.pendingAttachmentFiles.get(eventId)?.get(fileName) || null;
  }

  function clearPendingForEvent(eventId) {
    store.pendingAttachmentFiles.delete(eventId);
  }

  function pendingFilesCount() {
    let n = 0;
    for (const map of store.pendingAttachmentFiles.values()) n += map.size;
    return n;
  }

  // ─── Persistencia del handle de carpeta (IndexedDB) ──────────────────────

  const folderStore = {
    openDb() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(PROJECT.idbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(PROJECT.idbStore)) {
            db.createObjectStore(PROJECT.idbStore);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error("No se pudo abrir IndexedDB"));
      });
    },

    async save(handle) {
      const db = await this.openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(PROJECT.idbStore, "readwrite");
        tx.objectStore(PROJECT.idbStore).put(handle, PROJECT.idbKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },

    async load() {
      const db = await this.openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(PROJECT.idbStore, "readonly");
        const req = tx.objectStore(PROJECT.idbStore).get(PROJECT.idbKey);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    },

    async clear() {
      const db = await this.openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(PROJECT.idbStore, "readwrite");
        tx.objectStore(PROJECT.idbStore).delete(PROJECT.idbKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };

  async function ensurePermission(handle, mode = "readwrite") {
    if (!handle) return false;
    const opts = { mode };
    if ((await handle.queryPermission(opts)) === "granted") return true;
    if ((await handle.requestPermission(opts)) === "granted") return true;
    return false;
  }

  // ─── Persistence: File System Access ─────────────────────────────────────

  const fsAccess = {
    rootHandle: null,
    dataDirHandle: null,
    assetsDirHandle: null,
    eventsFileHandle: null,

    async bindRoot(root, { persist = true } = {}) {
      this.rootHandle = root;
      this.dataDirHandle = await root.getDirectoryHandle(PROJECT.dataDir, { create: true });
      this.assetsDirHandle = await root.getDirectoryHandle(PROJECT.assetsDir, { create: true });
      // Garantiza carpetas de la estructura por defecto (css/js) sin tocar su contenido.
      for (const name of ["css", "js"]) {
        try {
          await root.getDirectoryHandle(name, { create: true });
        } catch {
          /* opcional */
        }
      }
      // Subcarpetas de organización de adjuntos
      for (const folder of Object.values(PROJECT.assetFolders)) {
        try {
          await this.assetsDirHandle.getDirectoryHandle(folder, { create: true });
        } catch {
          /* opcional */
        }
      }
      this.eventsFileHandle = await this.dataDirHandle.getFileHandle(PROJECT.eventsFile, {
        create: true,
      });
      if (persist) await folderStore.save(root);
      await this.readEvents();
    },

    async pickAndConnect() {
      const options = {
        id: PROJECT.pickerId,
        mode: "readwrite",
      };
      // Si ya hay carpeta, el picker puede abrir cerca de ella.
      if (this.rootHandle) options.startIn = this.rootHandle;

      const root = await window.showDirectoryPicker(options);
      await this.bindRoot(root, { persist: true });
      return root;
    },

    async tryRestore() {
      try {
        const saved = await folderStore.load();
        if (!saved) return false;
        const ok = await ensurePermission(saved, "readwrite");
        if (!ok) return false;
        await this.bindRoot(saved, { persist: false });
        return true;
      } catch {
        return false;
      }
    },

    async disconnectToRelative() {
      this.rootHandle = null;
      this.dataDirHandle = null;
      this.assetsDirHandle = null;
      this.eventsFileHandle = null;
      try {
        await folderStore.clear();
      } catch {
        /* ignore */
      }
    },

    getDisplayPath() {
      if (this.rootHandle?.name) return `./${this.rootHandle.name}`;
      return PROJECT.relativeRoot;
    },

    async readEvents() {
      const file = await this.eventsFileHandle.getFile();
      const text = await file.text();
      if (!text.trim()) {
        applyParsedData({ events: [] }, "{\n  \"events\": []\n}");
        return;
      }
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("events.json está corrupto o no es JSON válido.");
      }
      applyParsedData(data, text);
    },

    /**
     * Relee disco y compara hash. Si hay conflicto y force=false, lanza ConflictError.
     */
    async writeEvents({ force = false } = {}) {
      const currentFile = await this.eventsFileHandle.getFile();
      const diskText = await currentFile.text();
      const diskHash = simpleHash(diskText.trim() ? diskText : "{\n  \"events\": []\n}");

      if (!force && store.contentHash && diskHash !== store.contentHash) {
        const err = new Error("CONFLICT");
        err.code = "CONFLICT";
        err.diskText = diskText;
        throw err;
      }

      const payload = serializeEvents();
      const writable = await this.eventsFileHandle.createWritable();
      await writable.write(payload);
      await writable.close();
      store.contentHash = simpleHash(payload);
      store.dirty = false;
    },

    async saveAttachment(file, targetName, fileType) {
      const subfolder = assetFolderForType(fileType);
      const dir = await this.assetsDirHandle.getDirectoryHandle(subfolder, { create: true });
      const handle = await dir.getFileHandle(targetName, { create: true });
      const writable = await handle.createWritable();
      await writable.write(file);
      await writable.close();
      return assetRelativePath(fileType, targetName);
    },

    async tryGetAssetUrl(relativePath) {
      try {
        if (!this.assetsDirHandle) return null;
        const raw = String(relativePath || "").replace(/^assets\//, "");
        const parts = raw.split("/").filter(Boolean);
        if (!parts.length) return null;

        let dir = this.assetsDirHandle;
        for (let i = 0; i < parts.length - 1; i++) {
          dir = await dir.getDirectoryHandle(parts[i]);
        }
        const handle = await dir.getFileHandle(parts[parts.length - 1]);
        const file = await handle.getFile();
        return URL.createObjectURL(file);
      } catch {
        // Compatibilidad: adjuntos antiguos guardados plano en assets/
        try {
          const name = String(relativePath || "").split("/").pop();
          if (!name || !this.assetsDirHandle) return null;
          const handle = await this.assetsDirHandle.getFileHandle(name);
          const file = await handle.getFile();
          return URL.createObjectURL(file);
        } catch {
          return null;
        }
      }
    },
  };

  // ─── Persistence: fallback (fetch / file input / download) ───────────────

  const fallbackIO = {
    async tryFetchEvents() {
      try {
        const res = await fetch(PROJECT.eventsRelativePath, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        const data = JSON.parse(text);
        applyParsedData(data, text);
        return true;
      } catch {
        // Típico en file:// por CORS, o si el archivo no existe.
        return false;
      }
    },

    async loadFromFile(file) {
      const text = await file.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("El archivo seleccionado no es un JSON válido.");
      }
      applyParsedData(data, text);
    },

    downloadEventsJson() {
      const blob = new Blob([serializeEvents()], { type: "application/json" });
      downloadBlob(blob, PROJECT.eventsFile);
      store.dirty = false;
    },

    downloadPendingAttachments() {
      for (const [, filesMap] of store.pendingAttachmentFiles) {
        for (const [name, file] of filesMap) {
          const folder =
            file.suggestedAssetFolder ||
            assetFolderForType(resolveAttachmentType({ fileName: name }, file));
          downloadBlob(file, `${folder}__${name}`);
        }
      }
      store.pendingAttachmentFiles.clear();
    },
  };

  // ─── App state / UI ──────────────────────────────────────────────────────

  const mode = supportsDirectoryPicker() ? "direct" : "fallback";
  let connected = false;
  let usingRelativeDefault = true;
  let pendingDeleteId = null;
  let conflictResolver = null;
  const objectUrls = new Set();

  const el = {
    modeBanner: document.getElementById("status-bar"),
    statusMode: document.getElementById("status-mode"),
    pathDisplay: document.getElementById("path-display"),
    btnChangeFolder: document.getElementById("btn-change-folder"),
    btnConnect: document.getElementById("btn-connect"),
    btnLoadJson: document.getElementById("btn-load-json"),
    btnDownload: document.getElementById("btn-download"),
    btnClearAll: document.getElementById("btn-clear-all"),
    btnAdd: document.getElementById("btn-add"),
    btnScrollTop: document.getElementById("btn-scroll-top"),
    btnScrollEnd: document.getElementById("btn-scroll-end"),
    sortOrder: document.getElementById("sort-order"),
    filterText: document.getElementById("filter-text"),
    filterFavorites: document.getElementById("filter-favorites"),
    eventCount: document.getElementById("event-count"),
    status: document.getElementById("status-message"),
    fallbackHelp: document.getElementById("fallback-help"),
    timeline: document.getElementById("timeline"),
    dialogForm: document.getElementById("dialog-form"),
    dialogDelete: document.getElementById("dialog-delete"),
    dialogClearAll: document.getElementById("dialog-clear-all"),
    dialogConflict: document.getElementById("dialog-conflict"),
    dialogLightbox: document.getElementById("dialog-lightbox"),
    lightboxContent: document.getElementById("lightbox-content"),
    lightboxZoomControls: document.getElementById("lightbox-zoom-controls"),
    lightboxGalleryControls: document.getElementById("lightbox-gallery-controls"),
    btnZoomIn: document.getElementById("btn-zoom-in"),
    btnZoomOut: document.getElementById("btn-zoom-out"),
    btnZoomReset: document.getElementById("btn-zoom-reset"),
    btnGalleryPrev: document.getElementById("btn-gallery-prev"),
    btnGalleryNext: document.getElementById("btn-gallery-next"),
    galleryCounter: document.getElementById("gallery-counter"),
    zoomLevel: document.getElementById("zoom-level"),
    eventForm: document.getElementById("event-form"),
    formError: document.getElementById("form-error"),
    formTitle: document.getElementById("dialog-form-title"),
    fieldEditId: document.getElementById("field-edit-id"),
    currentAttachment: document.getElementById("current-attachment"),
    removeAttachmentWrap: document.getElementById("remove-attachment-wrap"),
    fieldRemoveAttachment: document.getElementById("field-remove-attachment"),
    deleteTitle: document.getElementById("delete-event-title"),
    btnConfirmDelete: document.getElementById("btn-confirm-delete"),
    btnConfirmClearAll: document.getElementById("btn-confirm-clear-all"),
    btnConflictReload: document.getElementById("btn-conflict-reload"),
    btnConflictOverwrite: document.getElementById("btn-conflict-overwrite"),
    hiddenJsonInput: document.getElementById("hidden-json-input"),
  };

  function setStatus(message, kind = "") {
    el.status.textContent = message || "";
    el.status.classList.remove("is-error", "is-success");
    if (kind) el.status.classList.add(kind === "error" ? "is-error" : "is-success");
  }

  function updatePathDisplay() {
    if (!el.pathDisplay) return;
    if (connected && fsAccess.rootHandle) {
      el.pathDisplay.textContent = fsAccess.getDisplayPath();
      usingRelativeDefault = false;
    } else {
      el.pathDisplay.textContent = PROJECT.relativeRoot;
      usingRelativeDefault = true;
    }
  }

  function updateModeBanner() {
    const bar = el.modeBanner;
    bar.classList.remove("status-bar--direct", "status-bar--fallback", "status-bar--pending");

    if (mode === "direct") {
      if (connected) {
        el.statusMode.textContent = "Modo edición directa";
        bar.classList.add("status-bar--direct");
      } else {
        el.statusMode.textContent = "Ruta relativa — elige carpeta para guardar";
        bar.classList.add("status-bar--pending");
      }
    } else {
      el.statusMode.textContent = "Modo solo lectura / descarga";
      bar.classList.add("status-bar--fallback");
    }
    updatePathDisplay();
  }

  function updateToolbar() {
    const canEdit = mode === "fallback" || connected;
    el.btnAdd.disabled = !canEdit;
    el.btnClearAll.disabled = !canEdit || store.events.length === 0;
    el.btnClearAll.classList.toggle("hidden", !canEdit);

    if (mode === "direct") {
      el.btnConnect.classList.add("hidden");
      el.btnChangeFolder?.classList.remove("hidden");
      el.btnChangeFolder.textContent = connected ? "Cambiar carpeta" : "Elegir carpeta";
      el.btnChangeFolder.title = connected
        ? "Cambiar la carpeta del proyecto en cualquier momento"
        : "Seleccionar la carpeta Pipeline.Local (con assets, css, data, js)";
      el.btnLoadJson.classList.add("hidden");
      el.btnDownload.classList.add("hidden");
      el.fallbackHelp.classList.add("hidden");
    } else {
      el.btnConnect.classList.add("hidden");
      el.btnChangeFolder?.classList.add("hidden");
      el.btnLoadJson.classList.remove("hidden");
      el.btnDownload.classList.toggle("hidden", !store.dirty && pendingFilesCount() === 0);
      el.fallbackHelp.classList.remove("hidden");
    }
  }

  async function connectProjectFolder() {
    await fsAccess.pickAndConnect();
    connected = true;
    usingRelativeDefault = false;
    updateModeBanner();
    updateToolbar();
    setStatus(`Carpeta activa: ${fsAccess.getDisplayPath()}`, "success");
    await renderTimeline();
  }

  function revokeObjectUrls() {
    for (const url of objectUrls) URL.revokeObjectURL(url);
    objectUrls.clear();
  }

  function trackUrl(url) {
    if (url && url.startsWith("blob:")) objectUrls.add(url);
    return url;
  }

  async function resolveAttachmentSrc(event, attachment) {
    const att = attachment || syncPrimaryAttachment(getAttachments(event));
    if (!att) return { url: null, missing: true, attachment: null };

    const path = att.filePath;
    if (!path) return { url: null, missing: true, attachment: att };

    const pending = getPendingFile(event.id, att.fileName);
    if (pending) {
      return { url: trackUrl(URL.createObjectURL(pending)), missing: false, attachment: att };
    }

    if (mode === "direct" && connected) {
      const url = await fsAccess.tryGetAssetUrl(path);
      if (url) return { url: trackUrl(url), missing: false, attachment: att };
      return { url: null, missing: true, attachment: att };
    }

    return { url: path, missing: false, probe: true, attachment: att };
  }

  async function resolveAllAttachmentSrcs(event) {
    const list = getAttachments(event);
    return Promise.all(list.map((att) => resolveAttachmentSrc(event, att)));
  }

  function attachmentIconHtml(fileType, missing) {
    if (missing) {
      return `<div class="attachment-icon attachment-icon--missing" aria-hidden="true">N/A</div>`;
    }
    if (fileType === "pdf") {
      return `<div class="attachment-icon attachment-icon--pdf" aria-hidden="true">PDF</div>`;
    }
    if (fileType === "word") {
      return `<div class="attachment-icon attachment-icon--word" aria-hidden="true">DOC</div>`;
    }
    if (fileType === "video") {
      return `<div class="attachment-icon attachment-icon--video" aria-hidden="true">VID</div>`;
    }
    if (fileType === "audio") {
      return `<div class="attachment-icon attachment-icon--audio" aria-hidden="true">AUD</div>`;
    }
    return `<div class="attachment-icon attachment-icon--image" aria-hidden="true">IMG</div>`;
  }

  function typeLabelFor(type) {
    if (type === "image") return "IMG";
    if (type === "video") return "VID";
    if (type === "audio") return "AUD";
    if (type === "pdf") return "PDF";
    if (type === "word") return "DOC";
    return String(type || "").toUpperCase();
  }

  let mammothLoader = null;
  function loadMammoth() {
    if (window.mammoth) return Promise.resolve(window.mammoth);
    if (mammothLoader) return mammothLoader;
    mammothLoader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = MAMMOTH_CDN;
      script.async = true;
      script.onload = () => {
        if (window.mammoth) resolve(window.mammoth);
        else reject(new Error("Mammoth no disponible"));
      };
      script.onerror = () => {
        mammothLoader = null;
        reject(new Error("No se pudo cargar el visor de Word (requiere conexión)."));
      };
      document.head.appendChild(script);
    });
    return mammothLoader;
  }

  const lightboxZoom = {
    scale: 1,
    min: 0.5,
    max: 5,
    step: 0.25,
    img: null,
    panX: 0,
    panY: 0,
    dragging: false,
    startX: 0,
    startY: 0,
  };

  const lightboxGallery = {
    items: [], // { url, fileName }
    index: 0,
  };

  function updateZoomUi() {
    if (!el.zoomLevel) return;
    el.zoomLevel.textContent = `${Math.round(lightboxZoom.scale * 100)}%`;
    if (lightboxZoom.img) {
      lightboxZoom.img.style.transform = `translate(${lightboxZoom.panX}px, ${lightboxZoom.panY}px) scale(${lightboxZoom.scale})`;
      lightboxZoom.img.classList.toggle("is-zoomed", lightboxZoom.scale > 1);
    }
    el.btnZoomOut.disabled = lightboxZoom.scale <= lightboxZoom.min;
    el.btnZoomIn.disabled = lightboxZoom.scale >= lightboxZoom.max;
  }

  function setLightboxZoom(nextScale, { resetPan = false } = {}) {
    lightboxZoom.scale = Math.min(
      lightboxZoom.max,
      Math.max(lightboxZoom.min, Math.round(nextScale / lightboxZoom.step) * lightboxZoom.step)
    );
    if (resetPan || lightboxZoom.scale <= 1) {
      lightboxZoom.panX = 0;
      lightboxZoom.panY = 0;
    }
    updateZoomUi();
  }

  function resetLightboxChrome() {
    el.lightboxContent.innerHTML = "";
    el.lightboxContent.classList.remove("lightbox__content--doc", "lightbox__content--pdf");
    lightboxZoom.img = null;
    lightboxZoom.scale = 1;
    lightboxZoom.panX = 0;
    lightboxZoom.panY = 0;
    lightboxZoom.dragging = false;
    lightboxGallery.items = [];
    lightboxGallery.index = 0;
    el.lightboxZoomControls?.classList.add("hidden");
    el.lightboxGalleryControls?.classList.add("hidden");
  }

  function showLightboxImageAt(index) {
    if (!lightboxGallery.items.length) return;
    const total = lightboxGallery.items.length;
    lightboxGallery.index = ((index % total) + total) % total;
    const item = lightboxGallery.items[lightboxGallery.index];

    lightboxZoom.scale = 1;
    lightboxZoom.panX = 0;
    lightboxZoom.panY = 0;

    el.lightboxContent.innerHTML = "";
    const img = document.createElement("img");
    img.src = item.url;
    img.alt = item.fileName || "Vista ampliada";
    img.className = "lightbox__zoomable";
    img.draggable = false;
    lightboxZoom.img = img;
    el.lightboxContent.appendChild(img);
    updateZoomUi();

    if (el.galleryCounter) {
      el.galleryCounter.textContent = `${lightboxGallery.index + 1} / ${total}`;
    }
    el.lightboxGalleryControls?.classList.toggle("hidden", total < 2);
    el.lightboxZoomControls?.classList.remove("hidden");
  }

  async function openLightbox(type, url, meta = {}) {
    resetLightboxChrome();
    const fileName = meta.fileName || "documento";
    const gallery = Array.isArray(meta.gallery) ? meta.gallery.filter((g) => g?.url) : [];

    if (type === "video") {
      const video = document.createElement("video");
      video.src = url;
      video.controls = true;
      video.autoplay = true;
      video.playsInline = true;
      el.lightboxContent.appendChild(video);
    } else if (type === "pdf") {
      el.lightboxContent.classList.add("lightbox__content--pdf");
      const frame = document.createElement("iframe");
      frame.className = "lightbox__pdf";
      frame.title = `Vista PDF: ${fileName}`;
      frame.src = url;
      el.lightboxContent.appendChild(frame);
    } else if (type === "word") {
      el.lightboxContent.classList.add("lightbox__content--doc");
      const ext = fileExtension(fileName);
      const shell = document.createElement("div");
      shell.className = "lightbox__doc";
      shell.innerHTML = `<p class="lightbox__doc-status">Cargando documento…</p>`;
      el.lightboxContent.appendChild(shell);

      el.dialogLightbox.showModal();

      try {
        if (ext === "doc") {
          shell.innerHTML = `
            <div class="lightbox__doc-fallback">
              <p>La vista previa no está disponible para archivos <strong>.doc</strong> antiguos.</p>
              <p>Usa <strong>.docx</strong> para ver el contenido aquí, o descarga el archivo.</p>
              <a class="btn btn--primary" href="${escapeHtml(url)}" download="${escapeHtml(fileName)}">Descargar</a>
            </div>`;
        } else {
          const mammoth = await loadMammoth();
          const res = await fetch(url);
          const buffer = await res.arrayBuffer();
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          shell.innerHTML = `
            <div class="lightbox__doc-header">${escapeHtml(fileName)}</div>
            <div class="lightbox__doc-body">${result.value || "<p>(Documento vacío)</p>"}</div>`;
          if (result.messages?.length) {
            console.warn("Word preview warnings:", result.messages);
          }
        }
      } catch (err) {
        shell.innerHTML = `
          <div class="lightbox__doc-fallback">
            <p>${escapeHtml(err.message || "No se pudo mostrar el documento.")}</p>
            <a class="btn btn--primary" href="${escapeHtml(url)}" download="${escapeHtml(fileName)}">Descargar</a>
          </div>`;
      }
      return;
    } else {
      // imagen / galería
      lightboxGallery.items =
        gallery.length > 0
          ? gallery
          : url
            ? [{ url, fileName }]
            : [];
      const startIndex = Math.max(
        0,
        lightboxGallery.items.findIndex((g) => g.url === url)
      );
      showLightboxImageAt(startIndex >= 0 ? startIndex : 0);
    }

    el.dialogLightbox.showModal();
  }

  function closeLightbox() {
    el.lightboxContent.querySelectorAll("video, audio").forEach((media) => {
      media.pause();
      media.removeAttribute("src");
      media.load();
    });
    el.lightboxContent.querySelectorAll("iframe").forEach((frame) => {
      frame.src = "about:blank";
    });
    resetLightboxChrome();
  }

  async function renderTimeline() {
    revokeObjectUrls();
    const total = store.events.length;
    const events = sortedEvents(filteredEvents());
    const showing = events.length;
    const filtersActive = store.favoritesOnly || store.filterText.trim();
    el.eventCount.textContent = filtersActive
      ? `${showing} de ${total} evento${total === 1 ? "" : "s"}`
      : `${total} evento${total === 1 ? "" : "s"}`;

    if (!total) {
      el.timeline.innerHTML = `<div class="timeline__empty">No hay eventos aún. Agrega el primero para iniciar la línea de tiempo.</div>`;
      updateToolbar();
      return;
    }

    if (!showing) {
      el.timeline.innerHTML = `<div class="timeline__empty">Ningún evento coincide con los filtros actuales.</div>`;
      updateToolbar();
      return;
    }

    const resolved = await Promise.all(
      events.map(async (ev) => {
        const srcs = hasAttachment(ev) ? await resolveAllAttachmentSrcs(ev) : [];
        return { ev, srcs };
      })
    );

    el.timeline.innerHTML = resolved
      .map(({ ev, srcs }) => {
        let attachmentHtml = "";

        if (srcs.length) {
          const imageSrcs = srcs.filter(
            (s) => s.attachment && resolveAttachmentType(s.attachment) === "image" && s.url && !s.missing
          );
          const otherSrcs = srcs.filter(
            (s) => !(s.attachment && resolveAttachmentType(s.attachment) === "image" && s.url && !s.missing)
          );

          let mediaBlock = "";

          if (imageSrcs.length === 1) {
            const src = imageSrcs[0];
            const fileName = src.attachment.fileName || "imagen";
            const galleryData = encodeURIComponent(
              JSON.stringify(imageSrcs.map((s) => ({ url: s.url, fileName: s.attachment.fileName || "" })))
            );
            mediaBlock = `
              <div class="attachment-preview" role="button" tabindex="0" data-action="lightbox" data-type="image" data-url="${escapeHtml(src.url)}" data-filename="${escapeHtml(fileName)}" data-gallery="${galleryData}" title="Ampliar imagen" aria-label="Ampliar imagen">
                <img class="attachment-thumb" src="${escapeHtml(src.url)}" alt="" data-probe="${src.probe ? "1" : "0"}" />
                <span class="attachment-preview__hint">Ampliar</span>
              </div>`;
          } else if (imageSrcs.length > 1) {
            const galleryData = encodeURIComponent(
              JSON.stringify(imageSrcs.map((s) => ({ url: s.url, fileName: s.attachment.fileName || "" })))
            );
            const slides = imageSrcs
              .map((src, idx) => {
                const fileName = src.attachment.fileName || "imagen";
                return `
                <div class="carousel__slide${idx === 0 ? " is-active" : ""}" data-index="${idx}">
                  <div class="attachment-preview" role="button" tabindex="0" data-action="lightbox" data-type="image" data-url="${escapeHtml(src.url)}" data-filename="${escapeHtml(fileName)}" data-gallery="${galleryData}" data-gallery-index="${idx}" title="Ampliar imagen" aria-label="Ampliar imagen ${idx + 1} de ${imageSrcs.length}">
                    <img class="attachment-thumb" src="${escapeHtml(src.url)}" alt="" data-probe="${src.probe ? "1" : "0"}" />
                    <span class="attachment-preview__hint">Ampliar</span>
                  </div>
                </div>`;
              })
              .join("");
            const dots = imageSrcs
              .map(
                (_, idx) =>
                  `<button type="button" class="carousel__dot${idx === 0 ? " is-active" : ""}" data-action="carousel-dot" data-index="${idx}" aria-label="Ir a foto ${idx + 1}"></button>`
              )
              .join("");
            mediaBlock = `
              <div class="carousel" data-carousel>
                <div class="carousel__viewport">${slides}</div>
                <div class="carousel__nav">
                  <button type="button" class="btn btn--icon btn--small btn--secondary carousel__btn" data-action="carousel-prev" title="Anterior" aria-label="Foto anterior">${ICONS.chevronLeft}</button>
                  <span class="carousel__counter" data-carousel-counter>1 / ${imageSrcs.length}</span>
                  <button type="button" class="btn btn--icon btn--small btn--secondary carousel__btn" data-action="carousel-next" title="Siguiente" aria-label="Foto siguiente">${ICONS.chevronRight}</button>
                </div>
                <div class="carousel__dots">${dots}</div>
              </div>`;
          }

          const otherBlocks = otherSrcs
            .map((src) => {
              const att = src.attachment;
              if (!att) return "";
              const type = resolveAttachmentType(att);
              const fileName = att.fileName || "adjunto";
              const openHref = src.url || "#";
              const canOpen = Boolean(src.url) && !src.missing;
              const isAudio = type === "audio" && canOpen;
              const isDoc = (type === "pdf" || type === "word") && canOpen;
              const isVideo = type === "video" && canOpen;

              let block = "";
              if (isVideo) {
                block = `
                  <div class="attachment-preview" role="button" tabindex="0" data-action="lightbox" data-type="video" data-url="${escapeHtml(src.url)}" data-filename="${escapeHtml(fileName)}" title="Reproducir en grande" aria-label="Reproducir video en grande">
                    <video class="attachment-video" src="${escapeHtml(src.url)}" muted preload="metadata" playsinline data-probe="${src.probe ? "1" : "0"}"></video>
                    <span class="attachment-preview__hint">Ver</span>
                  </div>`;
              } else if (isAudio) {
                block = `
                  <div class="attachment-audio">
                    <div class="attachment-audio__label">Audio</div>
                    <audio class="attachment-audio__player" controls preload="metadata" src="${escapeHtml(src.url)}" data-probe="${src.probe ? "1" : "0"}">
                      Tu navegador no soporta la reproducción de audio.
                    </audio>
                  </div>`;
              }

              const missingNote = src.missing
                ? `<p class="attachment-missing">Archivo no encontrado en assets/</p>`
                : "";
              const viewBtn = isDoc
                ? `<button type="button" class="btn btn--icon btn--small btn--secondary" data-action="lightbox" data-type="${escapeHtml(type)}" data-url="${escapeHtml(src.url)}" data-filename="${escapeHtml(fileName)}" title="Ver documento" aria-label="Ver documento">${ICONS.view}</button>`
                : "";
              const openBtn = canOpen
                ? `<a class="btn btn--icon btn--small btn--secondary" href="${escapeHtml(openHref)}" target="_blank" rel="noopener" download="${escapeHtml(fileName)}" title="Descargar" aria-label="Descargar adjunto">${ICONS.download}</a>`
                : "";

              return `
                <div class="event-card__attachment${!isVideo && !isAudio ? "" : " event-card__attachment--media"}${isAudio ? " event-card__attachment--audio" : ""}">
                  ${block}
                  <div class="attachment-row">
                    <div class="attachment-info">
                      ${
                        isAudio || isVideo
                          ? isAudio
                            ? ""
                            : ""
                          : `${
                              isDoc
                                ? `<button type="button" class="attachment-icon-btn" data-action="lightbox" data-type="${escapeHtml(type)}" data-url="${escapeHtml(src.url)}" data-filename="${escapeHtml(fileName)}" title="Ver documento" aria-label="Ver documento">${attachmentIconHtml(type, src.missing)}</button>`
                                : attachmentIconHtml(type, src.missing)
                            }<p class="attachment-info__type">${escapeHtml(typeLabelFor(type))}</p>`
                      }
                      ${missingNote}
                    </div>
                    <div class="attachment-actions">
                      ${viewBtn}
                      ${openBtn}
                    </div>
                  </div>
                </div>`;
            })
            .join("");

          const imagesWrap = mediaBlock
            ? `<div class="event-card__attachment event-card__attachment--media">${mediaBlock}</div>`
            : "";

          attachmentHtml = `${imagesWrap}${otherBlocks}`;
        }

        const isFavorite = Boolean(ev.favorite);
        const starLabel = isFavorite ? "Quitar de favoritos" : "Marcar como favorito";
        const starIcon = isFavorite ? ICONS.star : ICONS.starOutline;

        return `
          <article class="event-card${isFavorite ? " event-card--favorite" : ""}" data-id="${escapeHtml(ev.id)}">
            <div class="event-card__meta">
              <time class="event-card__date" datetime="${escapeHtml(eventDateTimeAttr(ev))}">${escapeHtml(formatEventWhen(ev))}</time>
              <div class="event-card__actions">
                <button type="button" class="btn btn--icon btn--small btn--star${isFavorite ? " is-active" : ""}" data-action="favorite" data-id="${escapeHtml(ev.id)}" title="${starLabel}" aria-label="${starLabel}" aria-pressed="${isFavorite}">${starIcon}</button>
                <button type="button" class="btn btn--icon btn--small btn--secondary" data-action="edit" data-id="${escapeHtml(ev.id)}" title="Editar evento" aria-label="Editar evento">${ICONS.edit}</button>
                <button type="button" class="btn btn--icon btn--small btn--danger" data-action="delete" data-id="${escapeHtml(ev.id)}" title="Eliminar evento" aria-label="Eliminar evento">${ICONS.trash}</button>
              </div>
            </div>
            <h3 class="event-card__title">${escapeHtml(ev.title)}</h3>
            <p class="event-card__desc">${escapeHtml(ev.description)}</p>
            ${attachmentHtml}
          </article>
        `;
      })
      .join("");

    el.timeline.querySelectorAll("[data-probe='1']").forEach((media) => {
      media.addEventListener("error", () => {
        const preview = media.closest(".attachment-preview");
        const wrap = media.closest(".event-card__attachment");
        if (preview) {
          const placeholder = document.createElement("div");
          placeholder.className = "attachment-icon attachment-icon--missing";
          placeholder.setAttribute("aria-hidden", "true");
          placeholder.textContent = "N/A";
          preview.replaceWith(placeholder);
        }
        if (wrap && !wrap.querySelector(".attachment-missing")) {
          const p = document.createElement("p");
          p.className = "attachment-missing";
          p.textContent = "Archivo no encontrado en assets/";
          wrap.querySelector(".attachment-info")?.appendChild(p);
        }
        wrap?.querySelector(".attachment-actions a")?.remove();
      });
    });

    updateToolbar();
  }

  function validateAttachment(file) {
    if (!file || !(file instanceof File) || !file.name) return null;
    const ext = fileExtension(file.name);
    if (!ALLOWED_EXT.has(ext)) {
      return "Tipo no permitido. Usa imagen, video, audio, PDF o Word.";
    }
    return null;
  }

  async function buildAttachmentFromFile(file, eventId) {
    const ext = fileExtension(file.name);
    const fileType = resolveAttachmentType({ fileName: file.name }, file);
    const base = sanitizeFileName(file.name.replace(/\.[^.]+$/, ""));
    const uniqueName = `${base}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext === "jpeg" ? "jpg" : ext}`;
    const folder = assetFolderForType(fileType);

    let filePath = assetRelativePath(fileType, uniqueName);
    if (mode === "direct" && connected) {
      filePath = await fsAccess.saveAttachment(file, uniqueName, fileType);
    } else {
      file.suggestedAssetFolder = folder;
      setPendingFile(eventId, uniqueName, file);
    }

    return {
      fileName: uniqueName,
      fileType,
      filePath,
    };
  }

  async function buildAttachmentsFromFiles(fileList, eventId) {
    const files = [...fileList].filter((f) => f instanceof File && f.size > 0 && f.name);
    const built = [];
    for (const file of files) {
      const err = validateAttachment(file);
      if (err) throw new Error(err);
      built.push(await buildAttachmentFromFile(file, eventId));
    }
    return built;
  }

  function resetEventForm() {
    el.formError.hidden = true;
    el.formError.textContent = "";
    el.eventForm.reset();
    el.fieldEditId.value = "";
    el.currentAttachment.classList.add("hidden");
    el.currentAttachment.textContent = "";
    el.removeAttachmentWrap.classList.add("hidden");
    el.fieldRemoveAttachment.checked = false;
  }

  function openCreateForm() {
    resetEventForm();
    el.formTitle.textContent = "Agregar evento";
    document.getElementById("field-date").value = new Date().toISOString().slice(0, 10);
    el.dialogForm.showModal();
  }

  function openEditForm(id) {
    const ev = store.events.find((x) => x.id === id);
    if (!ev) return;

    resetEventForm();
    el.formTitle.textContent = "Editar evento";
    el.fieldEditId.value = ev.id;
    document.getElementById("field-date").value = ev.date;
    document.getElementById("field-time").value = normalizeTime(ev.time);
    document.getElementById("field-title").value = ev.title;
    document.getElementById("field-description").value = ev.description;

    const atts = getAttachments(ev);
    if (atts.length) {
      const images = atts.filter((a) => resolveAttachmentType(a) === "image").length;
      const others = atts.length - images;
      const parts = [];
      if (images) parts.push(`${images} foto${images === 1 ? "" : "s"}`);
      if (others) parts.push(`${others} archivo${others === 1 ? "" : "s"}`);
      el.currentAttachment.textContent = `Adjuntos actuales: ${parts.join(", ")}`;
      el.currentAttachment.classList.remove("hidden");
      el.removeAttachmentWrap.classList.remove("hidden");
    }

    el.dialogForm.showModal();
  }

  async function saveEventFromForm(formData) {
    const date = String(formData.get("date") || "").trim();
    const time = normalizeTime(formData.get("time"));
    const title = String(formData.get("title") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const editId = String(formData.get("editId") || "").trim();
    const removeAttachment = formData.get("removeAttachment") === "on";
    const files = formData.getAll("files").filter((f) => f instanceof File && f.size > 0 && f.name);
    const hasNewFiles = files.length > 0;

    if (!date || !title || !description) {
      throw new Error("Fecha, título y descripción son obligatorios.");
    }

    if (editId) {
      const index = store.events.findIndex((e) => e.id === editId);
      if (index < 0) throw new Error("No se encontró el evento a editar.");

      const current = store.events[index];
      let attachments = [...getAttachments(current)];

      if (removeAttachment) {
        attachments = [];
        clearPendingForEvent(editId);
      }

      if (hasNewFiles) {
        const built = await buildAttachmentsFromFiles(files, editId);
        attachments = [...attachments, ...built];
      }

      store.events[index] = {
        ...current,
        date,
        time,
        title,
        description,
        attachments,
        attachment: syncPrimaryAttachment(attachments),
      };
    } else {
      const id = uuid();
      const attachments = hasNewFiles ? await buildAttachmentsFromFiles(files, id) : [];

      store.events.push({
        id,
        date,
        time,
        title,
        description,
        favorite: false,
        attachments,
        attachment: syncPrimaryAttachment(attachments),
      });
    }

    await persistAfterChange();
    await renderTimeline();
  }

  async function persistAfterChange() {
    if (mode === "direct" && connected) {
      try {
        await fsAccess.writeEvents({ force: false });
        setStatus("Cambios guardados en events.json", "success");
      } catch (err) {
        if (err.code === "CONFLICT") {
          const action = await askConflictResolution();
          if (action === "reload") {
            await fsAccess.readEvents();
            setStatus("Se recargaron los datos desde disco. Vuelve a aplicar tu cambio si hace falta.", "error");
            await renderTimeline();
            return;
          }
          if (action === "overwrite") {
            await fsAccess.writeEvents({ force: true });
            setStatus("Archivo sobrescrito en disco", "success");
          }
        } else {
          throw err;
        }
      }
    } else {
      store.dirty = true;
      setStatus("Cambios en memoria. Descarga events.json y reemplázalo en OneDrive.", "success");
    }
    updateToolbar();
  }

  function askConflictResolution() {
    return new Promise((resolve) => {
      conflictResolver = resolve;
      el.dialogConflict.showModal();
    });
  }

  async function toggleFavorite(id) {
    const index = store.events.findIndex((e) => e.id === id);
    if (index < 0) return;
    store.events[index] = {
      ...store.events[index],
      favorite: !store.events[index].favorite,
    };
    await persistAfterChange();
    await renderTimeline();
  }

  async function deleteEvent(id) {
    const card = el.timeline.querySelector(`.event-card[data-id="${CSS.escape(id)}"]`);
    if (card) {
      card.classList.add("is-removing");
      await new Promise((r) => setTimeout(r, 200));
    }
    store.events = store.events.filter((e) => e.id !== id);
    clearPendingForEvent(id);
    await persistAfterChange();
    await renderTimeline();
  }

  async function deleteAllEvents() {
    if (!store.events.length) return;
    store.events = [];
    store.pendingAttachmentFiles.clear();
    await persistAfterChange();
    await renderTimeline();
    setStatus("Todos los eventos fueron eliminados.", "success");
  }

  // ─── Event listeners ─────────────────────────────────────────────────────

  function wireUi() {
    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-close-dialog");
        document.getElementById(id)?.close();
      });
    });

    el.btnConnect.addEventListener("click", async () => {
      try {
        setStatus("Selecciona la carpeta del proyecto (Pipeline.Local)…");
        await connectProjectFolder();
      } catch (err) {
        if (err?.name === "AbortError") {
          setStatus("Selección de carpeta cancelada.", "error");
          return;
        }
        setStatus(err.message || "No se pudo conectar la carpeta.", "error");
      }
    });

    el.btnChangeFolder?.addEventListener("click", async () => {
      try {
        setStatus("Selecciona la nueva carpeta del proyecto…");
        await connectProjectFolder();
      } catch (err) {
        if (err?.name === "AbortError") {
          setStatus("Cambio de carpeta cancelado.", "error");
          return;
        }
        setStatus(err.message || "No se pudo cambiar la carpeta.", "error");
      }
    });

    el.btnLoadJson.addEventListener("click", () => el.hiddenJsonInput.click());

    el.hiddenJsonInput.addEventListener("change", async () => {
      const file = el.hiddenJsonInput.files?.[0];
      el.hiddenJsonInput.value = "";
      if (!file) return;
      try {
        await fallbackIO.loadFromFile(file);
        setStatus(`Cargados ${store.events.length} eventos desde ${file.name}`, "success");
        await renderTimeline();
      } catch (err) {
        setStatus(err.message || "No se pudo leer el JSON.", "error");
      }
    });

    el.btnDownload.addEventListener("click", () => {
      fallbackIO.downloadEventsJson();
      if (store.pendingAttachmentFiles.size) {
        fallbackIO.downloadPendingAttachments();
        setStatus(
          "Descargas listas: reemplaza data/events.json y copia cada adjunto a assets/Documentos|Imagenes|videos|audios (el prefijo del nombre indica la carpeta).",
          "success"
        );
      } else {
        setStatus("events.json descargado. Reemplázalo en data/ dentro de OneDrive.", "success");
      }
      updateToolbar();
    });

    el.btnAdd.addEventListener("click", () => openCreateForm());

    el.btnScrollTop?.addEventListener("click", () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    });

    el.btnScrollEnd?.addEventListener("click", () => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: reduced ? "auto" : "smooth",
      });
    });

    el.eventForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      el.formError.hidden = true;
      try {
        const fd = new FormData(el.eventForm);
        await saveEventFromForm(fd);
        el.dialogForm.close();
      } catch (err) {
        el.formError.textContent = err.message || "No se pudo guardar el evento.";
        el.formError.hidden = false;
      }
    });

    el.timeline.addEventListener("click", async (e) => {
      const lightboxBtn = e.target.closest("[data-action='lightbox']");
      if (lightboxBtn) {
        e.preventDefault();
        let gallery = [];
        const rawGallery = lightboxBtn.getAttribute("data-gallery");
        if (rawGallery) {
          try {
            gallery = JSON.parse(decodeURIComponent(rawGallery));
          } catch {
            gallery = [];
          }
        }
        try {
          await openLightbox(
            lightboxBtn.getAttribute("data-type"),
            lightboxBtn.getAttribute("data-url"),
            {
              fileName: lightboxBtn.getAttribute("data-filename") || "",
              gallery,
            }
          );
        } catch (err) {
          setStatus(err.message || "No se pudo abrir la vista.", "error");
        }
        return;
      }

      const carouselRoot = e.target.closest("[data-carousel]");
      if (carouselRoot) {
        const slides = [...carouselRoot.querySelectorAll(".carousel__slide")];
        const counter = carouselRoot.querySelector("[data-carousel-counter]");
        const dots = [...carouselRoot.querySelectorAll(".carousel__dot")];
        let active = slides.findIndex((s) => s.classList.contains("is-active"));
        if (active < 0) active = 0;

        const goTo = (idx) => {
          const next = ((idx % slides.length) + slides.length) % slides.length;
          slides.forEach((s, i) => s.classList.toggle("is-active", i === next));
          dots.forEach((d, i) => d.classList.toggle("is-active", i === next));
          if (counter) counter.textContent = `${next + 1} / ${slides.length}`;
        };

        if (e.target.closest("[data-action='carousel-prev']")) {
          e.preventDefault();
          goTo(active - 1);
          return;
        }
        if (e.target.closest("[data-action='carousel-next']")) {
          e.preventDefault();
          goTo(active + 1);
          return;
        }
        const dot = e.target.closest("[data-action='carousel-dot']");
        if (dot) {
          e.preventDefault();
          goTo(Number(dot.getAttribute("data-index")) || 0);
          return;
        }
      }

      const favBtn = e.target.closest("[data-action='favorite']");
      if (favBtn) {
        try {
          await toggleFavorite(favBtn.getAttribute("data-id"));
        } catch (err) {
          setStatus(err.message || "No se pudo actualizar el favorito.", "error");
        }
        return;
      }

      const editBtn = e.target.closest("[data-action='edit']");
      if (editBtn) {
        openEditForm(editBtn.getAttribute("data-id"));
        return;
      }

      const btn = e.target.closest("[data-action='delete']");
      if (!btn) return;
      const id = btn.getAttribute("data-id");
      const ev = store.events.find((x) => x.id === id);
      if (!ev) return;
      pendingDeleteId = id;
      el.deleteTitle.textContent = ev.title;
      el.dialogDelete.showModal();
    });

    el.timeline.addEventListener("keydown", async (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const lightboxBtn = e.target.closest("[data-action='lightbox']");
      if (!lightboxBtn) return;
      e.preventDefault();
      let gallery = [];
      const rawGallery = lightboxBtn.getAttribute("data-gallery");
      if (rawGallery) {
        try {
          gallery = JSON.parse(decodeURIComponent(rawGallery));
        } catch {
          gallery = [];
        }
      }
      try {
        await openLightbox(
          lightboxBtn.getAttribute("data-type"),
          lightboxBtn.getAttribute("data-url"),
          {
            fileName: lightboxBtn.getAttribute("data-filename") || "",
            gallery,
          }
        );
      } catch (err) {
        setStatus(err.message || "No se pudo abrir la vista.", "error");
      }
    });

    el.dialogLightbox.addEventListener("close", closeLightbox);
    el.dialogLightbox.addEventListener("click", (e) => {
      if (e.target === el.dialogLightbox) el.dialogLightbox.close();
    });

    el.btnZoomIn?.addEventListener("click", () => {
      setLightboxZoom(lightboxZoom.scale + lightboxZoom.step);
    });
    el.btnZoomOut?.addEventListener("click", () => {
      setLightboxZoom(lightboxZoom.scale - lightboxZoom.step);
    });
    el.btnZoomReset?.addEventListener("click", () => {
      setLightboxZoom(1, { resetPan: true });
    });

    el.btnGalleryPrev?.addEventListener("click", () => {
      showLightboxImageAt(lightboxGallery.index - 1);
    });
    el.btnGalleryNext?.addEventListener("click", () => {
      showLightboxImageAt(lightboxGallery.index + 1);
    });

    el.dialogLightbox.addEventListener("keydown", (e) => {
      if (!el.dialogLightbox.open) return;
      if (lightboxGallery.items.length < 2) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        showLightboxImageAt(lightboxGallery.index - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        showLightboxImageAt(lightboxGallery.index + 1);
      }
    });

    el.lightboxContent.addEventListener(
      "wheel",
      (e) => {
        if (!lightboxZoom.img || el.lightboxZoomControls?.classList.contains("hidden")) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? lightboxZoom.step : -lightboxZoom.step;
        setLightboxZoom(lightboxZoom.scale + delta);
      },
      { passive: false }
    );

    el.lightboxContent.addEventListener("pointerdown", (e) => {
      if (!lightboxZoom.img || lightboxZoom.scale <= 1) return;
      if (e.target !== lightboxZoom.img) return;
      lightboxZoom.dragging = true;
      lightboxZoom.startX = e.clientX - lightboxZoom.panX;
      lightboxZoom.startY = e.clientY - lightboxZoom.panY;
      lightboxZoom.img.classList.add("is-dragging");
      lightboxZoom.img.setPointerCapture?.(e.pointerId);
    });

    el.lightboxContent.addEventListener("pointermove", (e) => {
      if (!lightboxZoom.dragging || !lightboxZoom.img) return;
      lightboxZoom.panX = e.clientX - lightboxZoom.startX;
      lightboxZoom.panY = e.clientY - lightboxZoom.startY;
      updateZoomUi();
    });

    const endDrag = (e) => {
      if (!lightboxZoom.dragging) return;
      lightboxZoom.dragging = false;
      lightboxZoom.img?.classList.remove("is-dragging");
      if (e?.pointerId != null) lightboxZoom.img?.releasePointerCapture?.(e.pointerId);
    };
    el.lightboxContent.addEventListener("pointerup", endDrag);
    el.lightboxContent.addEventListener("pointercancel", endDrag);

    el.btnConfirmDelete.addEventListener("click", async () => {
      const id = pendingDeleteId;
      pendingDeleteId = null;
      el.dialogDelete.close();
      if (!id) return;
      try {
        await deleteEvent(id);
      } catch (err) {
        setStatus(err.message || "No se pudo eliminar.", "error");
      }
    });

    el.btnClearAll?.addEventListener("click", () => {
      if (!store.events.length) return;
      el.dialogClearAll?.showModal();
    });

    el.btnConfirmClearAll?.addEventListener("click", async () => {
      el.dialogClearAll?.close();
      try {
        await deleteAllEvents();
      } catch (err) {
        setStatus(err.message || "No se pudieron borrar los eventos.", "error");
      }
    });

    el.btnConflictReload.addEventListener("click", () => {
      el.dialogConflict.close();
      conflictResolver?.("reload");
      conflictResolver = null;
    });

    el.btnConflictOverwrite.addEventListener("click", () => {
      el.dialogConflict.close();
      conflictResolver?.("overwrite");
      conflictResolver = null;
    });

    el.sortOrder.addEventListener("change", async () => {
      store.sortOrder = el.sortOrder.value === "asc" ? "asc" : "desc";
      await renderTimeline();
    });

    let filterTimer = null;
    el.filterText?.addEventListener("input", () => {
      store.filterText = el.filterText.value || "";
      clearTimeout(filterTimer);
      filterTimer = setTimeout(() => {
        renderTimeline();
      }, 150);
    });

    el.filterFavorites?.addEventListener("change", async () => {
      store.favoritesOnly = Boolean(el.filterFavorites.checked);
      await renderTimeline();
    });
  }

  // ─── Boot ────────────────────────────────────────────────────────────────

  async function boot() {
    wireUi();
    updateModeBanner();
    updateToolbar();

    if (mode === "direct") {
      // 1) Restaurar carpeta guardada (misma estructura relativa data/ + assets/)
      const restored = await fsAccess.tryRestore();
      if (restored) {
        connected = true;
        usingRelativeDefault = false;
        updateModeBanner();
        updateToolbar();
        setStatus(`Carpeta restaurada: ${fsAccess.getDisplayPath()}`, "success");
        await renderTimeline();
        return;
      }

      // 2) Sin handle: usar ruta relativa por defecto (./data/events.json)
      setStatus("Usando ruta relativa ./ — elige la carpeta del proyecto para editar y persistir.");
      const loaded = await fallbackIO.tryFetchEvents();
      if (loaded) {
        setStatus(
          `Vista previa desde ${PROJECT.eventsRelativePath}. Elige la carpeta para guardar cambios.`,
          "success"
        );
      }
      await renderTimeline();
      return;
    }

    // Fallback mobile / sin API — siempre rutas relativas
    const loaded = await fallbackIO.tryFetchEvents();
    if (loaded) {
      setStatus(
        `Cargados ${store.events.length} eventos desde ${PROJECT.eventsRelativePath}.`,
        "success"
      );
    } else {
      setStatus(
        `No se pudo leer ${PROJECT.eventsRelativePath} automáticamente (típico en file://). Usa “Cargar events.json”.`,
        "error"
      );
    }
    await renderTimeline();
  }

  boot();
})();
