import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  loadRegistry,
  filterMessagesWithAI,
  mergeTargetsIntoRegistry,
  runAutomatedIntelligenceScan,
  syncFromGitHubRepository,
} from './server/engine.ts';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  // Load initial target registry on startup
  loadRegistry();

  // 1. Get all targets, commits, and GitHub engine metadata (strictly source-free)
  app.get('/api/targets', (_req, res) => {
    try {
      const state = loadRegistry();
      res.json(state);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load targets registry.',
      });
    }
  });

  // 3. AI Message Filter (Gemini 4 Hydrogen) - classifies messages & rejects Shahed/missile flight noise
  app.post('/api/ai/filter', async (req, res) => {
    try {
      const { messages, autoCommit } = req.body as {
        messages?: string[];
        autoCommit?: boolean;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: 'Надайте хоча б одне повідомлення для аналізу.' });
      }

      const results = await filterMessagesWithAI(messages.slice(0, 20));
      const acceptedTargets = results.flatMap((r) => (r.isPlannedTarget ? r.targets : []));

      let registry = loadRegistry();
      let added = 0;
      let updated = 0;

      if (autoCommit && acceptedTargets.length > 0) {
        const merged = mergeTargetsIntoRegistry(
          registry,
          acceptedTargets,
          `ШІ-фільтрація повідомлень (+${acceptedTargets.length} цілей)`,
          'manual-filter'
        );
        registry = merged.state;
        added = merged.added;
        updated = merged.updated;
      }

      res.json({
        results,
        acceptedCount: acceptedTargets.length,
        rejectedCount: results.filter((r) => !r.isPlannedTarget).length,
        added,
        updated,
        registry,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI filter failed.';
      res.status(500).json({ error: message });
    }
  });

  // 4. Automated Multi-Channel + Grounded Scan via Gemini
  app.post('/api/engine/scan', async (_req, res) => {
    try {
      const summary = await runAutomatedIntelligenceScan();
      res.json(summary);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Intelligence scan failed.';
      res.status(500).json({ error: message });
    }
  });

  // 5. GitHub Repository Sync Engine
  app.post('/api/engine/github-sync', async (req, res) => {
    try {
      const { owner, repo, branch = 'main', filePath = 'data/targets.geojson' } = req.body as {
        owner?: string;
        repo?: string;
        branch?: string;
        filePath?: string;
      };

      if (!owner || !repo) {
        return res.status(400).json({ error: 'Вкажіть owner та repo GitHub-репозиторію.' });
      }

      const result = await syncFromGitHubRepository({
        owner: owner.trim(),
        repo: repo.trim(),
        branch: branch.trim() || 'main',
        filePath: filePath.trim() || 'data/targets.geojson',
        lastSyncedAt: null,
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'GitHub sync failed.';
      res.status(500).json({ error: message });
    }
  });

  // 6. Export GeoJSON FeatureCollection for GitHub commits (strictly zero source fields)
  app.get('/api/engine/export.geojson', (_req, res) => {
    const state = loadRegistry();
    const fc = {
      type: 'FeatureCollection',
      metadata: {
        application: 'цілі',
        version: state.version,
        generatedAt: new Date().toISOString(),
      },
      features: state.targets.map((t) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [t.lng, t.lat],
        },
        properties: {
          id: t.id,
          title: t.title,
          region: t.region,
          settlement: t.settlement,
          category: t.category,
          relevance: t.relevance,
          relevanceScore: t.relevanceScore,
          detectedAt: t.detectedAt,
          updatedAt: t.updatedAt,
          assessment: t.assessment,
          threatTypes: t.threatTypes,
          commitSha: t.commitSha,
          status: t.status,
        },
      })),
    };
    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="targets.geojson"');
    res.send(JSON.stringify(fc, null, 2));
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
