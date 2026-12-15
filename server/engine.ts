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

export async function syncFromGitHubRepository(config: GitHubSyncConfig) {
  const safeSeg = /^[a-zA-Z0-9._-]+$/;
  const safePath = /^[a-zA-Z0-9._/-]+$/;
  if (
    !safeSeg.test(config.owner) ||
    !safeSeg.test(config.repo) ||
    !safeSeg.test(config.branch) ||
    !safePath.test(config.filePath) ||
    config.filePath.includes('..')
  ) {
    throw new Error('Некоректні параметри GitHub-репозиторію.');
  }

  const rawUrl = `https://raw.githubusercontent.com/${config.owner}/${config.repo}/${config.branch}/${config.filePath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let text = '';
  try {
    const res = await fetch(rawUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`GitHub повернув статус ${res.status} для ${config.owner}/${config.repo}`);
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
    }))
    .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));

  const current = loadRegistry();
  const updatedConfigState: TargetRegistryState = {
    ...current,
    githubConfig: {
      ...config,
      lastSyncedAt: new Date().toISOString(),
    },
  };

  return mergeTargetsIntoRegistry(
    updatedConfigState,
    normalized,
    `Синхронізація GitHub-двигуна (${config.owner}/${config.repo}@${config.branch})`,
    'github-sync'
  );
}
