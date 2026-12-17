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
  listGitHubDataFiles,
  downloadGitHubRawFile,
  fetchGitHubRepoArchive,
  buildTargetsGeoJson,
  buildPowerGridGeoJson,
  buildProjectZipArchive,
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

  // 5. GitHub Repository Sync Engine (supports full GitHub URLs or owner/repo)
  app.post('/api/engine/github-sync', async (req, res) => {
    try {
      const { url, owner, repo, branch = 'main', filePath = 'data/targets.geojson' } = req.body as {
        url?: string;
        owner?: string;
        repo?: string;
        branch?: string;
        filePath?: string;
      };

      if (!url && (!owner || !repo)) {
        return res.status(400).json({
          error: 'Вкажіть посилання на GitHub або owner та repo репозиторію.',
        });
      }

      const result = await syncFromGitHubRepository({
        url: url?.trim(),
        owner: (owner || '').trim(),
        repo: (repo || '').trim(),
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

  // 5b. List GeoJSON / JSON files inside a public GitHub repository
  app.get('/api/engine/github-files', async (req, res) => {
    try {
      const url = typeof req.query.url === 'string' ? req.query.url : undefined;
      const owner = typeof req.query.owner === 'string' ? req.query.owner : undefined;
      const repo = typeof req.query.repo === 'string' ? req.query.repo : undefined;
      const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;
      const result = await listGitHubDataFiles({ url, owner, repo, branch });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to list GitHub files.';
      res.status(400).json({ error: message });
    }
  });

  // 5c. Download a single raw GeoJSON / JSON file directly from GitHub
  app.get('/api/engine/github-raw', async (req, res) => {
    try {
      const url = typeof req.query.url === 'string' ? req.query.url : undefined;
      const owner = typeof req.query.owner === 'string' ? req.query.owner : undefined;
      const repo = typeof req.query.repo === 'string' ? req.query.repo : undefined;
      const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;
      const filePath = typeof req.query.filePath === 'string' ? req.query.filePath : undefined;

      const file = await downloadGitHubRawFile({ url, owner, repo, branch, filePath });
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.send(file.content);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'GitHub raw download failed.';
      res.status(400).json({ error: message });
    }
  });

  // 5d. Download entire public GitHub repository as .zip archive
  app.get('/api/engine/github-repo-zip', async (req, res) => {
    try {
      const url = typeof req.query.url === 'string' ? req.query.url : undefined;
      const owner = typeof req.query.owner === 'string' ? req.query.owner : undefined;
      const repo = typeof req.query.repo === 'string' ? req.query.repo : undefined;
      const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;

      const archive = await fetchGitHubRepoArchive({ url, owner, repo, branch });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${archive.filename}"`);
      res.send(archive.buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'GitHub archive download failed.';
      res.status(400).json({ error: message });
    }
  });

  // 6. Export GeoJSON FeatureCollection for GitHub commits (strictly zero source fields)
  app.get('/api/engine/export.geojson', (_req, res) => {
    const fc = buildTargetsGeoJson();
    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="targets.geojson"');
    res.send(JSON.stringify(fc, null, 2));
  });

  // 6b. Export Power Transmission Grid (330/750 kV lines & substations) GeoJSON
  app.get('/api/engine/power-grid.geojson', (_req, res) => {
    const fc = buildPowerGridGeoJson();
    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="power-grid.geojson"');
    res.send(JSON.stringify(fc, null, 2));
  });

  // 7. Download complete GitHub-ready repository bundle (.zip)
  app.get('/api/engine/download-project.zip', (_req, res) => {
    try {
      const zipBuffer = buildProjectZipArchive();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="tsili-github-project.zip"');
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to build project archive.',
      });
    }
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // When HMR is disabled in AI Studio / Cloud Run preview, prevent @vite/client
    // from opening a WebSocket to an unexposed port (which throws WebSocket errors).
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code
          .replace(
            /transport\.connect\(createHMRHandler\([^)]*\)\)\s*;?/g,
            '/* HMR WebSocket disabled */'
          )
          .replace(
            /else throw new SendBeforeConnectError\("send was called before connect"\);/g,
            'else return;'
          )
          .replace(
            /else throw new SendBeforeConnectError\("invoke was called before connect"\);/g,
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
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
