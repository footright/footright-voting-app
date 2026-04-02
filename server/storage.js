import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, "../data");
const storePath = path.join(dataDir, "store.json");

const DEFAULT_STORE = {
  ledger: [],
  receipts: [],
  investigationRequests: [],
  cases: [],
  notifications: [],
  imports: [],
  publicLookups: []
};

export async function loadStore() {
  await mkdir(dataDir, { recursive: true });

  try {
    const raw = await readFile(storePath, "utf8");
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_STORE,
      ...parsed
    };
  } catch (error) {
    return { ...DEFAULT_STORE };
  }
}

export async function saveStore(store) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(storePath, JSON.stringify(store, null, 2), "utf8");
}
