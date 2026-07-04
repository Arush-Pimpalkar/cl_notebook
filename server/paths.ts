// Filesystem locations for local data. Everything lives under DATA_DIR so a
// deployment can mount a persistent volume there (env DATA_DIR, e.g. /data);
// locally it defaults to ./data. Server-only.

import path from "node:path";

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), "data");

export const DB_PATH = path.join(DATA_DIR, "app.db");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const INK_DIR = path.join(UPLOAD_DIR, "ink");
