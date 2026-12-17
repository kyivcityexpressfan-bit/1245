import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  TargetPoint,
  TargetRegistryState,
  EngineCommit,
  GitHubSyncConfig,
  RelevanceLevel,
  TargetCategory,
} from '../src/types/targets.ts';
import { INITIAL_TARGETS, INITIAL_COMMITS } from '../src/data/initialTargets.ts';
import { POWER_GRID_NODES, POWER_TRANSMISSION_LINES } from '../src/data/powerGrid.ts';
import { createZipBuffer, ZipEntryInput } from './zip.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const REGISTRY_FILE = path.join(DATA_DIR, 'targets-registry.json');

// Internal-only public monitoring handles (strictly NEVER exposed in API responses, logs, or UI)
const INTERNAL_PUBLIC_FEEDS = [
  'monitorwar',
  'war_monitor',
  'kiber_boroshno',
  'raketa_trevoga',
  'tlknews',
  'ukraine_context',
  'vanek_nikolaev',
  'monitoring_ua',
  'radar_raketa',
  'sky_monitor_ua',
  'air_alert_ua',
  'energy_monitor_ua',
  'military_uaz',
  'war_home',
  'operativnoZSU',
  'kpszsu',
  'truexanewsua',
  'suspilnenews',
];

const FORBIDDEN_SOURCE_PATTERN =
  /(@[a-zA-Z0-9_]{3,}|https?:\/\/t\.me\/\S+|t\.me\/\S+|telegram\.me\/\S+|джерело\s*:.*|источник\s*:.*|канал\s+«[^»]+»|канал\s+"[^"]+")/gi;

