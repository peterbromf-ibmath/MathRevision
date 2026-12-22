#!/usr/bin/env node
// Weekly "Try a question" teasers for the mathrevision.co.uk home page.
//
// For each subject site this picks one short exam-style question that the
// site already publishes free (no sign-in) with its answer, and writes it into
// index.html between <!-- qteaser:SITE --> and <!-- /qteaser:SITE --> markers.
//
// Where the questions come from (public pages only, found via each sitemap):
//   IB      /slaa|slai|hlaa|hlai/<topic>-questions   worked examples (Quiz JSON-LD)
//   A Level /alevel-frontend/units/<unit>/<topic>-questions  mark scheme (Quiz JSON-LD)
//   IGCSE   /igcse-frontend/4ma1|0580/<topic>-questions      worked examples (Quiz JSON-LD)
//   CBSE    /class-10|class-12/mcq-questions/<chapter>  answer + "Why" line (page HTML)
//   AP      /question-bank/<course>/<topic>       answer + explanation (Quiz JSON-LD)
// The answer and method are copied from the source, never worked out here.
// The LaTeX is turned into plain HTML (Unicode, <sup>, <sub>) by a strict
// converter: anything it does not know is skipped, as are questions that need a
// diagram, a table, the answer options or several parts.
//
// The pick changes once a week (ISO week of the run date, or TEASER_DATE=YYYY-MM-DD).
// If a site cannot be read, its current teaser is kept.
//
// Usage: node scripts/refresh-question-teasers.mjs [--dry]

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = path.join(ROOT, 'index.html');
const SITEMAP = path.join(ROOT, 'sitemap.xml');
const DRY = process.argv.includes('--dry');
const UTM = 'utm_source=hub&utm_medium=teaser';
const MAX_PAGES_PER_SITE = 24;

// ---------------------------------------------------------------- helpers

const decodeEntities = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plain = (html) => decodeEntities(html.replace(/<[^>]+>/g, ''));
const squash = (s) => s.replace(/\s+/g, ' ').trim();

function hash(str) {
  let h = 2166136261;
  for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'mathrevision.co.uk teaser refresh' }, redirect: 'follow' });
  if (res.status !== 200) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function sitemapUrls(url, depth = 0) {
  const xml = await get(url);
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decodeEntities(m[1]));
  if (/<sitemapindex/.test(xml) && depth < 2) {
    const out = [];
    for (const l of locs) if (!/image-sitemap/.test(l)) out.push(...await sitemapUrls(l, depth + 1));
    return out;
  }
  return locs;
}

const titleCase = (slug) => {
  const s = slug.replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

// ------------------------------------------------- LaTeX -> plain HTML

const SYM = {
  pi: 'π', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  lambda: 'λ', mu: 'μ', sigma: 'σ', phi: 'φ', varphi: 'φ', omega: 'ω', rho: 'ρ', tau: 'τ',
  Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Phi: 'Φ', Theta: 'Θ', Pi: 'Π', Gamma: 'Γ', Lambda: 'Λ',
  le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', ne: '≠', neq: '≠',
  lt: '<', gt: '>', times: '×', div: '÷', cdot: '·', pm: '±', mp: '∓', infty: '∞',
  approx: '≈', equiv: '≡', sim: '~', propto: '∝', to: '→', rightarrow: '→', Rightarrow: '⇒',
  implies: '⇒', iff: '⇔', Leftrightarrow: '⇔', leftarrow: '←', in: '∈', notin: '∉',
  cup: '∪', cap: '∩', subset: '⊂', subseteq: '⊆', emptyset: '∅', varnothing: '∅',
  angle: '∠', triangle: '△', parallel: '∥', perp: '⊥', therefore: '∴', prime: '′',
  ldots: '…', dots: '…', cdots: '⋯', mid: '|', vert: '|', lvert: '|', rvert: '|',
  circ: '°', degree: '°', int: '∫', sum: 'Σ', forall: '∀', exists: '∃', colon: ':',
};
const FUNCS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cosec', 'cot', 'arcsin', 'arccos', 'arctan',
  'ln', 'log', 'exp', 'lim', 'max', 'min', 'det', 'sinh', 'cosh', 'tanh']);
const SKIP = new Set(['displaystyle', 'textstyle', 'limits', 'left', 'right', 'big', 'Big', 'bigl', 'bigr',
  'Bigl', 'Bigr', 'quad', 'qquad', 'nonumber', 'mathstrut', 'strut']);
