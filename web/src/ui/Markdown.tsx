import { marked, type Token, type Tokens } from 'marked';
import { Fragment, type ReactNode } from 'react';

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00A0', mdash: '—', ndash: '–', laquo: '«', raquo: '»', '#39': "'",
};
const decode = (text: string): string => text.replace(/&(#39|[a-z]+);/g, (whole, name: string) => ENTITIES[name] ?? whole);

export const isSafeUrl = (url: string): boolean => /^(https?:\/\/|#)/i.test(url);

const inline = (tokens: Token[] | undefined): ReactNode => tokens?.map(renderToken);

function renderList(token: Tokens.List): ReactNode {
  const items = token.items.map((item, index) => <li key={index}>{inline(item.tokens)}</li>);
  if (token.items.some((item) => item.task)) return <ul className="checklist">{items}</ul>;
  return token.ordered ? <ol start={token.start === '' ? 1 : token.start}>{items}</ol> : <ul>{items}</ul>;
}

function renderTable(token: Tokens.Table): ReactNode {
  return (
    <div className="table-scroll" tabIndex={0} role="group" aria-label="Таблица">
      <table>
        <thead><tr>{token.header.map((cell, index) => <th key={index} scope="col">{inline(cell.tokens)}</th>)}</tr></thead>
        <tbody>
          {token.rows.map((row, index) => (
            <tr key={index}>{row.map((cell, column) => <td key={column}>{inline(cell.tokens)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderHeading(token: Tokens.Heading): ReactNode {
  // h1 на странице один, это название урока.
  if (token.depth <= 2) return <h2>{inline(token.tokens)}</h2>;
  return token.depth === 3 ? <h3>{inline(token.tokens)}</h3> : <h4>{inline(token.tokens)}</h4>;
}

function renderLink(token: Tokens.Link): ReactNode {
  if (!isSafeUrl(token.href)) return inline(token.tokens);
  if (token.href.startsWith('#')) return <a href={token.href}>{inline(token.tokens)}</a>;
  return <a href={token.href} target="_blank" rel="noopener noreferrer">{inline(token.tokens)}</a>;
}

function renderContent(token: Token): ReactNode {
  switch (token.type) {
    case 'space':
    case 'def':
    case 'checkbox':
      return null;
    case 'heading':
      return renderHeading(token as Tokens.Heading);
    case 'paragraph':
      return <p>{inline(token.tokens)}</p>;
    case 'text':
      return token.tokens ? inline(token.tokens) : decode(token.text);
    case 'strong':
      return <strong>{inline(token.tokens)}</strong>;
    case 'em':
      return <em>{inline(token.tokens)}</em>;
    case 'del':
      return <del>{inline(token.tokens)}</del>;
    case 'br':
      return <br />;
    case 'hr':
      return <hr />;
    case 'codespan':
      return <code>{token.text}</code>;
    case 'code':
      return <pre tabIndex={0}><code>{token.text}</code></pre>;
    case 'blockquote':
      return <blockquote>{inline(token.tokens)}</blockquote>;
    case 'list':
      return renderList(token as Tokens.List);
    case 'table':
      return renderTable(token as Tokens.Table);
    case 'link':
      return renderLink(token as Tokens.Link);
    case 'image':
      // Картинок у первой версии нет: показываем подпись, а не битую ссылку.
      return token.text ? <em>{token.text}</em> : null;
    case 'html':
      // HTML из файла никогда не исполняется: комментарии прячем, остальное видно как текст.
      return token.text.startsWith('<!--') ? null : token.text;
    default:
      return 'text' in token ? String(token.text) : null;
  }
}

function renderToken(token: Token, index: number): ReactNode {
  return <Fragment key={index}>{renderContent(token)}</Fragment>;
}

const isHeading = (token: Token | undefined): boolean => token?.type === 'heading';

/** Делит урок на разделы по заголовкам, чтобы раздел об ошибке выделить целиком. */
function splitSections(tokens: Token[]): Token[][] {
  const sections: Token[][] = [];
  for (const token of tokens) {
    const current = sections.at(-1);
    if (!current || (isHeading(token) && (token as Tokens.Heading).depth <= 2)) sections.push([token]);
    else current.push(token);
  }
  return sections;
}

const isMistakeSection = ([first]: Token[]): boolean =>
  isHeading(first) && /^типичн\S* ошибк/i.test((first as Tokens.Heading).text);

export function Markdown({ source }: { source: string }) {
  return splitSections(marked.lexer(source)).map((tokens, index) => (
    <section key={index} className={isMistakeSection(tokens) ? 'warning' : undefined}>{tokens.map(renderToken)}</section>
  ));
}