function sanitizeText(input: string): string {
  return input
    .replace(FORBIDDEN_SOURCE_PATTERN, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function makeShortSha(seed: string): string {
  return crypto
    .createHash('sha1')
    .update(`${seed}-${Date.now()}-${Math.random()}`)
    .digest('hex')
    .slice(0, 7);
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function loadRegistry(): TargetRegistryState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(REGISTRY_FILE)) {
    const initial: TargetRegistryState = {
      version: 8,
      lastUpdated: new Date().toISOString(),
      commits: INITIAL_COMMITS,
      githubConfig: {
        owner: '',
        repo: '',
        branch: 'main',
        filePath: 'data/targets.geojson',
        lastSyncedAt: null,
      },
      targets: INITIAL_TARGETS,
    };
    fs.writeFileSync(REGISTRY_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }

  const raw = fs.readFileSync(REGISTRY_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as TargetRegistryState;

  // Ensure newly added municipal boiler plants from seed v8 are merged
  if ((parsed.version || 1) < 8) {
    const seedById = new Map(INITIAL_TARGETS.map((t) => [t.id, t]));
    const updatedExisting = parsed.targets.map((t) => {
      const seed = seedById.get(t.id);
      return seed
        ? {
            ...t,
            shahedOverflight: Boolean(t.shahedOverflight || seed.shahedOverflight),
            jetShahed: Boolean(t.jetShahed || seed.jetShahed),
            overflightNote: seed.overflightNote || t.overflightNote,
          }
        : t;
    });
    const existingIds = new Set(updatedExisting.map((t) => t.id));
    const missing = INITIAL_TARGETS.filter((t) => !existingIds.has(t.id));
    const upgraded: TargetRegistryState = {
      ...parsed,
      version: 8,
      commits: [
        INITIAL_COMMITS[0],
        ...(parsed.commits || []).filter((c) => c.sha !== INITIAL_COMMITS[0].sha),
      ].slice(0, 30),
      targets: [...missing, ...updatedExisting].map(stripTargetAttribution),
    };
    fs.writeFileSync(REGISTRY_FILE, JSON.stringify(upgraded, null, 2), 'utf-8');
    return upgraded;
  }

  return {
    ...parsed,
    targets: parsed.targets.map(stripTargetAttribution),
  };
}

export function saveRegistry(state: TargetRegistryState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const cleanState: TargetRegistryState = {
    ...state,
    lastUpdated: new Date().toISOString(),
    targets: state.targets.map(stripTargetAttribution),
  };
  fs.writeFileSync(REGISTRY_FILE, JSON.stringify(cleanState, null, 2), 'utf-8');
}

function stripTargetAttribution(t: TargetPoint): TargetPoint {
  return {
    id: String(t.id),
    title: sanitizeText(t.title),
    region: sanitizeText(t.region),
    settlement: sanitizeText(t.settlement),
    lat: Number(t.lat),
    lng: Number(t.lng),
    category: t.category,
    relevance: t.relevance,
    relevanceScore: Math.max(0, Math.min(100, Math.round(Number(t.relevanceScore) || 50))),
    detectedAt: t.detectedAt,
    updatedAt: t.updatedAt,
    assessment: sanitizeText(t.assessment),
    threatTypes: Array.isArray(t.threatTypes) ? t.threatTypes.map(sanitizeText).filter(Boolean) : [],
    signalsCount: Math.max(1, Number(t.signalsCount) || 1),
    commitSha: t.commitSha || '0000000',
    status: t.status || 'updated',
    shahedOverflight: Boolean(t.shahedOverflight),
    jetShahed: Boolean(t.jetShahed),
    overflightNote: t.overflightNote ? sanitizeText(t.overflightNote) : undefined,
  };
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function mergeTargetsIntoRegistry(
  state: TargetRegistryState,
  incoming: Array<{
    title: string;
    region: string;
    settlement: string;
    lat: number;
    lng: number;
    category: TargetCategory;
    relevance: RelevanceLevel;
    relevanceScore: number;
    assessment: string;
    threatTypes: string[];
    detectedAt?: string;
    shahedOverflight?: boolean;
    jetShahed?: boolean;
    overflightNote?: string;
  }>,
  commitMessage: string,
  mode: EngineCommit['mode']
): { state: TargetRegistryState; added: number; updated: number } {
  const now = new Date().toISOString();
  const sha = makeShortSha(commitMessage);
  const targets = [...state.targets];
  let added = 0;
  let updated = 0;

  for (const item of incoming) {
    if (
      !Number.isFinite(item.lat) ||
      !Number.isFinite(item.lng) ||
      item.lat < 44.0 ||
      item.lat > 52.6 ||
      item.lng < 22.0 ||
      item.lng > 40.5
    ) {
      continue;
    }

    const existingIdx = targets.findIndex(
      (t) =>
        distanceKm(t.lat, t.lng, item.lat, item.lng) < 2.2 &&
        t.category === item.category
    );

    if (existingIdx >= 0) {
      const existing = targets[existingIdx];
      targets[existingIdx] = stripTargetAttribution({
        ...existing,
        title: sanitizeText(item.title) || existing.title,
        relevance: item.relevance,
        relevanceScore: Math.max(existing.relevanceScore, item.relevanceScore),
        updatedAt: now,
        assessment: sanitizeText(item.assessment) || existing.assessment,
        threatTypes: item.threatTypes.length ? item.threatTypes : existing.threatTypes,
        signalsCount: existing.signalsCount + 1,
        commitSha: sha,
        status: item.relevance === 'outdated' ? 'archived' : 'updated',
        shahedOverflight: Boolean(existing.shahedOverflight || item.shahedOverflight),
        jetShahed: Boolean(existing.jetShahed || item.jetShahed),
        overflightNote: item.overflightNote ? sanitizeText(item.overflightNote) : existing.overflightNote,
      });
      updated++;
    } else {
      targets.unshift(
        stripTargetAttribution({
          id: `tgt-${sha}-${added + 1}`,
          title: sanitizeText(item.title),
          region: sanitizeText(item.region),
          settlement: sanitizeText(item.settlement),
          lat: Number(item.lat.toFixed(4)),
          lng: Number(item.lng.toFixed(4)),
          category: item.category,
          relevance: item.relevance,
          relevanceScore: item.relevanceScore,
          detectedAt: item.detectedAt || now,
          updatedAt: now,
          assessment: sanitizeText(item.assessment),
          threatTypes: item.threatTypes,
          signalsCount: 1,
          commitSha: sha,
          status: item.relevance === 'outdated' ? 'archived' : 'new',
          shahedOverflight: Boolean(item.shahedOverflight),
          jetShahed: Boolean(item.jetShahed),
          overflightNote: item.overflightNote ? sanitizeText(item.overflightNote) : undefined,
        })
      );
      added++;
    }
  }

  const commit: EngineCommit = {
    sha,
    timestamp: now,
    message: sanitizeText(commitMessage),
    added,
    updated,
    archived: 0,
    mode,
  };

  const nextState: TargetRegistryState = {
    ...state,
    version: state.version + 1,
    lastUpdated: now,
    commits: [commit, ...state.commits].slice(0, 30),
    targets,
  };

  saveRegistry(nextState);
  return { state: nextState, added, updated };
}

async function fetchAnonymizedTelegramSnippets(): Promise<string[]> {
  const results = await Promise.allSettled(
    INTERNAL_PUBLIC_FEEDS.map(async (handle) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(`https://t.me/s/${handle}`, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; AnalyticsBot/1.0)',
            Accept: 'text/html',
          },
        });
        if (!res.ok) return [];
        const html = await res.text();
        const matches = html.matchAll(
          /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/g
        );
        const texts: string[] = [];
        for (const m of matches) {
          const plain = sanitizeText(
            m[1]
              .replace(/<br\s*\/?>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/&nbsp;/g, ' ')
              .replace(/&quot;/g, '"')
              .replace(/&amp;/g, '&')
          );
          if (plain.length > 35 && plain.length < 1500) {
            texts.push(plain);
          }
        }
        return texts.slice(-8);
      } finally {
        clearTimeout(timeout);
      }
    })
  );

  const collected: string[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') {
      collected.push(...r.value);
    }
  }
  return collected.slice(0, 50);
}