const TEXTY = new Set(['text', 'mathrm', 'textrm', 'mathbf', 'textbf', 'boldsymbol', 'bm', 'mathit',
  'textit', 'operatorname', 'mathsf', 'mathtt', 'mbox']);
const VULGAR = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '1/6': '⅙', '1/8': '⅛' };
const BB = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' };

class TexError extends Error {}

function texToHtml(src) {
  let i = 0;
  const s = src;
  const peek = () => s[i];

  function readGroup() {
    // after '{' consumed: read until matching '}'
    let out = '';
    while (i < s.length && s[i] !== '}') out += readAtom();
    if (s[i] !== '}') throw new TexError('unclosed {');
    i++;
    return out;
  }

  function readArg() {
    while (s[i] === ' ') i++;
    if (s[i] === '{') { i++; return readGroup(); }
    if (s[i] === '\\') return readAtom();
    if (i >= s.length) throw new TexError('missing argument');
    return escapeHtml(s[i++]);
  }

  function rawGroup() {
    while (s[i] === ' ') i++;
    if (s[i] !== '{') { if (i >= s.length) throw new TexError('missing argument'); return s[i++]; }
    let depth = 0, out = '';
    for (; i < s.length; i++) {
      if (s[i] === '{') { if (depth++ > 0) out += '{'; continue; }
      if (s[i] === '}') { if (--depth === 0) { i++; return out; } out += '}'; continue; }
      out += s[i];
    }
    throw new TexError('unclosed raw group');
  }

  const needsParens = (html) => {
    const p = plain(html).trim();
    if (/^[√−]?[\p{L}\p{N}.′°]+$/u.test(p)) return false;
    // Already one bracketed group, like (x+1)? Not (2x+1)(x−1).
    if (p.startsWith('(') && p.endsWith(')')) {
      let depth = 0;
      for (let k = 0; k < p.length; k++) {
        if (p[k] === '(') depth++;
        else if (p[k] === ')' && --depth === 0 && k < p.length - 1) return true;
      }
      return false;
    }
    return true;
  };
  const wrap = (html) => (needsParens(html) ? `(${html})` : html);

  function spaceAfterWord() {
    let j = i; while (s[j] === ' ') j++;
    i = j;
    return /[\p{L}\p{N}\\]/u.test(s[j] || '') ? ' ' : '';
  }

  function readAtom() {
    const c = s[i];
    if (c === '\\') {
      i++;
      const m = /^[A-Za-z]+/.exec(s.slice(i));
      if (!m) {
        const n = s[i++];
        if (n === ',' || n === ';' || n === ':' || n === ' ') return ' ';
        if (n === '!') return '';
        if (n === '{' || n === '}' || n === '%' || n === '$' || n === '&' || n === '#' || n === '|') return escapeHtml(n === '|' ? '‖' : n);
        if (n === '(' || n === ')' || n === '[' || n === ']') return '';
        throw new TexError(`\\${n}`);
      }
      const name = m[0];
      const cmdStart = i - 1;
      i += name.length;
      if (SKIP.has(name)) {
        if (name === 'left' || name === 'right' || /^big/i.test(name)) {
          while (s[i] === ' ') i++;
          if (s[i] === '.') { i++; return ''; }
          if (s[i] === '\\') {
            const mm = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
            i += mm[0].length;
            const d = mm[1];
            if (d === '{' || d === '}') return d;
            if (d === '|') return '‖';
            if (SYM[d]) return escapeHtml(SYM[d]);
            throw new TexError(`\\left\\${d}`);
          }
          return escapeHtml(s[i++] || '');
        }
        return name.includes('quad') ? ' ' : '';
      }
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const a = readArg(); const b = readArg();
        const vulgar = VULGAR[`${plain(a)}/${plain(b)}`];
        if (vulgar) return vulgar;
        // Denominators stay bare only when they are one number, one letter, a root or dx.
        const pb = plain(b).trim();
        const bareDen = /^(\d+(\.\d+)?|\p{L}|√[\p{L}\p{N}]+|d\p{L}\d?|\p{L}\d)$/u.test(pb) && !/^\(.*\)$/.test(pb);
        const oneGroup = pb.startsWith('(') && pb.endsWith(')') && !needsParens(b);
        const f = `${wrap(a)}/${bareDen || oneGroup ? b : `(${b})`}`;
        // (4/3)πr and 2y(dy/dx), not 4/3πr and 2ydy/dx: bracket a fraction that is
        // written right next to something it multiplies.
        const touchesBefore = /[\p{L}\p{N})]$/u.test(s.slice(0, cmdStart));
        const after = /^\\([A-Za-z]+)/.exec(s.slice(i));
        const touchesAfter = /^[(\p{L}\p{N}]/u.test(s.slice(i))
          || (after && (FUNCS.has(after[1]) || ['pi', 'sqrt', 'frac', 'dfrac', 'tfrac', 'left', 'theta', 'alpha', 'lambda', 'mu', 'sigma', 'int'].includes(after[1]) || (after[1] in SYM && /\p{L}/u.test(SYM[after[1]]))));
        return touchesBefore || touchesAfter ? `(${f})` : f;
      }
      if (name === 'sqrt') {
        while (s[i] === ' ') i++;
        let root = '√';
        if (s[i] === '[') {
          const k = s.indexOf(']', i);
          const n = s.slice(i + 1, k).trim();
          if (n === '3') root = '∛'; else if (n === '4') root = '∜'; else throw new TexError('nth root');
          i = k + 1;
        }
        const a = readArg();
        return root + wrap(a);
      }
      if (TEXTY.has(name)) {
        const raw = rawGroup();
        return name.startsWith('text') || name === 'mbox' ? escapeHtml(raw) : texToHtml(raw);
      }
      if (name === 'mathbb') { const r = rawGroup().trim(); if (!BB[r]) throw new TexError('mathbb'); return BB[r]; }
      if (name === 'bar' || name === 'overline') {
        const r = plain(readArg()).trim();
        if (!/^\p{L}$/u.test(r)) throw new TexError('bar');
        return escapeHtml(r) + '\u0304';
      }
      if (name === 'hat') {
        const r = plain(readArg()).trim();
        if (!/^\p{L}$/u.test(r)) throw new TexError('hat');
        return escapeHtml(r) + '\u0302';
      }
      if (FUNCS.has(name)) return name + spaceAfterWord();
      if (name in SYM) {
        const v = SYM[name];
        if (name === 'circ' || name === 'degree') return v;
        return escapeHtml(v) + (/^[\p{L}]/u.test(v) ? '' : '');
      }
      throw new TexError(`\\${name}`);
    }
    if (c === '{') { i++; return readGroup(); }
    if (c === '}') throw new TexError('stray }');
    if (c === '^' || c === '_') {
      i++;
      while (s[i] === ' ') i++;
      if (c === '^' && /^\\circ\b/.test(s.slice(i))) { i += 5; return '°'; }
      if (c === '^' && /^\{\\circ\}/.test(s.slice(i))) { i += 7; return '°'; }
      const a = readArg();
      if (c === '^' && plain(a) === '′') return '′';
      return c === '^' ? `<sup>${a.trim()}</sup>` : `<sub>${a.trim()}</sub>`;
    }
    if (c === '$') { i++; return ''; }
    if (c === '&') throw new TexError('alignment &');
    if (c === '~') { i++; return ' '; }
    if (c === '-') {
      i++;
      const before = s.slice(0, i - 1);
      const after = s.slice(i);
      // A hyphen between words (free-response, p-value, x-axis); otherwise a minus sign.
      const hyphen = (/\p{L}{2,}$/u.test(before) && /^\p{L}{2,}/u.test(after))
        || (/(^|[^\p{L}\\])\p{L}(\\\)|\$|\})?$/u.test(before) && /^[a-z]{3,}/.test(after));
      return hyphen ? '-' : '−';
    }
    if (c === '\n' || c === '\t') { i++; return ' '; }
    i++;
    return escapeHtml(c);
  }

  let out = '';
  while (i < s.length) out += readAtom();
  out = out.replace(/ {2,}/g, ' ').replace(/ ([,.;:?!)])/g, '$1').replace(/\( /g, '(').trim();
  out = out.replace(/([\p{N})])(sin|cos|tan|sec|cosec|csc|cot|log|ln|exp)\b/gu, '$1 $2')
    .replace(/([=(,]) ?± /g, (_, c) => (c === '=' ? '= ±' : `${c}±`)).replace(/^± /, '±');
  if (/\\/.test(out)) throw new TexError('leftover backslash');
  return out;
}

