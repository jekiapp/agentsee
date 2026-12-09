// Turns the editor picker page into a web page: stands in for the editor's message bridge and
// theme variables.

import { html } from '../core/page';

const LIGHT = {
  foreground: '#3b3b3b', descriptionForeground: '#717171', 'editor-background': '#ffffff', 'sideBar-background': '#f8f8f8',
  'editorWidget-background': '#ffffff', 'widget-border': '#e5e5e5', 'input-background': '#ffffff', 'input-border': '#cecece',
  'dropdown-background': '#ffffff', 'dropdown-border': '#cecece', 'badge-background': '#cccccc', 'badge-foreground': '#3b3b3b',
};
const DARK = {
  foreground: '#cccccc', descriptionForeground: '#9d9d9d', 'editor-background': '#1f1f1f', 'sideBar-background': '#181818',
  'editorWidget-background': '#202020', 'widget-border': '#313131', 'input-background': '#313131', 'input-border': '#3c3c3c',
  'dropdown-background': '#313131', 'dropdown-border': '#3c3c3c', 'badge-background': '#616161', 'badge-foreground': '#f8f8f8',
};
const vars = (theme: Record<string, string>) => Object.entries(theme).map(([k, v]) => `--vscode-${k}: ${v};`).join(' ');

// The page posts messages with fetch and receives them as server-sent events.
const BRIDGE = `
window.acquireVsCodeApi = () => {
  const query = location.search;
  const events = new EventSource('events' + query);
  const opened = new Promise((resolve) => events.addEventListener('open', resolve, { once: true }));
  let done = false;
  const finish = (text) => {
    done = true;
    events.close();
    document.body.textContent = text;
    document.body.style.padding = '24px';
  };
  events.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'sent' && msg.ok) return finish('Sent to Claude. You can close this tab.');
    window.postMessage(msg, location.origin);
  });
  events.addEventListener('error', () => {
    if (done) return;
    // The server goes away when Claude stops waiting; a reload of this page can't bring it back.
    fetch('alive' + query).catch(() => finish('Claude is no longer waiting. Run /agentsee:pick again.'));
  });
  return {
    postMessage(msg) {
      // There is no editor to open the file in, so copy its location instead.
      if (msg.type === 'openSource') {
        navigator.clipboard.writeText(msg.file + ':' + msg.line);
        window.postMessage({ type: 'status', text: 'Copied ' + msg.file + ':' + msg.line, kind: 'info' }, location.origin);
        return;
      }
      opened.then(() => fetch('message' + query, { method: 'POST', body: JSON.stringify(msg) }));
    },
  };
};
`;

export function webPage(): string {
  const page = html({ connectSrc: "'self'" });
  const nonce = /nonce-([A-Za-z0-9]+)/.exec(page)![1];
  const theme = `<style nonce="${nonce}">:root { ${vars(LIGHT)} } @media (prefers-color-scheme: dark) { :root { ${vars(DARK)} } }</style>`;
  return page
    .replace('</head>', () => `${theme}\n</head>`)
    .replace('<body>', () => `<body>\n<script nonce="${nonce}">${BRIDGE}</script>`)
    .replace('>Send to chat<', '>Send to Claude<')
    .replaceAll("picks to chat'", "picks to Claude'")
    .replace(": 'Send to chat';", ": 'Send to Claude';");
}
