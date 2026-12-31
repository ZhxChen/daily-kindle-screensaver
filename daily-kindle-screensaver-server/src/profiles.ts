import { mkdirSync, rmSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { appConfig } from './config.js';
import { dateOf, localDay, type Countdown } from './countdowns.js';
import { locationIdPattern, sanitizeNightMode } from './queryParams.js';
import { templates, type Template } from './templates.js';

export type Feed = { url: string; tag?: string; enabled?: boolean };
export interface Profile {
  configVersion: number;
  orientation: 'portrait' | 'landscape';
  template: Template;
  width: number;
  height: number;
  locationId: string;
  displayTag: string;
  night: string;
  countdowns: Countdown[];
  news: {
    feeds: Feed[];
    limit: number;
    summaryLines: number;
    cacheTtlMinutes: number;
    aiSummary: boolean;
  };
}

export function defaults(template: Template): Profile {
  const { width, height, nightMode } = appConfig.render;
  return {
    template, orientation: templates[template], configVersion: 1,
    width, height, night: nightMode, locationId: appConfig.weather.locationId,
    displayTag: '3', countdowns: [],
    news: { feeds: [], limit: 5, summaryLines: 4, cacheTtlMinutes: 120, aiSummary: false },
  };
}

export function validUrl(value: string) {
  try {
    const u = new URL(value);
    return typeof value === 'string' && value.length <= 2048 &&
      ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password;
  } catch { return false; }
}

const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
const label = (s: string, max: number) => typeof s === 'string' && s.length <= max;
const validName = (name: string) => /^[a-zA-Z0-9][\w-]{0,47}$/.test(name) && !(name in Object.prototype);

export function validate(input: unknown): Profile {
  const p = input as Profile;
  const n = p?.news;
  if (!p || !n || typeof p.template !== 'string' || !Object.hasOwn(templates, p.template) ||
      templates[p.template] !== p.orientation || !integer(p.configVersion, 1, Number.MAX_SAFE_INTEGER) ||
      !integer(p.width, 400, 2500) || !integer(p.height, 400, 2500) ||
      typeof p.locationId !== 'string' || !locationIdPattern.test(p.locationId) ||
      typeof p.displayTag !== 'string' || !/^(?:0x)?[\da-f]$/i.test(p.displayTag) ||
      !p.night || sanitizeNightMode(p.night) !== p.night ||
      !Array.isArray(p.countdowns) || p.countdowns.length > 10 ||
      !Array.isArray(n.feeds) || n.feeds.length > 3 ||
      !integer(n.limit, 3, 5) || !integer(n.summaryLines, 0, 6) ||
      !integer(n.cacheTtlMinutes, 60, 240) || typeof n.aiSummary !== 'boolean') {
    throw new Error('配置参数无效');
  }
  // Rebuild from the allowlist so credentials and arbitrary fields cannot persist.
  const countdowns = p.countdowns.map(c => {
    if (!c || !label(c.title, 120) || !c.title.trim() || !label(c.note ?? '', 240) ||
        typeof c.targetDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.targetDate) ||
        localDay(dateOf(c.targetDate)) !== c.targetDate || typeof c.pinned !== 'boolean' ||
        !['none', 'yearly', 'countup'].includes(c.repeat)) throw new Error('倒数日无效');
    const { title, targetDate, repeat, pinned, note } = c;
    return { title, targetDate, repeat, pinned, note };
  });
  const feeds = n.feeds.map(f => {
    if (!f || !validUrl(f.url) || !label(f.tag ?? '', 20) ||
        (f.enabled !== undefined && typeof f.enabled !== 'boolean')) throw new Error('新闻源无效');
    return { url: f.url, tag: f.tag, enabled: f.enabled };
  });
  const { template, orientation, configVersion, width, height, locationId, displayTag, night } = p;
  const { limit, summaryLines, cacheTtlMinutes, aiSummary } = n;
  return { template, orientation, configVersion, width, height, locationId, displayTag, night,
    countdowns, news: { feeds, limit, summaryLines, cacheTtlMinutes, aiSummary } };
}

export function atomicWrite(file: string, value: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, JSON.stringify(value, null, 2), { flag: 'wx', mode: 0o600 });
  try {
    renameSync(tmp, file);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

export class Profiles {
  readonly file: string;
  private data = { default: defaults('classic') };

  constructor(dir: string) {
    this.file = join(dir, 'profiles.json');
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8'));
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid profiles');
      const names = Object.keys(raw);
      if (!names.length || !names.every(validName)) throw new Error('Invalid profile names');
      const saved = new Map(names.map(name => [name, validate(raw[name])]));
      this.data = { default: saved.get('default') ?? saved.get('landscape') ??
        saved.get('portrait') ?? saved.get(names[0])! };
      if (names.length === 1 && names[0] === 'default') return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code && code !== 'ENOENT') throw err;
      if (!code) renameSync(this.file, this.file + '.bak-' + randomUUID());
    }
    atomicWrite(this.file, this.data);
  }

  get all() { return this.data; }
  get(name: string) { return name === 'default' ? this.data.default : undefined; }

  change(name: string, input: unknown) {
    if (name !== 'default') throw new Error('仅支持 default 配置');
    const profile = validate({ ...input as object, configVersion: this.data.default.configVersion + 1 });
    atomicWrite(this.file, { default: profile });
    this.data = { default: profile };
    return profile;
  }
}
