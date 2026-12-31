import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import express, {type NextFunction, type Request, type Response} from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_DIR = path.resolve(__dirname, 'team-availability-tracker');
const TEMPLATES_DIR = path.resolve(APP_DIR, 'templates');
const STATIC_DIR = path.resolve(APP_DIR, 'static');
const DB_PATH = path.resolve(APP_DIR, 'team.db');
const PORT = Number(process.env.PORT ?? 3000);

/**
 * Preview-only bridge calling Python's stdlib sqlite3 module directly against
 * team-availability-tracker/team.db so the live preview executes real SQLite
 * queries without adding Node or React code to the Flask project folder.
 */
const PYTHON_SQLITE_BRIDGE = `
import json
import sqlite3
import sys
from pathlib import Path

SEED_MEMBERS = [
    ("Aarav Sharma", "Lead Full Stack Engineer", 1),
    ("Maya Patel", "Frontend Developer", 1),
    ("Liam O'Connor", "Backend Engineer", 0),
    ("Sophia Chen", "UI/UX Designer", 1),
    ("Noah Williams", "DevOps Engineer", 1),
    ("Priya Nair", "QA Automation Engineer", 0),
    ("Ethan Brooks", "Product Manager", 1),
    ("Elena Martinez", "Data Analyst", 0),
]

def serialize(row):
    return {
        "id": int(row["id"]),
        "name": str(row["name"]),
        "role": str(row["role"]),
        "available": bool(row["available"]),
    }

def main():
    req = json.load(sys.stdin)
    db_path = Path(req["db_path"])
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1))
            )
        """)
        count = conn.execute("SELECT COUNT(*) FROM members").fetchone()[0]
        if count == 0:
            conn.executemany(
                "INSERT INTO members (name, role, available) VALUES (?, ?, ?)",
                SEED_MEMBERS,
            )
        conn.commit()

        action = req["action"]
        if action == "init":
            print(json.dumps({"status": 200, "body": {"ok": True}}))
        elif action == "list":
            rows = conn.execute(
                "SELECT id, name, role, available FROM members ORDER BY id ASC"
            ).fetchall()
            print(json.dumps({"status": 200, "body": [serialize(r) for r in rows]}))
        elif action == "patch":
            member_id = req["id"]
            available = req["available"]
            if not isinstance(available, bool):
                print(json.dumps({
                    "status": 400,
                    "body": {"error": "Invalid 'available' value. Expected a boolean (true or false)."}
                }))
                return
            existing = conn.execute(
                "SELECT id FROM members WHERE id = ?", (member_id,)
            ).fetchone()
            if existing is None:
                print(json.dumps({
                    "status": 404,
                    "body": {"error": f"Member with id {member_id} not found."}
                }))
                return
            conn.execute(
                "UPDATE members SET available = ? WHERE id = ?",
                (1 if available else 0, member_id),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT id, name, role, available FROM members WHERE id = ?",
                (member_id,),
            ).fetchone()
            print(json.dumps({"status": 200, "body": serialize(updated)}))
        else:
            print(json.dumps({"status": 400, "body": {"error": "Unknown action."}}))
    finally:
        conn.close()

if __name__ == "__main__":
    main()
`;

interface BridgeResponse {
  status: number;
  body: unknown;
}

function runSqliteAction(payload: Record<string, unknown>): Promise<BridgeResponse> {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-c', PYTHON_SQLITE_BRIDGE], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `Python exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as BridgeResponse);
      } catch (err) {
        reject(err);
      }
    });

    child.stdin.write(JSON.stringify({...payload, db_path: DB_PATH}));
    child.stdin.end();
  });
}

function renderFlaskTemplate(): string {
  const templatePath = path.resolve(TEMPLATES_DIR, 'index.html');
  const rawHtml = fs.readFileSync(templatePath, 'utf-8');
  return rawHtml.replace(
    /\{\{\s*url_for\(\s*'static'\s*,\s*filename='([^']+)'\s*\)\s*\}\}/g,
    (_match, filename: string) => `/static/${filename}`,
  );
}

const app = express();
app.use(express.json({strict: false}));

app.use('/static', express.static(STATIC_DIR, {etag: false, maxAge: 0}));

app.use((err: Error & {status?: number}, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: "Invalid request body. Provide a JSON object with a boolean 'available' field.",
    });
    return;
  }
  next(err);
});

app.get('/', (_req: Request, res: Response) => {
  try {
    res.type('html').send(renderFlaskTemplate());
  } catch {
    res.status(500).json({error: 'Unable to load dashboard template.'});
  }
});

app.get('/members', async (_req: Request, res: Response) => {
  try {
    const result = await runSqliteAction({action: 'list'});
    res.status(result.status).json(result.body);
  } catch {
    res.status(500).json({error: 'Database error while fetching team members.'});
  }
});

app.patch('/members/:id', async (req: Request, res: Response) => {
  const rawId = String(req.params.id ?? '');
  if (!/^\d+$/.test(rawId)) {
    res.status(404).json({error: 'Member not found.'});
    return;
  }

  const body = req.body as unknown;
  if (body === null || typeof body !== 'object' || Array.isArray(body) || !('available' in body)) {
    res.status(400).json({
      error: "Invalid request body. Provide a JSON object with a boolean 'available' field.",
    });
    return;
  }

  const availableValue = (body as {available: unknown}).available;
  if (typeof availableValue !== 'boolean') {
    res.status(400).json({
      error: "Invalid 'available' value. Expected a boolean (true or false).",
    });
    return;
  }

  try {
    const result = await runSqliteAction({
      action: 'patch',
      id: Number(rawId),
      available: availableValue,
    });
    res.status(result.status).json(result.body);
  } catch {
    res.status(500).json({error: 'Database error while updating team member.'});
  }
});

app.use((req: Request, res: Response) => {
  if (req.path.startsWith('/members')) {
    res.status(404).json({error: 'Member not found.'});
    return;
  }
  res.status(404).json({error: 'Resource not found.'});
});

async function start() {
  await runSqliteAction({action: 'init'});
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Team Availability Tracker preview listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start preview server:', err);
  process.exit(1);
});
