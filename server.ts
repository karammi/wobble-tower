import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCAL_DATA_DIR = path.join(__dirname, 'data');
const TMP_DATA_DIR = '/tmp/wobble-tower-data';
let activeLeaderboardFile = path.join(LOCAL_DATA_DIR, 'leaderboard.json');

const VALID_DIFFICULTIES = new Set(['easy', 'normal', 'hard', 'extreme']);
const VALID_OUTCOMES = new Set(['TIME_UP', 'COLLAPSED', 'HEIGHT_LOST']);

interface LeaderboardRecord {
  id: string;
  playerName: string;
  score: number;
  heightMeters: number;
  blocksPlaced: number;
  maxCombo: number;
  difficulty: 'easy' | 'normal' | 'hard' | 'extreme';
  appLevel: number;
  outcome: 'TIME_UP' | 'COLLAPSED' | 'HEIGHT_LOST';
  createdAt: string;
}

async function readLeaderboard(): Promise<LeaderboardRecord[]> {
  for (const file of [activeLeaderboardFile, path.join(TMP_DATA_DIR, 'leaderboard.json')]) {
    try {
      const raw = await fs.readFile(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // try next path
    }
  }
  return [];
}

async function writeLeaderboard(entries: LeaderboardRecord[]): Promise<void> {
  try {
    await fs.mkdir(path.dirname(activeLeaderboardFile), { recursive: true });
    await fs.writeFile(activeLeaderboardFile, JSON.stringify(entries, null, 2), 'utf8');
  } catch {
    activeLeaderboardFile = path.join(TMP_DATA_DIR, 'leaderboard.json');
    await fs.mkdir(TMP_DATA_DIR, { recursive: true });
    await fs.writeFile(activeLeaderboardFile, JSON.stringify(entries, null, 2), 'utf8');
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/leaderboard', async (req, res) => {
    try {
      const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty : 'all';
      const all = await readLeaderboard();
      const filtered =
        difficulty !== 'all' && VALID_DIFFICULTIES.has(difficulty)
          ? all.filter((entry) => entry.difficulty === difficulty)
          : all;
      const sorted = [...filtered].sort((a, b) => b.score - a.score).slice(0, 50);
      res.json({ entries: sorted });
    } catch (err) {
      console.error('Failed to read leaderboard:', err);
      res.status(500).json({ error: 'Unable to load leaderboard' });
    }
  });

  app.post('/api/leaderboard', async (req, res) => {
    try {
      const body = req.body ?? {};
      const rawName = typeof body.playerName === 'string' ? body.playerName.trim() : '';
      const playerName = rawName.replace(/[<>]/g, '').slice(0, 20) || 'Builder';
      const score = Math.max(0, Math.min(9999999, Math.round(Number(body.score) || 0)));
      const heightMeters = Math.max(0, Math.min(999, Math.round((Number(body.heightMeters) || 0) * 10) / 10));
      const blocksPlaced = Math.max(0, Math.min(999, Math.round(Number(body.blocksPlaced) || 0)));
      const maxCombo = Math.max(1, Math.min(99, Math.round(Number(body.maxCombo) || 1)));
      const appLevel = Math.max(1, Math.min(99, Math.round(Number(body.appLevel) || 1)));
      const difficulty = VALID_DIFFICULTIES.has(body.difficulty) ? body.difficulty : 'normal';
      const outcome = VALID_OUTCOMES.has(body.outcome) ? body.outcome : 'TIME_UP';

      const record: LeaderboardRecord = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        playerName,
        score,
        heightMeters,
        blocksPlaced,
        maxCombo,
        difficulty,
        appLevel,
        outcome,
        createdAt: new Date().toISOString(),
      };

      const existing = await readLeaderboard();
      const updated = [...existing, record]
        .sort((a, b) => b.score - a.score)
        .slice(0, 200);

      await writeLeaderboard(updated);

      const rank = updated.findIndex((item) => item.id === record.id) + 1;
      res.status(201).json({
        entry: record,
        rank,
        entries: updated.slice(0, 50),
      });
    } catch (err) {
      console.error('Failed to save leaderboard score:', err);
      res.status(500).json({ error: 'Unable to save score' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Wobble Tower server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