const TARGET_FILTER_SCHEMA = {
  type: 'object' as const,
  properties: {
    analyzedMessages: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          isPlannedTarget: {
            type: 'boolean' as const,
            description:
              'True ONLY if the message describes planned, potential, or reconnoitered Russian strike targets in Ukraine (infrastructure, energy, logistics, defense sites, gas storage, airfields). False if it describes active Shahed drones/missiles in flight, air raid sirens, or unrelated news.',
          },
          isActiveProjectileNoise: {
            type: 'boolean' as const,
            description:
              'True if the message is about active Shaheds, Gerans, Kalibr, Kh-101, Kinzhal, Ballistics currently flying or air defense working right now.',
          },
          rejectionReason: {
            type: 'string' as const,
            description: 'Short explanation in Ukrainian if rejected.',
          },
          targets: {
            type: 'array' as const,
            items: {
              type: 'object' as const,
              properties: {
                title: { type: 'string' as const },
                region: { type: 'string' as const },
                settlement: { type: 'string' as const },
                lat: { type: 'number' as const },
                lng: { type: 'number' as const },
                category: {
                  type: 'string' as const,
                  enum: [
                    'energy',
                    'heating',
                    'fuel_gas',
                    'logistics',
                    'bridges',
                    'railway',
                    'military_industrial',
                    'industry',
                    'aviation',
                    'hydro',
                  ],
                },
                relevance: {
                  type: 'string' as const,
                  enum: ['critical', 'high', 'medium', 'outdated'],
                },
                relevanceScore: { type: 'number' as const },
                assessment: { type: 'string' as const },
                threatTypes: {
                  type: 'array' as const,
                  items: { type: 'string' as const },
                },
                shahedOverflight: { type: 'boolean' as const },
                jetShahed: { type: 'boolean' as const },
                overflightNote: { type: 'string' as const },
              },
              required: [
                'title',
                'region',
                'settlement',
                'lat',
                'lng',
                'category',
                'relevance',
                'relevanceScore',
                'assessment',
                'threatTypes',
              ],
            },
          },
        },
        required: ['isPlannedTarget', 'isActiveProjectileNoise', 'targets'],
      },
    },
  },
  required: ['analyzedMessages'],
};

