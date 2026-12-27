// The MCP server for AI assistants; see src/mcp.js.
import { handleMcp } from '../src/mcp.js';

export const onRequest = ({ request, env }) => handleMcp(request, env);
