/*
 * wikitext.js — small helpers for reading Wikipedia's wikitext (used by
 * build-bonus.js). Rough, but enough for infoboxes, track listings and
 * member lists.
 */

// Strip markup from a bit of wikitext: links, templates, refs, quotes, HTML.
function plain(text) {
  let s = String(text || '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\{\{\s*(?:nowrap|nobr|small|lang\|[a-z-]+|transl\|[a-z-]+|abbr)\s*\|([^{}|]*)(?:\|[^{}]*)?\}\}/gi, '$1');
    s = s.replace(/\{\{[^{}]*\}\}/g, '');
  }
  s = s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  s = s.replace(/\[https?:[^\s\]]+\s*([^\]]*)\]/g, '$1');
  s = s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '');
  s = s.replace(/'''?/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return s.replace(/\s+/g, ' ').trim();
}

// Wikilinks in a bit of wikitext: [{ target, label }]
function links(text) {
  return [...String(text || '').matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)]
    .map((m) => ({ target: m[1].trim().replace(/_/g, ' '), label: (m[2] || m[1]).trim() }));
}

// The body of the first {{name ...}} template (balanced braces), or null.
function templateAt(text, start) {
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; } else if (text[i] === '}' && text[i + 1] === '}') {
      depth--; i++;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}
function templates(text, nameRe) {
  const out = [];
  const re = new RegExp(`\\{\\{\\s*(?:${nameRe.source})\\s*[|\\n}]`, 'gi');
  let m;
  while ((m = re.exec(text))) {
    const body = templateAt(text, m.index);
    if (body) { out.push({ at: m.index, body }); re.lastIndex = m.index + body.length; }
  }
  return out;
}

// A template's named parameters (top level only).
function params(body) {
  const inner = body.replace(/^\{\{[^|}]*\|?/, '').replace(/\}\}$/, '');
  const parts = [];
  let depth = 0; let cur = '';
  for (let i = 0; i < inner.length; i++) {
    const two = inner.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue; }
    if (inner[i] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += inner[i];
  }
  parts.push(cur);
  const out = {};
  for (const p of parts) {
    const eq = p.indexOf('=');
    if (eq > 0) out[p.slice(0, eq).trim().toLowerCase().replace(/\s+/g, '_')] = p.slice(eq + 1).trim();
  }
  return out;
}

function infobox(text) {
  const t = templates(text || '', /infobox[^|}\n]*/)[0];
  return t ? params(t.body) : {};
}

// Sections: [{ title, level, text }]
function sections(text) {
  const out = [{ title: '', level: 1, text: '' }];
  for (const line of String(text || '').split('\n')) {
    const h = line.match(/^(={2,6})\s*(.*?)\s*\1\s*$/);
    if (h) out.push({ title: plain(h[2]), level: h[1].length, text: '' });
    else out[out.length - 1].text += `${line}\n`;
  }
  return out;
}
// A section and its subsections.
function sectionWithSubs(text, titleRe) {
  const secs = sections(text);
  const i = secs.findIndex((s) => titleRe.test(s.title));
  if (i < 0) return null;
  let body = secs[i].text;
  for (let k = i + 1; k < secs.length && secs[k].level > secs[i].level; k++) body += `=${secs[k].title}=\n${secs[k].text}`;
  return body;
}

module.exports = { plain, links, templates, params, infobox, sections, sectionWithSubs };