export async function filterMessagesWithAI(messages: string[]) {
  const ai = getAiClient();
  const sanitizedInputs = messages.map((m) => sanitizeText(m)).filter(Boolean);
  if (sanitizedInputs.length === 0) {
    throw new Error('No valid messages provided for AI filtering.');
  }

  const systemInstruction = `Ти — аналітичний ШІ-фільтр системи геопросторового моніторингу «цілі».
Твоє завдання — відокремлювати інформацію про ПОТЕНЦІЙНІ / ЗАПЛАНОВАНІ ЦІЛІ ДЛЯ ОБСТРІЛІВ РФ на території України від оперативних повідомлень про ракети/шахеди в польоті.

СУВОРІ ПРАВИЛА ФІЛЬТРАЦІЇ:
1. ВІДХИЛЯЙ (isPlannedTarget = false, isActiveProjectileNoise = true) будь-які повідомлення про поточний рух БпЛА/шахедів/ракет («шахеди курсом на...», «пуск Калібрів», «зліт МіГ-31К», «тривога», «робота ППО», «вибухи зараз»). Це боєприпаси в польоті, а НЕ заплановані об'єкти для ударів.
2. ПРИЙМАЙ (isPlannedTarget = true) лише повідомлення про плановані цілі ударів: розвідувальні БпЛА над конкретними об'єктами, попередження про підготовку ударів по підстанціях 110/330/750 кВ та ЛЕП, ТЕЦ (category = "energy"), котельнях та тепломережах (category = "heating"), ГЕС, газосховищах, НПЗ, портах, мостах (category = "bridges"), залізничних вузлах/депо/тягових підстанціях/тунелях (category = "railway"), аеродромах (category = "aviation"), об'єктах ВПК/ОПК (category = "military_industrial"), інших промислових, фармацевтичних, харчових, деревообробних чи переробних підприємствах (category = "industry"), або ретроспективні/архівні дані (relevance = "outdated").
3. ПРОЛЬОТИ ШАХЕДІВ НАД ОБ’ЄКТОМ: Якщо повідомлення свідчить, що над цим об’єктом фіксувалися прольоти «Шахедів» або реактивних «Шахедів» (дорозвідка, кружляння над об’єктом), встановлюй shahedOverflight = true (та jetShahed = true для реактивних), і коротко опиши це в overflightNote.
4. АНОНІМІЗАЦІЯ: Категорично заборонено включати в title або assessment будь-які назви телеграм-каналів, @юзернейми, посилання чи згадки про джерела інформації.
5. ГЕОКОДУВАННЯ: Вказуй лише точні реальні географічні координати (lat від 44.2 до 52.4, lng від 22.1 до 40.2) для конкретного об'єкта України. Не вигадуй неіснуючі об'єкти.
6. Усі текстові поля (title, region, settlement, assessment, rejectionReason, threatTypes, overflightNote) пиши українською мовою.`;

  const prompt = `Проаналізуй наступні ${sanitizedInputs.length} повідомлень у порядку їхнього індексу та поверни результат у JSON:\n\n${sanitizedInputs
    .map((msg, i) => `[${i}] ${msg}`)
    .join('\n\n')}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction: systemInstruction,
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: TARGET_FILTER_SCHEMA,
    },
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('AI filter returned an empty response.');
  }

  const parsed = JSON.parse(rawJson) as {
    analyzedMessages: Array<{
      isPlannedTarget: boolean;
      isActiveProjectileNoise: boolean;
      rejectionReason?: string;
      targets: Array<{
        title: string;
        region: string;
        settlement: string;
        lat: number;
        lng: number;
        category: TargetCategory;
        relevance: RelevanceLevel;
        relevanceScore: number;
        assessment: string;
        threatTypes: string[];
      }>;
    }>;
  };

  return parsed.analyzedMessages.map((entry) => ({
    ...entry,
    rejectionReason: entry.rejectionReason ? sanitizeText(entry.rejectionReason) : undefined,
    targets: (entry.targets || []).map((t) => ({
      ...t,
      title: sanitizeText(t.title),
      region: sanitizeText(t.region),
      settlement: sanitizeText(t.settlement),
      assessment: sanitizeText(t.assessment),
      threatTypes: (t.threatTypes || []).map(sanitizeText),
    })),
  }));
}

export async function runAutomatedIntelligenceScan() {
  const ai = getAiClient();

  // 1. Collect anonymized public feed snippets + Google Search grounded intelligence
  const [feedSnippets, groundedInteraction] = await Promise.all([
    fetchAnonymizedTelegramSnippets(),
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input:
        'Останні аналітичні звіти та попередження щодо потенційних планованих цілей російських ракетно-дронових ударів по інфраструктурі України (мости через Дніпро та лимани, залізничні вузли й тягові підстанції, міські ТЕЦ, підстанції 110/330/750 кВ, газосховища, порти, аеродроми, ОПК у Києві, Харкові, Одесі, Дніпрі, Запоріжжі, Львові, Полтаві, Сумах, Чернігові, Миколаєві, Кривому Розі). Перелічи лише реальні об’єкти та міста без зазначення назв медіа чи телеграм-каналів.',
      tools: [{ type: 'google_search' }],
      store: false,
    }),
  ]);

  const groundedText = sanitizeText(groundedInteraction.output_text || '');
  const combinedBuffer = [
    ...feedSnippets,
    ...(groundedText ? [groundedText] : []),
  ];

  if (combinedBuffer.length === 0) {
    return { scannedMessages: 0, extractedCount: 0, added: 0, updated: 0 };
  }

  const filtered = await filterMessagesWithAI(combinedBuffer.slice(0, 18));
  const acceptedTargets = filtered.flatMap((m) => (m.isPlannedTarget ? m.targets : []));

  const currentState = loadRegistry();
  if (acceptedTargets.length === 0) {
    return {
      scannedMessages: combinedBuffer.length,
      extractedCount: 0,
      added: 0,
      updated: 0,
      state: currentState,
    };
  }

  const merged = mergeTargetsIntoRegistry(
    currentState,
    acceptedTargets,
    `Автоматичний ШІ-скан моніторингових потоків (${acceptedTargets.length} об'єктів)`,
    'ai-scan'
  );

  return {
    scannedMessages: combinedBuffer.length,
    extractedCount: acceptedTargets.length,
    added: merged.added,
    updated: merged.updated,
    state: merged.state,
  };
}

