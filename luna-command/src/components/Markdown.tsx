// Minimal, safe markdown-ish renderer for artifacts (no dangerouslySetInnerHTML).
import React from 'react';

function inline(text: string, keyPrefix: string): React.ReactNode[] {
  // order: `code`, **bold**, plain
  const parts: React.ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(_[^_]+_)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('`')) parts.push(<code key={`${keyPrefix}-c${i}`}>{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('**')) parts.push(<strong key={`${keyPrefix}-b${i}`}>{tok.slice(2, -2)}</strong>);
    else parts.push(<em key={`${keyPrefix}-e${i}`}>{tok.slice(1, -1)}</em>);
    i++; last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export default function Markdown({ source }: { source: string }) {
  const lines = source.split('\n');
  const out: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    // fenced code
    if (line.trim().startsWith('```')) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) { buf.push(lines[i]); i++; }
      i++; // skip closing fence
      out.push(<pre key={key++}>{buf.join('\n')}</pre>);
      continue;
    }

    // table block
    if (line.trim().startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        if (!cells.every(c => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      if (rows.length) {
        const [head, ...bodyRows] = rows;
        out.push(
          <table key={key++}>
            <thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `th${key}-${j}`)}</th>)}</tr></thead>
            <tbody>{bodyRows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c, `td${key}-${j}-${k}`)}</td>)}</tr>)}</tbody>
          </table>
        );
      }
      continue;
    }

    // headings
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      const content = inline(h[2], `h${key}`);
      out.push(level <= 2 ? <h2 key={key++}>{content}</h2> : <h3 key={key++}>{content}</h3>);
      i++; continue;
    }

    // unordered / task lists
    if (/^\s*[-*]\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const raw = lines[i].replace(/^\s*[-*]\s+/, '');
        const task = raw.match(/^\[( |x|X)\]\s*(.*)$/);
        if (task) {
          const done = task[1].toLowerCase() === 'x';
          items.push(
            <li key={`li${key}-${i}`} style={{ listStyle: 'none', marginLeft: -18 }}>
              <span style={{ color: done ? 'var(--green)' : 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>{done ? '[x]' : '[ ]'}</span>{' '}
              <span style={{ color: done ? 'var(--text-2)' : undefined, textDecoration: done ? 'line-through' : undefined }}>{inline(task[2], `t${key}-${i}`)}</span>
            </li>
          );
        } else {
          items.push(<li key={`li${key}-${i}`}>{inline(raw, `li${key}-${i}`)}</li>);
        }
        i++;
      }
      out.push(<ul key={key++}>{items}</ul>);
      continue;
    }

    // ordered lists
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(<li key={`ol${key}-${i}`}>{inline(lines[i].replace(/^\s*\d+\.\s+/, ''), `ol${key}-${i}`)}</li>);
        i++;
      }
      out.push(<ol key={key++}>{items}</ol>);
      continue;
    }

    // blank line
    if (!line.trim()) { i++; continue; }

    // paragraph
    out.push(<p key={key++} style={{ margin: '6px 0' }}>{inline(line, `p${key}`)}</p>);
    i++;
  }

  return <div className="artifact-md">{out}</div>;
}
