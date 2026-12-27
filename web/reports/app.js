import { parseReportFile } from "./parse.js";
import { computeRankings } from "./rank.js";
import { defaultSettings, validateLotSettings } from "./settings.js";
import { computeBenchmark } from "./benchmark.js";
import { createDataCheck } from "./data.js";
import { buildLotView } from "./summary.js";
import {
  loadCache,
  saveReport,
  deserializeReport,
  isStorageDenied,
} from "./cache.js";
import { createRenderer, deriveCategories } from "./render.js";

const root = document.body;
const ui = createRenderer(root);
const settings = defaultSettings();

const fileInput = document.getElementById("file-input");
const importBtn = document.getElementById("import-btn");
let parsed = null;
let filterSet = new Set();
let data = null;

function rebuild() {
  if (!parsed) {
    ui.render({ parsed: null });
    return;
  }
  const rankings = computeRankings(parsed, settings);
  // Validated on every rebuild so a new artifact's recent_buy_bars bounds freshnessBars.
  const errors = validateLotSettings(settings, data?.signals?.recent_buy_bars);
  const view = buildLotView(parsed, data, settings, errors);
  const benchmark = computeBenchmark(
    parsed,
    data?.benchmarkCandles,
    data?.benchmarkCandlesStamp,
    settings,
  );
  ui.render({
    parsed,
    rankings,
    view,
    settings,
    benchmark,
    filterSet,
    categories: deriveCategories(parsed),
    onFilterChange: async () => {
      await persist();
      rebuild();
    },
  });
}

function dataFreshnessLabel() {
  if (!data?.fetchedAt) return "Data check: not checked";
  return `Data check: checked ${data.fetchedAt.slice(0, 16)}`;
}

function reportFreshnessLabel() {
  if (!parsed) return "Report: none";
  const asOf = parsed.metadata?.asOf;
  const base = asOf
    ? `Report: as of ${asOf.toISOString().slice(0, 10)}`
    : "Report: loaded";
  const current = document.getElementById("fresh-report")?.textContent ?? "";
  if (current.includes("(cached)")) return `${base} (cached)`;
  return base;
}

async function persist() {
  if (!parsed) return;
  const res = await saveReport(parsed, [...filterSet]);
  if (!res.persisted || isStorageDenied()) {
    ui.showStorageNotice(
      "Could not persist to IndexedDB — this session works, but a reload will lose the report unless storage is allowed.",
    );
  }
}

function retryCheck() {
  void ensureDataChecked().catch(() => {});
}

const ensureDataChecked = createDataCheck({
  onSuccess(bundle) {
    data = bundle;
    ui.clearDataFailure();
    if (bundle.failures?.length) {
      const named = bundle.failures.map((f) => `${f.file}: ${f.cause}`).join("; ");
      ui.showDataFailure(`Data check incomplete: ${named}`, { onRetry: retryCheck });
    }
    ui.setFreshness(
      reportFreshnessLabel(),
      dataFreshnessLabel(),
      document.getElementById("fresh-import")?.textContent ?? "Import: —",
    );
    rebuild();
  },
  onFailure(err) {
    ui.showDataFailure(`Data check failed: ${err.message}`, { onRetry: retryCheck });
  },
});

async function handleImport(arrayBuffer, fileName) {
  ui.clearError();
  ui.clearDataFailure();
  const result = await parseReportFile(arrayBuffer);
  if (!result.ok) {
    ui.showError(result.error);
    return;
  }

  const cached = await loadCache();
  if (cached?.report) {
    const ok = window.confirm(
      "Replace the cached report with this import? Strategy data will be kept.",
    );
    if (!ok) return;
  }

  parsed = result;
  filterSet = new Set(deriveCategories(parsed));
  const saveRes = await saveReport(parsed, [...filterSet]);
  if (!saveRes.persisted) {
    ui.showStorageNotice(
      "Could not cache the report in IndexedDB. Data remains for this page session only.",
    );
  }

  ui.setFreshness(
    parsed.metadata.asOf
      ? `Report: as of ${parsed.metadata.asOf.toISOString().slice(0, 10)}`
      : "Report: loaded",
    dataFreshnessLabel(),
    `Import: ${fileName} just now`,
  );
  rebuild();
  void ensureDataChecked().catch(() => {});
}

async function onFile(file) {
  if (!file) return;
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".xlsx") && !lower.endsWith(".zip")) {
    ui.showError("Please choose an .xlsx or .zip file.");
    return;
  }
  const buf = await file.arrayBuffer();
  await handleImport(buf, file.name);
}

importBtn.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  onFile(file);
});

async function boot() {
  ui.render({ parsed: null });
  const cached = await loadCache();
  data = cached?.data ?? null;

  if (cached?.report) {
    parsed = deserializeReport(cached.report);
    if (parsed) {
      filterSet = new Set(cached.report.categoryFilter ?? deriveCategories(parsed));

      ui.setFreshness(
        parsed.metadata.asOf
          ? `Report: as of ${parsed.metadata.asOf.toISOString().slice(0, 10)} (cached)`
          : "Report: cached",
        dataFreshnessLabel(),
        "Import: from cache",
      );
      rebuild();
    }
  }

  void ensureDataChecked().catch(() => {});
}

boot();