const convert = (tex) => { try { return texToHtml(tex); } catch { return null; } };

// ------------------------------------------------------- JSON-LD reading

function* walk(o) {
  if (Array.isArray(o)) { for (const v of o) yield* walk(v); return; }
  if (o && typeof o === 'object') { yield o; for (const v of Object.values(o)) yield* walk(v); }
}

function quizQuestions(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    let data; try { data = JSON.parse(m[1]); } catch { continue; }
    for (const o of walk(data)) {
      if (o['@type'] !== 'Quiz') continue;
      for (const q of walk(o.hasPart || [])) {
        if (q['@type'] !== 'Question' || !q.acceptedAnswer || typeof q.text !== 'string') continue;
        const a = Array.isArray(q.acceptedAnswer) ? q.acceptedAnswer[0] : q.acceptedAnswer;
        if (!a || typeof a.text !== 'string') continue;
        out.push({
          name: q.name || '',
          type: q.eduQuestionType || '',
          q: q.text,
          a: a.text,
          expl: a.answerExplanation && typeof a.answerExplanation.text === 'string' ? a.answerExplanation.text : '',
        });
      }
    }
  }
  return out;
}

// The topic as the page names it: the last breadcrumb, e.g. "Mean, Median and Mode".
function topicName(html) {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    let data; try { data = JSON.parse(m[1]); } catch { continue; }
    for (const o of walk(data)) {
      if (o['@type'] !== 'BreadcrumbList' || !Array.isArray(o.itemListElement)) continue;
      const last = o.itemListElement[o.itemListElement.length - 1];
      const name = last && typeof last.name === 'string' ? squash(last.name.replace(/^Chapter \d+:\s*/, '')) : '';
      if (name && name.length <= 60 && !/[<>]/.test(name)) return name;
    }
  }
  return '';
}

