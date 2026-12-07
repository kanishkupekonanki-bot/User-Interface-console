import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { getUserConsoleState, saveUserConsoleState } from './src/db/users.ts';
import { AuthRequest, requireAuth } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = 3000;

  app.use(express.json({ limit: '256kb' }));

  app.get('/api/console/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const email = req.user?.email || `${uid}@player.local`;
      const displayName =
        typeof req.user?.name === 'string' && req.user.name.trim() ? req.user.name.trim() : null;
      const provider =
        typeof req.user?.firebase?.sign_in_provider === 'string'
          ? req.user.firebase.sign_in_provider
          : null;

      const state = await getUserConsoleState(uid, email, displayName, provider);
      res.json(state);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to fetch console state';
      console.error('GET /api/console/state failed:', error);
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/console/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const email = req.user?.email || `${uid}@player.local`;
      const provider =
        typeof req.user?.firebase?.sign_in_provider === 'string'
          ? req.user.firebase.sign_in_provider
          : null;

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ error: 'Invalid request body' });
      }

      const result = await saveUserConsoleState(uid, email, body, provider);
      res.json(result);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to save console state';
      console.error('PUT /api/console/state failed:', error);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