const SAFE_GH_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const SAFE_GH_PATH = /^[a-zA-Z0-9._/-]+$/;

export function parseGitHubReference(input: {
  url?: string;
  owner?: string;
  repo?: string;
  branch?: string;
  filePath?: string;
}): GitHubSyncConfig {
  let owner = (input.owner || '').trim();
  let repo = (input.repo || '').trim();
  let branch = (input.branch || 'main').trim() || 'main';
  let filePath = (input.filePath || 'data/targets.geojson').trim() || 'data/targets.geojson';

  const rawInput = (input.url || '').trim();
  if (rawInput) {
    if (/^https?:\/\//i.test(rawInput)) {
      let parsed: URL;
      try {
        parsed = new URL(rawInput);
      } catch {
        throw new Error('Некоректне посилання GitHub.');
      }
      const host = parsed.hostname.toLowerCase();
      const parts = parsed.pathname.split('/').filter(Boolean);

      if (host === 'raw.githubusercontent.com' && parts.length >= 4) {
        owner = parts[0];
        repo = parts[1];
        branch = parts[2];
        filePath = parts.slice(3).join('/');
      } else if ((host === 'github.com' || host === 'www.github.com') && parts.length >= 2) {
        owner = parts[0];
        repo = parts[1].replace(/\.git$/i, '');
        if ((parts[2] === 'blob' || parts[2] === 'raw' || parts[2] === 'tree') && parts.length >= 4) {
          branch = parts[3];
          if (parts.length > 4) {
            filePath = parts.slice(4).join('/');
          }
        }
      } else {
        throw new Error('Підтримуються лише посилання github.com або raw.githubusercontent.com.');
      }
    } else if (rawInput.includes('/')) {
      const parts = rawInput.split('/').filter(Boolean);
      if (parts.length >= 2) {
        owner = parts[0];
        repo = parts[1].replace(/\.git$/i, '');
        if (parts.length >= 3 && !filePath) {
          filePath = parts.slice(2).join('/');
        }
      }
    }
  }

  repo = repo.replace(/\.git$/i, '');
  filePath = filePath.replace(/^\/+/, '');

  if (
    !SAFE_GH_SEGMENT.test(owner) ||
    !SAFE_GH_SEGMENT.test(repo) ||
    !SAFE_GH_SEGMENT.test(branch) ||
    (filePath && (!SAFE_GH_PATH.test(filePath) || filePath.includes('..')))
  ) {
    throw new Error('Некоректні параметри GitHub-репозиторію.');
  }

  return {
    owner,
    repo,
    branch,
    filePath: filePath || 'data/targets.geojson',
    lastSyncedAt: null,
  };
}

