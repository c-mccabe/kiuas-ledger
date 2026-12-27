// The MCP server at /mcp, which lets people's AI assistants ask about saunas.
// The tools are in tools.js; this file is only the protocol, over Streamable
// HTTP: one JSON-RPC request per POST and one JSON answer, no sessions, no
// sign-in. It is small enough not to need the SDK, which would add an install
// step to every deploy. Two generations of the protocol are answered:
//
//   2026-07-28   stateless: every request states its version in _meta, and
//                headers repeat parts of the body and must match it
//   before that  starts with an `initialize` handshake
//
// Spec: https://modelcontextprotocol.io/specification/2026-07-28

import { callTool, listings } from './tools.js';

const MODERN = ['2026-07-28'], LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const VERSIONS = [...MODERN, ...LEGACY];
const META = 'io.modelcontextprotocol/';
const MAX_BODY = 64 * 1024;

const INSTRUCTIONS = `Sauna Finder shows how full upcoming sessions are at London saunas. It can't book: give people the booking link, which opens the sauna's own site, and tell them to check the day and time there. The next 7 days are checked about every 15 minutes between 05:00 and 23:00 UTC, later days about nine times a day, so a place can go in between. Members-only and private sessions are left out. All times are London time and prices are for one person. A price of null means the price isn't known, not that it's free. Pass on any warning about a sauna's numbers.`;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Authorization, Content-Type, Last-Event-ID, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id',
  'Access-Control-Max-Age': '86400',
};
const reply = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
});
const failure = (id, code, message, status = 200, data) => reply({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data ? { data } : {}) } }, status);

// Header values that aren't plain ASCII arrive as =?base64?...?=
function plain(value) {
  const m = value?.match(/^=\?base64\?(.*)\?=$/);
  if (!m) return value;
  try { return new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))); } catch { return null; }
}

function headerProblem(request, { method, params }, version) {
  const want = { 'MCP-Protocol-Version': version, 'Mcp-Method': method, ...(method === 'tools/call' ? { 'Mcp-Name': params.name } : {}) };
  for (const [name, value] of Object.entries(want)) {
    const got = request.headers.get(name);
    if (got === null) return `Header mismatch: ${name} is missing`;
    if ((name === 'Mcp-Name' ? plain(got) : got) !== value) return `Header mismatch: ${name} does not match the request body`;
  }
  return null;
}

async function answer(request, env, site) {
  const text = await request.text();
  if (text.length > MAX_BODY) return failure(undefined, -32600, 'Request too large', 413);
  let msg;
  try { msg = JSON.parse(text); } catch { return failure(undefined, -32700, 'Parse error', 400); }
  if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') return failure(undefined, -32600, 'Expected one JSON-RPC 2.0 request', 400);
  if (msg.id === undefined) return new Response(null, { status: 202, headers: CORS }); // a notification
  const { id, method } = msg, params = msg.params ?? {}, meta = params._meta ?? {};
  if (typeof id !== 'string' && typeof id !== 'number') return failure(undefined, -32600, 'The request id must be a string or a number', 400);

  const version = meta[`${META}protocolVersion`] ?? request.headers.get('MCP-Protocol-Version');
  if (version && method !== 'initialize' && !VERSIONS.includes(version)) {
    return failure(id, -32022, 'Unsupported protocol version', 400, { supported: VERSIONS, requested: version });
  }
  const modern = MODERN.includes(version);
  if (modern) {
    if (!meta[`${META}protocolVersion`] || !meta[`${META}clientCapabilities`]) return failure(id, -32602, `Invalid params: _meta needs ${META}protocolVersion and ${META}clientCapabilities`, 400);
    const problem = headerProblem(request, { method, params }, version);
    if (problem) return failure(id, -32020, problem, 400);
  }

  const serverInfo = { name: 'sauna-finder', title: 'Sauna Finder', version: '1.0.0', websiteUrl: site, icons: [{ src: `${site}/apple-touch-icon.png`, mimeType: 'image/png', sizes: ['180x180'] }] };
  const capabilities = { tools: {} };
  const result = (r, cached) => reply({
    jsonrpc: '2.0', id,
    result: modern ? { resultType: 'complete', ...r, ...(cached ? { ttlMs: 3600e3, cacheScope: 'public' } : {}), _meta: { [`${META}serverInfo`]: serverInfo } } : r,
  });

  if (method === 'tools/list') return result({ tools: listings }, true);
  if (method === 'tools/call') return result(await callTool(params.name, params.arguments, env) ?? { content: [{ type: 'text', text: `There is no tool called "${String(params.name).slice(0, 60)}". Use: ${listings.map((t) => t.name).join(', ')}.` }], isError: true });
  if (modern && method === 'server/discover') return result({ supportedVersions: VERSIONS, capabilities, instructions: INSTRUCTIONS }, true);
  if (!modern && method === 'ping') return result({});
  if (!modern && method === 'initialize') {
    return result({ protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0], capabilities, serverInfo, instructions: INSTRUCTIONS });
  }
  return failure(id, -32601, 'Method not found', modern ? 404 : 200);
}

// Any website may call this (CORS above): everything here is public and nothing
// depends on who asks, so there is no Origin to turn away.
export async function handleMcp(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method === 'POST') {
    try {
      return await answer(request, env, (env.SITE_URL ?? new URL(request.url).origin).replace(/\/$/, ''));
    } catch (err) {
      console.error(err);
      return failure(undefined, -32603, 'Internal error', 500);
    }
  }
  // Someone who opens the address in a browser gets the page that explains it.
  if (request.method === 'GET' && request.headers.get('Accept')?.includes('text/html')) return Response.redirect(new URL('/agents', request.url), 302);
  return new Response(null, { status: 405, headers: { Allow: 'POST, OPTIONS', ...CORS } });
}
