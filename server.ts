import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  generateEnvFileContent,
  loadConfigFromEnv,
  sanitizePublicConfig,
} from './bot/config.js';
import { BotController } from './bot/runner.js';

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '64kb' }));

const controller = new BotController(loadConfigFromEnv(), { logToConsole: true });

// Pre-built realistic TikTok Webcast protocol payloads for the live Detection Simulator
function buildSimulatedPayload(scenario: string, streamer: string) {
  switch (scenario) {
    case 'member_display_type':
      return {
        eventType: 'member',
        payload: {
          userId: '7192837465',
          uniqueId: 'fancyfrog99',
          nickname: 'Fancy Frog',
          displayType: 'pm_mt_guidance_viewer_level_up',
          label: '{0:user} upgraded Team Membership to Level 5',
          action: 7,
          fansClub: { data: { level: 5, name: `${streamer} Team` } },
        },
      };

    case 'social_fans_club':
      return {
        eventType: 'social',
        payload: {
          user: {
            userId: '8820193847',
            uniqueId: 'pixelnova',
            nickname: 'Pixel Nova',
            fansClub: { data: { level: 8, name: `${streamer} Team` } },
          },
          common: {
            displayText: {
              key: 'pm_mt_fans_club_level_up_message',
              defaultPattern: '{0:user} reached Fan Club Level 8!',
              pieces: [{ stringValue: '8' }],
            },
          },
          displayType: 'pm_mt_fans_club_level_up_message',
          action: 6,
        },
      };

    case 'gift_baseline':
      return {
        eventType: 'gift',
        payload: {
          user: {
            userId: '6641092834',
            uniqueId: 'skylar_beats',
            nickname: 'skylar_beats',
            fansClub: { data: { level: 3 } },
          },
          giftName: 'Heart Me',
          diamondCount: 1,
        },
      };

    case 'gift_level_delta':
      return {
        eventType: 'gift',
        payload: {
          user: {
            userId: '6641092834',
            uniqueId: 'skylar_beats',
            nickname: 'skylar_beats',
            fansClub: { data: { level: 4 } },
          },
          giftName: 'Team Bracelet',
          diamondCount: 5,
        },
      };

    case 'barrage_super_fan':
      return {
        eventType: 'barrage',
        payload: {
          user: {
            userId: '5510293841',
            uniqueId: 'luna_vibes',
            nickname: 'Luna ✨',
            badges: [{ badgeSceneType: 8, level: 12, name: 'fans_club' }],
          },
          msgType: 8,
          content: {
            key: 'live_fans_club_upgrade_barrage',
            defaultPattern: '{0:user} reached Team Level 12!',
            pieces: [{ stringValue: '12' }],
          },
        },
      };

    case 'raw_webcast_member':
      return {
        eventType: 'decoded:WebcastMemberMessage',
        payload: {
          user: {
            userId: '4498123012',
            uniqueId: 'cobalt_drift',
            nickname: '',
            fansClub: { data: { level: 10 } },
          },
          common: {
            displayText: {
              key: 'team_level_up_announcement',
              defaultPattern: 'Team Level 10 achieved!',
            },
          },
          action: 8,
        },
      };

    default:
      return null;
  }
}

// ============================================================================
// REST API Routes
// ============================================================================

app.get('/api/state', (_req, res) => {
  res.json(controller.getSnapshot());
});

app.post('/api/config', (req, res) => {
  try {
    const updated = controller.updateConfig(req.body);
    res.json({ ok: true, config: updated, snapshot: controller.getSnapshot() });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Invalid config' });
  }
});

app.post('/api/bot/start', async (_req, res) => {
  try {
    const snapshot = await controller.start();
    res.json({ ok: true, snapshot });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to start bot';
    const validationErrors =
      typeof err === 'object' && err !== null && 'validationErrors' in err
        ? (err as { validationErrors?: string[] }).validationErrors
        : undefined;
    res.status(400).json({ ok: false, error: message, validationErrors, snapshot: controller.getSnapshot() });
  }
});

app.post('/api/bot/stop', async (_req, res) => {
  try {
    const snapshot = await controller.stop();
    res.json({ ok: true, snapshot });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to stop bot' });
  }
});