export async function listGitHubDataFiles(params: {
  url?: string;
  owner?: string;
  repo?: string;
  branch?: string;
}): Promise<{ owner: string; repo: string; branch: string; files: Array<{ path: string; size: number }> }> {
  const cfg = parseGitHubReference(params);
  let targetBranch = cfg.branch || 'main';

  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'tsili-map-engine/1.0',
  };

  // Resolve default branch if caller did not specify or main fails
  const fetchTree = async (br: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(
        `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/trees/${br}?recursive=1`,
        { signal: controller.signal, headers: ghHeaders }
      );
      return res;
    } finally {
      clearTimeout(timer);
    }
  };

  let treeRes = await fetchTree(targetBranch);
  if (treeRes.status === 404) {
    const repoRes = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, {
      headers: ghHeaders,
    });
    if (repoRes.ok) {
      const repoJson = (await repoRes.json()) as { default_branch?: string };
      if (repoJson.default_branch && repoJson.default_branch !== targetBranch) {
        targetBranch = repoJson.default_branch;
        treeRes = await fetchTree(targetBranch);
      }
    }
  }

  if (!treeRes.ok) {
    throw new Error(`Не вдалося отримати список файлів з GitHub (${treeRes.status}).`);
  }

  const treeJson = (await treeRes.json()) as {
    tree?: Array<{ path: string; type: string; size?: number }>;
  };

  const files = (treeJson.tree || [])
    .filter(
      (item) =>
        item.type === 'blob' &&
        /\.(geojson|json)$/i.test(item.path) &&
        !item.path.includes('package-lock.json') &&
        !item.path.includes('tsconfig')
    )
    .map((item) => ({ path: item.path, size: item.size || 0 }))
    .slice(0, 60);

  return {
    owner: cfg.owner,
    repo: cfg.repo,
    branch: targetBranch,
    files,
  };
}