// ------------------------------------------------- per-site extraction

// The JSON-LD text cannot show a table, graph or picture. Find the question on
// the page itself and skip it if its card has one.
function visibleBlockOk(html, qTex) {
  // Longest run of plain words (variables such as x are maths on the page, so they break a run).
  const runs = []; let run = [];
  for (const tok of qTex.split(/\s+/)) {
    if (/^(?:[A-Za-z][a-z']+|a)[,;:]?$/.test(tok)) run.push(tok);
    else { if (/^[A-Za-z][a-z']+[.?]$/.test(tok)) run.push(tok.slice(0, -1)); runs.push(run); run = []; }
  }
  runs.push(run);
  const segs = runs.filter((r) => r.length >= 3).map((r) => r.join(' ').replace(/[,;:]$/, '')).sort((x, y) => y.length - x.length);
  if (!segs.length) return false;
  const norm = (t) => squash(decodeEntities(t).replace(/[’‘]/g, "'"));
  const body = norm(html.replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<mjx-container[\s\S]*?<\/mjx-container>/g, ' § '));
  const k = body.indexOf(norm(segs[0]));
  if (k < 0) return false;
  const start = Math.max(body.lastIndexOf('<article', k), body.lastIndexOf('<h3', k), body.lastIndexOf('class="card', k), 0);
  const ends = ['</article>', '<h3', 'class="card"'].map((e) => body.indexOf(e, k)).filter((e) => e > 0);
  const end = Math.min(...ends, k + 4000);
  return !/<(table|img|svg|canvas|figure)\b/i.test(body.slice(start, end));
}

const NEEDS_MORE = /the same|previous|diagram|figure|shown|table|graph of|the graph|following|\bwhich\b|sketch|assertion|reason \(r\)|case study|below|above|\[\d+\]|\((a|b|i|ii)\)|\bpart\b|options?\b|calculator|GDC|hence/i;

function finalise(site, raw) {
  const q = convert(raw.q); const a = convert(raw.a); const m = convert(raw.m);
  if (!q || !a || !m) return null;
  const qt = plain(q), at = plain(a), mt = plain(m);
  if (qt.length < 20 || qt.length > 190) return null;
  if (at.length < 1 || at.length > 70) return null;
  if (mt.length < 8 || mt.length > 160) return null;
  // An answer should be the result, not a description of it ("evaluating ...").
  if (/^[a-z]{2,}\b/.test(at)) return null;
  if (NEEDS_MORE.test(qt)) return null;
  if (/undefined|null|NaN|\[object/.test(qt + at + mt)) return null;
  return { q, a: a.replace(/^− /, '−'), m };
}

const SITES = [
  {
    key: 'ib', course: 'IB', sitemap: 'https://ibmathrevision.com/sitemap.xml',
    match: /^https:\/\/ibmathrevision\.com\/(slaa|slai|hlaa|hlai)\/([a-z0-9-]+)-questions$/,
    label: (m, t) => `IB Maths ${{ slaa: 'AA SL', slai: 'AI SL', hlaa: 'AA HL', hlai: 'AI HL' }[m[1]]} · ${t || titleCase(m[2])}`,
    // Worked examples: numbered steps, one bold final answer in the last step.
    extract: (html) => quizQuestions(html).map((x) => {
      const text = x.a.trim();
      if (!/^1\.\s/.test(text)) return null;
      // Split on " 2. ", " 3. " ... in order, so "= 36. " is not taken for a step number.
      const steps = [];
      let from = 3;
      for (let n = 2; ; n++) {
        const k = text.indexOf(` ${n}. `, from);
        if (k < 0) { steps.push(text.slice(from).trim()); break; }
        steps.push(text.slice(from, k).trim());
        from = k + String(n).length + 3;
      }
      if (steps.length < 2 || steps.length > 5) return null;
      const bold = [...x.a.matchAll(/\\mathbf\{/g)];
      const last = steps[steps.length - 1];
      if (bold.length !== 1 || !/\\mathbf\{/.test(last)) return null;
      const ans = /\\mathbf\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(last);
      if (!ans) return null;
      const tidy = (t) => t.replace(/\s+:/g, ':').replace(/\.$/, '');
      const meth = steps.map((t) => tidy(t.replace(/\\mathbf\{((?:[^{}]|\{[^{}]*\})*)\}/, '$1')));
      return { q: x.q, a: ans[1], m: meth.join('. ') + '.' };
    }),
  },
  {
    key: 'alevel', course: 'A Level', sitemap: 'https://alevelmathrevision.com/sitemap.xml',
    match: /^https:\/\/alevelmathrevision\.com\/alevel-frontend\/units\/([a-z0-9]+)\/([a-z0-9-]+)-questions$/,
    label: (m, t) => `A Level · IAL ${m[1].toUpperCase()} · ${t || titleCase(m[2])}`,
    // Mark scheme "M1 for <method>. [M1 for <method>.] A1 for <answer>." The method
    // marks become the method line; the final A1 is the answer.
    extract: (html) => quizQuestions(html).map((x) => {
      const segs = x.a.trim().replace(/\.\s*$/, '').split(/\.\s+(?=[MAB]\d for )/);
      if (segs.length < 2 || segs.length > 3) return null;
      const marks = segs.map((t) => /^([MAB])\d for (.+)$/s.exec(t));
      if (marks.some((m) => !m)) return null;
      const last = marks[marks.length - 1];
      if (last[1] !== 'A' || marks.slice(0, -1).some((m) => m[1] !== 'M')) return null;
      let ans = last[2].replace(/^(calculating|finding|evaluating|obtaining|reaching|giving|getting|stating|deducing|simplifying to|solving to get|the final (correct )?(answer|expression)|the correct (answer|expression)|a correct (answer|expression))\s*:?\s+/i, '');
      const imp = ans.lastIndexOf('\\implies');
      if (imp >= 0) ans = ans.slice(imp + 8).trim();
      if (/\b(or|oe|cao|accept|awrt|ft|giving|e\.g|correct\w*|expression)\b/i.test(ans) || /^[a-z]{3,}\b/.test(ans)) return null;
      const meth = marks.slice(0, -1).map((m) => m[2].charAt(0).toUpperCase() + m[2].slice(1)).join('. ') + '.';
      return { q: x.q, a: ans, m: meth };
    }),
  },
  {
    key: 'igcse', course: 'IGCSE', sitemap: 'https://igcsemathrevision.com/sitemap.xml',
    match: /^https:\/\/igcsemathrevision\.com\/igcse-frontend\/(4ma1|0580)\/([a-z0-9-]+)-questions$/,
    label: (m, t) => `IGCSE ${m[1] === '4ma1' ? 'Edexcel 4MA1' : 'Cambridge 0580'} · ${t || titleCase(m[2])}`,
    // Worked examples: "<steps>. Answer: <answer>".
    extract: (html) => quizQuestions(html).map((x) => {
      if (!/worked example/i.test(x.name) && x.name) return null;
      const k = x.a.lastIndexOf('Answer:');
      if (k <= 0) return null;
      const meth = x.a.slice(0, k).trim();
      if (/\b[MAB]\d\b/.test(meth)) return null;
      return { q: x.q, a: x.a.slice(k + 7).trim().replace(/\.$/, ''), m: meth };
    }),
  },
  {
    key: 'cbse', course: 'CBSE', sitemap: 'https://cbsemathrevision.com/sitemap.xml',
    match: /^https:\/\/cbsemathrevision\.com\/class-(10|12)\/mcq-questions\/([a-z0-9-]+)$/,
    label: (m, t) => `CBSE Class ${m[1]} · ${t || titleCase(m[2])}`,
    // MCQ cards: prompt, "Answer: (x) <value>" and a one-line "Why:".
    extract: (html) => {
      const h = html.replace(/<mjx-container[^>]*?data-tex="([^"]*)"[^>]*>[\s\S]*?<\/mjx-container>/g,
        (_, t) => `⟦${decodeEntities(t)}⟧`);
      const out = [];
      for (const card of h.split(/<article class="question-card cb-mcq"/).slice(1)) {
        const pr = /<div class="card-prompt">([\s\S]*?)<\/div>/.exec(card);
        const an = /<div class="cb-sol__ans"><b>Answer:\s*\([a-d]\)<\/b>([\s\S]*?)<\/div>/.exec(card);
        const why = /<p class="cb-sol__tip"><b>Why:<\/b>([\s\S]*?)<\/p>/.exec(card);
        if (!pr || !an || !why) { out.push(null); continue; }
        if (/<(table|img|svg|canvas|figure)\b/i.test(card.split('cb-sol')[0])) { out.push(null); continue; }
        // Back to TeX-ish text: maths stays as TeX, prose is escaped for the converter.
        const toTex = (frag) => squash(decodeEntities(frag
          .replace(/<sup>([\s\S]*?)<\/sup>/g, '⟦^{$1}⟧').replace(/<sub>([\s\S]*?)<\/sub>/g, '⟦_{$1}⟧')
          .replace(/<[^>]+>/g, ' ')))
          .split(/⟦|⟧/).map((part, idx) => (idx % 2 ? part.replace(/^\\\(|\\\)$/g, '') : `\\text{${part.replace(/[{}\\]/g, '')}}`)).join('');
        out.push({ q: toTex(pr[1]), a: toTex(an[1]), m: toTex(why[1]), checked: true });
      }
      return out;
    },
  },
  {
    key: 'ap', course: 'AP', sitemap: 'https://apmathrevision.com/sitemap.xml',
    match: /^https:\/\/apmathrevision\.com\/question-bank\/(precalculus|calculus-ab|calculus-bc|statistics)\/([a-z0-9-]+)$/,
    label: (m, t) => `AP ${{ precalculus: 'Precalculus', 'calculus-ab': 'Calculus AB', 'calculus-bc': 'Calculus BC', statistics: 'Statistics' }[m[1]]} · ${t || titleCase(m[2])}`,
    // Quiz JSON-LD: accepted answer plus its explanation. Notes on the wrong
    // options (in brackets at the end) are dropped, since the options are not shown.
    extract: (html) => quizQuestions(html).map((x) => {
      if (!x.expl) return null;
      let e = x.expl.trim();
      if (e.endsWith(')')) {
        let depth = 0, k = e.length - 1;
        for (; k >= 0; k--) { if (e[k] === ')') depth++; else if (e[k] === '(' && --depth === 0) break; }
        if (k > 0 && /[.!?]\s*$/.test(e.slice(0, k))) e = e.slice(0, k).trim();
      }
      if (!e) return null;
      if (!/[.]$/.test(e)) e += '.';
      return { q: x.q, a: x.a, m: e };
    }),
  },
];

// ---------------------------------------------------------- rendering

function render(site, t) {
  const sep = t.url.includes('?') ? '&amp;' : '?';
  return [
    `<article class="tz" data-testid="qteaser-${site.key}">`,
    `  <p class="tz-meta">${escapeHtml(t.label)}</p>`,
    `  <p class="tz-q">${t.q}</p>`,
    `  <details class="tz-a"><summary>Show answer</summary><p><strong>Answer:</strong> ${t.a}</p><p class="tz-m">${t.m}</p></details>`,
    `  <a class="tz-more" href="${t.url}${sep}${UTM.replace('&', '&amp;')}" data-testid="qteaser-link-${site.key}">More ${site.course} questions like this <span aria-hidden="true">→</span></a>`,
    `</article>`,
  ].join('\n');
}

async function pick(site, seed) {
  const urls = (await sitemapUrls(site.sitemap)).filter((u) => site.match.test(u));
  const uniq = [...new Set(urls)].sort();
  if (!uniq.length) throw new Error('no source pages in sitemap');
  const start = hash(`${seed}:${site.key}`) % uniq.length;
  for (let n = 0; n < Math.min(MAX_PAGES_PER_SITE, uniq.length); n++) {
    const url = uniq[(start + n * 7) % uniq.length];
    let html;
    try { html = await get(url); } catch (e) { console.warn(`  skip ${url}: ${e.message}`); continue; }
    const items = site.extract(html).filter(Boolean)
      .filter((r) => r.checked || visibleBlockOk(html, r.q))
      .map((r) => finalise(site, r)).filter(Boolean);
    if (!items.length) continue;
    const it = items[hash(`${seed}:${url}`) % items.length];
    return { ...it, url, label: site.label(site.match.exec(url), topicName(html)) };
  }
  throw new Error(`no usable question in ${MAX_PAGES_PER_SITE} pages`);
}

async function main() {
  const when = process.env.TEASER_DATE ? new Date(`${process.env.TEASER_DATE}T12:00:00Z`) : new Date();
  const seed = isoWeek(when);
  console.log(`teaser week ${seed}`);
  let html = readFileSync(INDEX, 'utf8');
  const before = html;
  let failures = 0;
  for (const site of SITES) {
    const re = new RegExp(`(<!-- qteaser:${site.key} -->)[\\s\\S]*?(<!-- /qteaser:${site.key} -->)`);
    if (!re.test(html)) { console.error(`  ${site.key}: markers missing in index.html`); failures++; continue; }
    try {
      const t = await pick(site, seed);
      console.log(`  ${site.key}: ${t.url}\n    Q: ${plain(t.q)}\n    A: ${plain(t.a)}\n    M: ${plain(t.m)}`);
      html = html.replace(re, (_, a, b) => `${a}\n${render(site, t)}\n${b}`);
    } catch (e) {
      console.warn(`  ${site.key}: kept the current teaser (${e.message})`);
      failures++;
    }
  }
  if (html !== before && !DRY) {
    writeFileSync(INDEX, html);
    // Keep sitemap <lastmod> for / in step with index.html.
    const today = new Date().toISOString().slice(0, 10);
    const sm = readFileSync(SITEMAP, 'utf8')
      .replace(/(<loc>https:\/\/mathrevision\.co\.uk\/<\/loc><lastmod>)[^<]*(<\/lastmod>)/, `$1${today}$2`);
    writeFileSync(SITEMAP, sm);
    console.log('index.html and sitemap.xml updated');
  } else {
    console.log(DRY ? 'dry run: nothing written' : 'no change');
  }
  if (failures === SITES.length) process.exitCode = 1;
}

// --audit=SITE: read every source page of one site and list every question
// that would pass, so the filters and the maths converter can be checked by eye.
async function audit(key) {
  const site = SITES.find((x) => x.key === key);
  const urls = [...new Set((await sitemapUrls(site.sitemap)).filter((u) => site.match.test(u)))].sort();
  let total = 0;
  for (const url of urls) {
    let html; try { html = await get(url); } catch (e) { console.log(`ERR ${url} ${e.message}`); continue; }
    const shaped = site.extract(html).filter(Boolean);
    const shown = shaped.filter((r) => r.checked || visibleBlockOk(html, r.q));
    const ok = shown.map((r) => finalise(site, r)).filter(Boolean);
    total += ok.length;
    console.log(`${ok.length}/${shown.length}/${shaped.length}  ${url}`);
    for (const t of ok) console.log(`    Q: ${t.q}\n    A: ${t.a}\n    M: ${t.m}`);
  }
  console.log(`${total} usable questions on ${urls.length} pages`);
}

export { texToHtml };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const auditArg = process.argv.find((a) => a.startsWith('--audit='));
  if (auditArg) audit(auditArg.slice(8)); else main();
}