app.post('/api/bot/test-alert', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const overrides = {
      nickname: typeof body.nickname === 'string' ? body.nickname.slice(0, 64) : undefined,
      username: typeof body.username === 'string' ? body.username.slice(0, 64) : undefined,
      streamer: typeof body.streamer === 'string' ? body.streamer.slice(0, 64) : undefined,
      level: typeof body.level === 'number' ? Math.min(100, Math.max(1, Math.floor(body.level))) : undefined,
      oldLevel: typeof body.oldLevel === 'number' ? Math.min(99, Math.max(0, Math.floor(body.oldLevel))) : undefined,
    };
    const result = await controller.dispatchTestAlert(overrides, { dryRun: Boolean(body.dryRun) });
    res.json({ ok: true, result, snapshot: controller.getSnapshot() });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to dispatch test alert',
      snapshot: controller.getSnapshot(),
    });
  }
});

app.post('/api/simulator/event', async (req, res) => {
  try {
    const { scenario, streamer, customEventType, customPayload } = req.body || {};
    const targetStreamer =
      typeof streamer === 'string' && streamer.trim()
        ? streamer.trim().replace(/^@+/, '').slice(0, 64)
        : controller.config.tiktokUsername;

    if (scenario === 'duplicate_burst') {
      const sample = buildSimulatedPayload('member_display_type', targetStreamer);
      if (!sample) {
        return res.status(500).json({ ok: false, error: 'Could not construct burst payload.' });
      }
      const results = [];
      for (let i = 0; i < 3; i += 1) {
        const evtNames = ['member', 'social', 'decoded:WebcastMemberMessage'];
        const r = await controller.handleIncomingTikTokEvent(evtNames[i], sample.payload, {
          isSimulated: true,
          streamer: targetStreamer,
        });
        results.push({
          attempt: i + 1,
          eventType: evtNames[i],
          detected: r.detected,
          deduplicated: r.deduplicated,
          reason: r.reason,
        });
      }
      return res.json({ ok: true, burstResults: results, snapshot: controller.getSnapshot() });
    }

    if (scenario && typeof scenario === 'string') {
      const built = buildSimulatedPayload(scenario, targetStreamer);
      if (!built) {
        return res.status(400).json({ ok: false, error: `Unknown simulator scenario: ${scenario}` });
      }
      const result = await controller.handleIncomingTikTokEvent(built.eventType, built.payload, {
        isSimulated: true,
        streamer: targetStreamer,
      });
      return res.json({ ok: true, result, snapshot: controller.getSnapshot() });
    }

    if (typeof customEventType === 'string' && customPayload && typeof customPayload === 'object') {
      const allowedTypes = new Set([
        'member',
        'social',
        'gift',
        'barrage',
        'chat',
        'roomUser',
        'superFan',
        'decoded:WebcastMemberMessage',
        'decoded:WebcastSocialMessage',
      ]);
      const safeType = allowedTypes.has(customEventType) ? customEventType : 'member';
      const result = await controller.handleIncomingTikTokEvent(safeType, customPayload, {
        isSimulated: true,
        streamer: targetStreamer,
      });
      return res.json({ ok: true, result, snapshot: controller.getSnapshot() });
    }

    return res.status(400).json({ ok: false, error: 'Provide either a valid scenario or customEventType + customPayload.' });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Simulation failed',
      snapshot: controller.getSnapshot(),
    });
  }
});

app.post('/api/simulator/clear', (_req, res) => {
  controller.clearLogsAndCaches();
  res.json({ ok: true, snapshot: controller.getSnapshot() });
});

app.get('/api/export/env', (_req, res) => {
  const safeConfig = sanitizePublicConfig(controller.config);
  const envText = generateEnvFileContent(safeConfig);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename=".env"');
  res.send(envText);
});

app.get('/api/files/info', (_req, res) => {
  const rootDir = process.cwd();
  const readAllowedFile = (filename: string) => {
    const resolved = path.resolve(rootDir, filename);
    if (!resolved.startsWith(rootDir + path.sep)) return '';
    try {
      return fs.readFileSync(resolved, 'utf8');
    } catch {
      return '';
    }
  };

  res.json({
    startBat: readAllowedFile('start.bat'),
    envExample: readAllowedFile('.env.example'),
    generatedEnv: generateEnvFileContent(sanitizePublicConfig(controller.config)),
    cliCommands: {
      startBot: 'node index.js',
      npmBot: 'npm run bot',
      testAlert: 'npm run test-alert',
      testAlertCli: 'node index.js --test',
      testAlertDry: 'node index.js --test --dry-run',
    },
  });
});

// ============================================================================
// Vite / Static Frontend Serving
// ============================================================================
const NOOP_VITE_CLIENT_ESM = `
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url) {
  return url;
}

export class ErrorOverlay extends HTMLElement {}
`;

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
      } as Record<string, unknown>,
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(NOOP_VITE_CLIENT_ESM);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TikTok Team Level-Up Studio running at http://localhost:${PORT}`);
  });
}

startServer();