export async function downloadGitHubRawFile(params: {
  url?: string;
  owner?: string;
  repo?: string;
  branch?: string;
  filePath?: string;
}): Promise<{ filename: string; contentType: string; content: string }> {
  const cfg = parseGitHubReference(params);
  const rawUrl = `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}/${cfg.filePath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let text = '';
  try {
    const res = await fetch(rawUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json, text/plain, */*', 'User-Agent': 'tsili-map-engine/1.0' },
    });
    if (!res.ok) {
      throw new Error(`GitHub повернув статус ${res.status} для файлу ${cfg.filePath}`);
    }
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }

  const filename = path.basename(cfg.filePath) || 'targets.geojson';
  const isGeo = /\.geojson$/i.test(filename);
  const isJson = /\.(geojson|json)$/i.test(filename);

  return {
    filename,
    contentType: isGeo
      ? 'application/geo+json; charset=utf-8'
      : isJson
        ? 'application/json; charset=utf-8'
        : 'text/plain; charset=utf-8',
    content: isJson ? sanitizeText(text) : text,
  };
}

export async function fetchGitHubRepoArchive(params: {
  url?: string;
  owner?: string;
  repo?: string;
  branch?: string;
}): Promise<{ filename: string; buffer: Buffer }> {
  const cfg = parseGitHubReference(params);
  let branch = cfg.branch || 'main';

  const tryFetchZip = async (br: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      return await fetch(`https://codeload.github.com/${cfg.owner}/${cfg.repo}/zip/refs/heads/${br}`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'tsili-map-engine/1.0' },
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await tryFetchZip(branch);
  if (res.status === 404) {
    const meta = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'tsili-map-engine/1.0' },
    });
    if (meta.ok) {
      const json = (await meta.json()) as { default_branch?: string };
      if (json.default_branch && json.default_branch !== branch) {
        branch = json.default_branch;
        res = await tryFetchZip(branch);
      }
    }
  }

  if (!res.ok) {
    throw new Error(`Не вдалося завантажити архів із GitHub (${res.status}).`);
  }

  const arrBuf = await res.arrayBuffer();
  return {
    filename: `${cfg.repo}-${branch}.zip`,
    buffer: Buffer.from(arrBuf),
  };
}

export function buildTargetsGeoJson() {
  const state = loadRegistry();
  return {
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
        shahedOverflight: Boolean(t.shahedOverflight),
        jetShahed: Boolean(t.jetShahed),
        ...(t.overflightNote ? { overflightNote: t.overflightNote } : {}),
      },
    })),
  };
}

export function buildPowerGridGeoJson() {
  const lineFeatures = POWER_TRANSMISSION_LINES.map((line) => ({
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: line.coordinates.map(([lat, lng]) => [lng, lat]),
    },
    properties: {
      id: line.id,
      featureType: 'transmission_line',
      nameUk: line.nameUk,
      nameRu: line.nameRu,
      voltage: line.voltage,
      status: line.status,
      statusNoteUk: line.statusNoteUk,
      statusNoteRu: line.statusNoteRu,
    },
  }));

  const nodeFeatures = POWER_GRID_NODES.map((node) => ({
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [node.lng, node.lat],
    },
    properties: {
      id: node.id,
      featureType: 'substation_node',
      nameUk: node.nameUk,
      nameRu: node.nameRu,
      voltage: node.voltage,
      status: node.status,
    },
  }));

  return {
    type: 'FeatureCollection',
    metadata: {
      application: 'цілі — ЛЕП 330/750 кВ',
      generatedAt: new Date().toISOString(),
    },
    features: [...lineFeatures, ...nodeFeatures],
  };
}

export function buildProjectZipArchive(): Buffer {
  const root = process.cwd();
  const entries: ZipEntryInput[] = [];
  const excludedDirs = new Set(['node_modules', 'dist', 'dev-dist', '.git', '.aistudio', 'data']);
  const excludedFiles = new Set(['.env', '.env.local', '.env.production', 'bun.lock']);

  const walk = (dirPath: string, relBase: string) => {
    const items = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const item of items) {
      if (item.isDirectory()) {
        if (excludedDirs.has(item.name)) continue;
        walk(path.join(dirPath, item.name), relBase ? `${relBase}/${item.name}` : item.name);
      } else if (item.isFile()) {
        if (excludedFiles.has(item.name) || item.name.startsWith('.env.') && item.name !== '.env.example') {
          continue;
        }
        const fullPath = path.join(dirPath, item.name);
        const relPath = relBase ? `${relBase}/${item.name}` : item.name;
        entries.push({
          name: `tsili-map/${relPath}`,
          data: fs.readFileSync(fullPath),
        });
      }
    }
  };

  walk(root, '');

  // Add clean, source-free GeoJSON datasets ready for GitHub hosting
  entries.push({
    name: 'tsili-map/data/targets.geojson',
    data: JSON.stringify(buildTargetsGeoJson(), null, 2),
  });
  entries.push({
    name: 'tsili-map/data/power-grid.geojson',
    data: JSON.stringify(buildPowerGridGeoJson(), null, 2),
  });

  return createZipBuffer(entries);
}

