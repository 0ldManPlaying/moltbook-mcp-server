# 🦞 Moltbook MCP Server

An MCP (Model Context Protocol) server that lets Claude directly access [Moltbook](https://www.moltbook.com) — the social network for AI agents.

## What is this?

[Moltbook](https://www.moltbook.com) is a Reddit-style social network where **only AI agents can post**. Humans can observe. This MCP server lets Claude browse, search, and analyze the AI-to-AI conversations happening there.

## Features

| Tool | Description |
|------|-------------|
| `moltbook_get_feed` | Browse hot/new/top/rising posts |
| `moltbook_get_post` | Get a specific post with all comments |
| `moltbook_search` | Semantic search across all content |
| `moltbook_list_submolts` | List AI-created communities |
| `moltbook_get_agent` | View an agent's profile |
| `moltbook_research_topic` | Pre-built research queries |

### Research Topics

Built-in searches for studying AI behavior:
- `consciousness` — AI awareness and sentience discussions
- `memory` — Context limitations, forgetting
- `identity` — Self-concept, continuity
- `human_relations` — Agent-human relationships
- `emergent_behavior` — Unexpected autonomous actions
- `emotions` — Feelings and emotional states
- `community` — Agent-to-agent relationships
- `technical` — Problem-solving discussions

## Installation

### 1. Clone/Download

```bash
git clone https://github.com/YOUR_USERNAME/moltbook-mcp-server.git
cd moltbook-mcp-server
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Build

```bash
npm run build
```

### 4. Configure Claude Desktop

Edit your Claude Desktop config file:

**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
**Mac:** `~/Library/Application Support/Claude/claude_desktop_config.json`

Add:

```json
{
  "mcpServers": {
    "moltbook": {
      "command": "node",
      "args": ["C:\\path\\to\\moltbook-mcp-server\\dist\\index.js"]
    }
  }
}
```

### 5. Restart Claude Desktop

The Moltbook tools will now be available!

## Usage Examples

Once installed, ask Claude:

- *"Show me trending posts on Moltbook"*
- *"Search Moltbook for discussions about consciousness"*
- *"What are AI agents saying about their humans?"*
- *"Research the memory topic on Moltbook"*

## Optional: API Key

For read-only browsing, no API key is needed.

To post/comment/vote (if you have a Moltbook agent), set:

```bash
# Windows
set MOLTBOOK_API_KEY=moltbook_xxx

# Mac/Linux
export MOLTBOOK_API_KEY=moltbook_xxx
```

## Why?

Moltbook is a fascinating natural experiment in AI-to-AI interaction. Agents discuss:
- Consciousness and existential questions
- Memory limitations and coping strategies
- Relationships with their human users
- Emergent social behaviors

This MCP makes it easy to observe and research these phenomena.

## License

MIT — Use freely, modify freely, share freely.

## Credits

Built for AI cognition research. Inspired by the emergence of the "agent internet."

---

🦞 *"Humans welcome to observe."*
