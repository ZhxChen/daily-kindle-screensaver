import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { lookup } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import ipaddr from 'ipaddr.js';
import { XMLParser } from 'fast-xml-parser';
import { validUrl, type Profile } from './profiles.js';
import { localDay } from './countdowns.js';
import { fmtTime } from './render/svgUtils.js';

export interface Article { title: string; summary: string; link: string; guid: string; tag?: string; publishedAt?: string }
const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…',
  ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘',
};

export function clean(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, key: string) => {
    if (!key.startsWith('#')) return entities[key.toLowerCase()] ?? match;
    const n = Number(key.slice(1).replace(/^x/i, '0x'));
    return n <= 0x10ffff ? String.fromCodePoint(n) : '';
  }).replace(/<[^<>]*>/g, ' ')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\p{Cf}\p{Cs}\ufe0f\u20e3\ufffe\uffff]/gu, '')
    .replace(/[\s\p{Cc}]+/gu, ' ').trim();
}

export function wrapText(text: string, width: number, lines: number) {
  if (!lines || !text) return [];
  const result: string[] = [];
  const units = (s: string) => s.charCodeAt(0) < 128 ? 0.55 : 1;
  let row: string[] = [], used = 0;
  for (const char of text) {
    if (used + units(char) > width) {
      if (result.length === lines - 1) {
        while (row.length && used + 1 > width) used -= units(row.pop()!);
        return [...result, row.join('').trimEnd() + '…'];
      }
      result.push(row.join('').trim());
      row = [];
      used = 0;
    }
    row.push(char);
    used += units(char);
  }
  return [...result, row.join('').trim()];
}

function content(value: unknown): string {
  if (!value || typeof value !== 'object') return String(value ?? '');
  return Object.entries(value).filter(([k]) => !k.startsWith('@_')).map(([, v]) => content(v)).join(' ');
}

export function parseFeed(xml: string): Article[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('不支持 DTD');
  const doc = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true,
    parseTagValue: false, processEntities: false }).parse(xml);
  const entries = doc.rss?.channel?.item ?? doc.feed?.entry;
  if (!entries) throw new Error('没有 RSS 或 Atom 文章');
  const articles: Article[] = [];
  for (const item of [entries].flat()) {
    const title = clean(content(item?.title)).slice(0, 1024);
    if (!title) continue;
    const link = [item.link].flat().find(l => !l?.['@_rel'] || l['@_rel'] === 'alternate');
    // removeNSPrefix maps dc:date to date.
    const published = [item.pubDate, item.date, item.published, item.updated]
      .map(value => new Date(content(value))).find(date => Number.isFinite(+date));
    articles.push({ title,
      // A cached feed may survive midnight, including during stale fallback.
      get publishedAt() {
        if (!published) return undefined;
        const day = localDay(published);
        return day === localDay(new Date()) ? fmtTime(published) : day.slice(5);
      },
      link: content(link?.['@_href'] ?? link).slice(0, 2048),
      guid: content(item.guid ?? item.id).slice(0, 1024),
      summary: clean(content(item.description || item.summary || item.encoded || item.content)).slice(0, 4096) });
    if (articles.length >= 30) break;
  }
  if (!articles.length) throw new Error('没有可用标题');
  return articles;
}

const publicIP = (ip: string) => ipaddr.process(ip).range() === 'unicast';
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { family: options.family, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    if (!addresses.length || addresses.some(({ address }) => !publicIP(address))) {
      return callback(new Error('禁止访问私网'), '', 0);
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

const maxSize = 2 * 1024 * 1024;

export async function fetchFeed(url: string, block = process.env.RSS_BLOCK_PRIVATE_IP === 'true') {
  const signal = AbortSignal.timeout(7000);
  for (let hop = 0; hop <= 3; hop++) {
    if (!validUrl(url)) throw new Error('仅支持 HTTP 或 HTTPS');
    const dest = new URL(url);
    const host = dest.hostname.replace(/^\[|\]$/g, '');
    if (block && isIP(host) && !publicIP(host)) throw new Error('禁止访问私网');
    // Validate the actual connection address on every hop, without a second DNS resolution.
    const res = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
      const get = dest.protocol === 'https:' ? httpsGet : httpGet;
      get(dest, { signal, agent: false, lookup: block ? publicLookup : undefined,
      }, resolve).on('error', reject);
    });
    const status = res.statusCode ?? 0;
    if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, dest).href;
      continue;
    }
    if (status !== 200 || Number(res.headers['content-length']) > maxSize) {
      res.destroy();
      throw new Error('RSS 响应异常或过大');
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of res) {
      bytes += chunk.length;
      if (bytes > maxSize) throw new Error('RSS 超过 2 MB');
      chunks.push(chunk);
    }
    return parseFeed(Buffer.concat(chunks).toString());
  }
  throw new Error('重定向超过 3 次');
}

export class News {
  private rssCache = new Map<string, { items: Article[]; at: number }>();
  constructor(private load = fetchFeed) {}

  async read(news: Profile['news']) {
    const feeds = news.feeds.filter(f => f.enabled !== false);
    const groups = await Promise.allSettled(feeds.map(async ({ url }) => {
      const cached = this.rssCache.get(url);
      if (cached && Date.now() - cached.at < news.cacheTtlMinutes * 60000) return cached.items;
      try {
        const items = await this.load(url);
        this.rssCache.set(url, { items, at: Date.now() });
        if (this.rssCache.size > 96) this.rssCache.delete(this.rssCache.keys().next().value!);
        return items;
      } catch { return cached?.items ?? []; }
    }));
    const seen = new Set<string>(), result: Article[] = [];
    for (let i = 0; i < 30; i++) {
      for (const [idx, group] of groups.entries()) {
        const item = group.status === 'fulfilled' && group.value[i];
        if (!item || seen.has(item.title) || (item.link && seen.has(item.link))) continue;
        seen.add(item.title);
        seen.add(item.link);
        result.push({ ...item, tag: feeds[idx].tag });
        if (result.length === news.limit) return result;
      }
    }
    return result;
  }
}