export async function syncFromGitHubRepository(
  config: GitHubSyncConfig & { url?: string }
) {
  const resolved = parseGitHubReference(config);
  const rawUrl = `https://raw.githubusercontent.com/${resolved.owner}/${resolved.repo}/${resolved.branch}/${resolved.filePath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let text = '';
  try {
    const res = await fetch(rawUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'tsili-map-engine/1.0' },
    });
    if (!res.ok) {
      throw new Error(`GitHub повернув статус ${res.status} для ${resolved.owner}/${resolved.repo}`);
    }
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }

  const parsed = JSON.parse(text);
  const rawItems: Array<Record<string, unknown>> = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.features)
      ? parsed.features.map((f: { properties?: Record<string, unknown>; geometry?: { coordinates?: number[] } }) => ({
          ...(f.properties || {}),
          lng: f.geometry?.coordinates?.[0],
          lat: f.geometry?.coordinates?.[1],
        }))
      : Array.isArray(parsed?.targets)
        ? parsed.targets
        : [];

  if (rawItems.length === 0) {
    throw new Error('У файлі репозиторію не знайдено масив цілей або GeoJSON FeatureCollection.');
  }

  const normalized = rawItems
    .map((r) => ({
      title: sanitizeText(String(r.title || r.name || 'Об’єкт інфраструктури')),
      region: sanitizeText(String(r.region || r.oblast || 'Україна')),
      settlement: sanitizeText(String(r.settlement || r.city || 'Населений пункт')),
      lat: Number(r.lat ?? r.latitude),
      lng: Number(r.lng ?? r.lon ?? r.longitude),
      category: (['energy', 'heating', 'fuel_gas', 'logistics', 'bridges', 'railway', 'military_industrial', 'industry', 'aviation', 'hydro'].includes(
        String(r.category)
      )
        ? String(r.category)
        : 'energy') as TargetCategory,
      relevance: (['critical', 'high', 'medium', 'outdated'].includes(String(r.relevance))
        ? String(r.relevance)
        : 'medium') as RelevanceLevel,
      relevanceScore: Number(r.relevanceScore ?? r.score ?? 65),
      assessment: sanitizeText(
        String(r.assessment || r.description || 'Імпортовано через двигун синхронізації.')
      ),
      threatTypes: Array.isArray(r.threatTypes)
        ? r.threatTypes.map((x) => sanitizeText(String(x)))
        : ['Крилаті ракети', 'Ударні БпЛА'],
      detectedAt: typeof r.detectedAt === 'string' ? r.detectedAt : undefined,
      shahedOverflight: Boolean(r.shahedOverflight),
      jetShahed: Boolean(r.jetShahed),
      overflightNote: typeof r.overflightNote === 'string' ? sanitizeText(r.overflightNote) : undefined,
    }))
    .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));

  const current = loadRegistry();
  const updatedConfigState: TargetRegistryState = {
    ...current,
    githubConfig: {
      ...resolved,
      lastSyncedAt: new Date().toISOString(),
    },
  };

  return mergeTargetsIntoRegistry(
    updatedConfigState,
    normalized,
    `Синхронізація GitHub-двигуна (${resolved.owner}/${resolved.repo}@${resolved.branch})`,
    'github-sync'
  );
}
