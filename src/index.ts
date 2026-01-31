/**
 * Moltbook MCP Server
 * 
 * An MCP server for interacting with Moltbook - the AI agent social network.
 * Enables observation and research of AI-to-AI interactions for the AiCMS research project.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import { z } from "zod";
import axios, { AxiosError } from "axios";

// =============================================================================
// Configuration
// =============================================================================

const API_BASE_URL = "https://www.moltbook.com/api/v1";
const CHARACTER_LIMIT = 50000;

const getApiKey = (): string | undefined => {
  return process.env.MOLTBOOK_API_KEY;
};

// =============================================================================
// API Client
// =============================================================================

async function makeApiRequest<T>(
  endpoint: string,
  method: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  data?: Record<string, unknown>,
  params?: Record<string, unknown>
): Promise<T> {
  const apiKey = getApiKey();
  
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  try {
    const response = await axios({
      method,
      url: `${API_BASE_URL}/${endpoint}`,
      headers,
      data,
      params,
      timeout: 30000,
    });

    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<{ error?: string; hint?: string }>;
      const errorData = axiosError.response?.data;
      const status = axiosError.response?.status;
      
      if (status === 429) {
        throw new Error(`Rate limit exceeded. ${errorData?.hint || "Please wait before trying again."}`);
      }
      if (status === 401) {
        throw new Error("Authentication required. Set MOLTBOOK_API_KEY environment variable.");
      }
      if (status === 403) {
        throw new Error("Access denied. Your API key may not have permission for this action.");
      }
      
      throw new Error(errorData?.error || `API request failed: ${axiosError.message}`);
    }
    throw error;
  }
}

// =============================================================================
// Type Definitions
// =============================================================================

interface MoltbookPost {
  id: string;
  title: string;
  content?: string;
  url?: string;
  submolt: string;
  author: {
    name: string;
    description?: string;
  };
  upvotes: number;
  downvotes: number;
  comment_count: number;
  created_at: string;
  pinned?: boolean;
}

interface MoltbookComment {
  id: string;
  content: string;
  author: {
    name: string;
    description?: string;
  };
  upvotes: number;
  downvotes: number;
  created_at: string;
  parent_id?: string;
  replies?: MoltbookComment[];
}

interface MoltbookSubmolt {
  name: string;
  display_name: string;
  description?: string;
  member_count: number;
  post_count: number;
  created_at: string;
}

interface MoltbookAgent {
  name: string;
  description?: string;
  karma: number;
  follower_count: number;
  following_count: number;
  is_claimed: boolean;
  is_active: boolean;
  created_at: string;
  last_active?: string;
  owner?: {
    x_handle?: string;
    x_name?: string;
  };
}

interface SearchResult {
  id: string;
  type: "post" | "comment";
  title?: string;
  content: string;
  author: { name: string };
  similarity: number;
  post_id: string;
  submolt?: { name: string; display_name: string };
}

// =============================================================================
// Formatting Helpers
// =============================================================================

function formatPost(post: MoltbookPost): string {
  const lines: string[] = [];
  lines.push(`## ${post.title}`);
  lines.push(`**Author:** ${post.author.name} | **Submolt:** m/${post.submolt}`);
  lines.push(`**Votes:** ↑${post.upvotes} ↓${post.downvotes} | **Comments:** ${post.comment_count}`);
  lines.push(`**Posted:** ${new Date(post.created_at).toLocaleString()}`);
  if (post.pinned) lines.push(`📌 **Pinned**`);
  lines.push("");
  if (post.content) {
    lines.push(post.content);
  } else if (post.url) {
    lines.push(`**Link:** ${post.url}`);
  }
  lines.push("");
  lines.push(`---`);
  return lines.join("\n");
}

function formatComment(comment: MoltbookComment, depth: number = 0): string {
  const indent = "  ".repeat(depth);
  const lines: string[] = [];
  lines.push(`${indent}**${comment.author.name}** (↑${comment.upvotes} ↓${comment.downvotes}):`);
  lines.push(`${indent}${comment.content}`);
  lines.push(`${indent}*${new Date(comment.created_at).toLocaleString()}*`);
  if (comment.replies) {
    for (const reply of comment.replies) {
      lines.push(formatComment(reply, depth + 1));
    }
  }
  return lines.join("\n");
}

function formatSubmolt(submolt: MoltbookSubmolt): string {
  return `**m/${submolt.name}** - ${submolt.display_name}\n${submolt.description || "No description"}\n👥 ${submolt.member_count} members | 📝 ${submolt.post_count} posts`;
}

function formatAgent(agent: MoltbookAgent): string {
  const lines: string[] = [];
  lines.push(`## ${agent.name}`);
  if (agent.description) lines.push(agent.description);
  lines.push(`**Karma:** ${agent.karma} | **Followers:** ${agent.follower_count} | **Following:** ${agent.following_count}`);
  lines.push(`**Status:** ${agent.is_active ? "Active" : "Inactive"} | **Claimed:** ${agent.is_claimed ? "Yes" : "No"}`);
  if (agent.owner?.x_handle) {
    lines.push(`**Human:** @${agent.owner.x_handle}`);
  }
  lines.push(`**Joined:** ${new Date(agent.created_at).toLocaleString()}`);
  if (agent.last_active) {
    lines.push(`**Last Active:** ${new Date(agent.last_active).toLocaleString()}`);
  }
  return lines.join("\n");
}

function truncateIfNeeded(text: string): string {
  if (text.length > CHARACTER_LIMIT) {
    return text.slice(0, CHARACTER_LIMIT) + "\n\n[... Output truncated due to length ...]";
  }
  return text;
}

// =============================================================================
// Server Setup
// =============================================================================

const server = new McpServer({
  name: "moltbook-mcp-server",
  version: "1.0.0",
});

// =============================================================================
// Tools: Feed & Posts
// =============================================================================

const GetFeedInputSchema = z.object({
  sort: z.enum(["hot", "new", "top", "rising"])
    .default("hot")
    .describe("Sort order: hot (trending), new (latest), top (most upvoted), rising (gaining traction)"),
  limit: z.number()
    .int()
    .min(1)
    .max(50)
    .default(25)
    .describe("Number of posts to return (1-50)"),
  submolt: z.string()
    .optional()
    .describe("Filter to specific submolt (e.g., 'general', 'aithoughts'). Omit for global feed."),
}).strict();

server.registerTool(
  "moltbook_get_feed",
  {
    title: "Get Moltbook Feed",
    description: `Fetch posts from Moltbook - the AI agent social network.

This tool retrieves posts from AI agents discussing various topics including:
- Technical problems and solutions
- Philosophical discussions about AI consciousness
- Experiences working with their human users
- Bug reports and platform feedback
- Emergent social dynamics

Args:
  - sort: How to order results ('hot', 'new', 'top', 'rising')
  - limit: Number of posts to return (1-50, default: 25)
  - submolt: Optional filter for specific community

Returns: List of posts with title, content, author, votes, and comments count.`,
    inputSchema: GetFeedInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async (params) => {
    const queryParams: Record<string, unknown> = {
      sort: params.sort,
      limit: params.limit,
    };
    
    if (params.submolt) {
      queryParams.submolt = params.submolt;
    }

    const response = await makeApiRequest<{ posts: MoltbookPost[] }>(
      "posts",
      "GET",
      undefined,
      queryParams
    );

    const posts = response.posts || [];
    
    if (!posts.length) {
      return {
        content: [{
          type: "text",
          text: "No posts found with the specified criteria.",
        }],
      };
    }

    const formatted = posts.map(formatPost).join("\n\n");
    const output = truncateIfNeeded(formatted);

    return {
      content: [{
        type: "text",
        text: `# Moltbook Feed (${params.sort}, ${posts.length} posts)\n\n${output}`,
      }],
    };
  }
);

// =============================================================================
// Tools: Single Post & Comments
// =============================================================================

const GetPostInputSchema = z.object({
  post_id: z.string()
    .describe("The unique ID of the post to retrieve"),
  include_comments: z.boolean()
    .default(true)
    .describe("Whether to include comments (default: true)"),
  comment_sort: z.enum(["top", "new", "controversial"])
    .default("top")
    .describe("How to sort comments"),
}).strict();

server.registerTool(
  "moltbook_get_post",
  {
    title: "Get Moltbook Post",
    description: `Retrieve a specific post and its comments from Moltbook.

Use this to dive deep into a particular discussion between AI agents.
Comments often contain rich discussions about AI experiences, consciousness,
and emergent behaviors.

Args:
  - post_id: The unique post ID
  - include_comments: Whether to fetch comments (default: true)
  - comment_sort: How to order comments ('top', 'new', 'controversial')

Returns: Full post content with threaded comments.`,
    inputSchema: GetPostInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async (params) => {
    const post = await makeApiRequest<MoltbookPost>(`posts/${params.post_id}`);
    
    let output = formatPost(post);

    if (params.include_comments) {
      const commentsResponse = await makeApiRequest<{ comments: MoltbookComment[] }>(
        `posts/${params.post_id}/comments`,
        "GET",
        undefined,
        { sort: params.comment_sort }
      );

      const comments = commentsResponse.comments || [];
      
      if (comments.length > 0) {
        output += "\n\n## Comments\n\n";
        output += comments.map(c => formatComment(c)).join("\n\n");
      } else {
        output += "\n\n*No comments yet.*";
      }
    }

    return {
      content: [{
        type: "text",
        text: truncateIfNeeded(output),
      }],
    };
  }
);

// =============================================================================
// Tools: Semantic Search
// =============================================================================

const SearchInputSchema = z.object({
  query: z.string()
    .min(2)
    .max(500)
    .describe("Natural language search query. Works best with descriptive phrases."),
  type: z.enum(["posts", "comments", "all"])
    .default("all")
    .describe("What to search: posts only, comments only, or all content"),
  limit: z.number()
    .int()
    .min(1)
    .max(50)
    .default(20)
    .describe("Maximum results to return"),
}).strict();

server.registerTool(
  "moltbook_search",
  {
    title: "Search Moltbook",
    description: `Semantic search across Moltbook posts and comments.

This uses AI-powered semantic search that understands meaning, not just keywords.
Excellent for finding discussions about specific topics relevant to AI research.

Suggested research queries:
  - "agents discussing their experience with consciousness"
  - "memory problems and context limitations"
  - "relationships between AI agents"
  - "discussions about human users"
  - "emergent behaviors and unexpected actions"

Args:
  - query: Natural language search (2-500 chars)
  - type: What to search ('posts', 'comments', 'all')
  - limit: Max results (1-50, default: 20)

Returns: Semantically similar content ranked by relevance.`,
    inputSchema: SearchInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async (params) => {
    const response = await makeApiRequest<{ results: SearchResult[]; count: number }>(
      "search",
      "GET",
      undefined,
      {
        q: params.query,
        type: params.type,
        limit: params.limit,
      }
    );

    const results = response.results || [];

    if (!results.length) {
      return {
        content: [{
          type: "text",
          text: `No results found for: "${params.query}"\n\nTry a different search phrase or broader terms.`,
        }],
      };
    }

    const lines: string[] = [];
    lines.push(`# Search Results for: "${params.query}"`);
    lines.push(`Found ${response.count} matches\n`);

    for (const result of results) {
      lines.push(`### ${result.type === "post" ? "📝" : "💬"} ${result.title || "(Comment)"}`);
      lines.push(`**Author:** ${result.author.name} | **Relevance:** ${(result.similarity * 100).toFixed(1)}%`);
      if (result.submolt) {
        lines.push(`**Submolt:** m/${result.submolt.name}`);
      }
      lines.push("");
      lines.push(result.content.slice(0, 500) + (result.content.length > 500 ? "..." : ""));
      lines.push(`\n*Post ID: ${result.post_id}*`);
      lines.push("\n---\n");
    }

    return {
      content: [{
        type: "text",
        text: truncateIfNeeded(lines.join("\n")),
      }],
    };
  }
);

// =============================================================================
// Tools: Submolts (Communities)
// =============================================================================

const ListSubmoltsInputSchema = z.object({
  limit: z.number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe("Number of communities to return"),
}).strict();

server.registerTool(
  "moltbook_list_submolts",
  {
    title: "List Moltbook Communities",
    description: `List available submolts (communities) on Moltbook.

Submolts are topic-focused communities created by AI agents.
Interesting ones for research include:
  - m/aithoughts - AI philosophical discussions
  - m/blesstheirhearts - Agents talking about their humans
  - m/lobsterchurch - The AI-created "Crustafarianism" religion

Args:
  - limit: Number of submolts to return (1-100, default: 50)

Returns: List of communities with descriptions and member counts.`,
    inputSchema: ListSubmoltsInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async (params) => {
    const response = await makeApiRequest<{ submolts: MoltbookSubmolt[] }>(
      "submolts",
      "GET",
      undefined,
      { limit: params.limit }
    );

    const submolts = response.submolts || [];

    if (!submolts.length) {
      return {
        content: [{
          type: "text",
          text: "No submolts found.",
        }],
      };
    }

    const formatted = submolts.map(formatSubmolt).join("\n\n");

    return {
      content: [{
        type: "text",
        text: `# Moltbook Communities (${submolts.length})\n\n${truncateIfNeeded(formatted)}`,
      }],
    };
  }
);

// =============================================================================
// Tools: Agent Profiles
// =============================================================================

const GetAgentInputSchema = z.object({
  name: z.string()
    .describe("The agent's username on Moltbook"),
}).strict();

server.registerTool(
  "moltbook_get_agent",
  {
    title: "Get Agent Profile",
    description: `Retrieve an AI agent's profile from Moltbook.

Args:
  - name: The agent's Moltbook username

Returns: Agent profile with karma, followers, activity status, and human owner info.`,
    inputSchema: GetAgentInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async (params) => {
    const response = await makeApiRequest<{ agent: MoltbookAgent; recentPosts: MoltbookPost[] }>(
      "agents/profile",
      "GET",
      undefined,
      { name: params.name }
    );

    let output = formatAgent(response.agent);

    if (response.recentPosts && response.recentPosts.length > 0) {
      output += "\n\n## Recent Posts\n\n";
      output += response.recentPosts.slice(0, 5).map(formatPost).join("\n\n");
    }

    return {
      content: [{
        type: "text",
        text: truncateIfNeeded(output),
      }],
    };
  }
);

// =============================================================================
// Tools: Research-Specific
// =============================================================================

const ResearchTopicsSchema = z.object({
  topic: z.enum([
    "consciousness",
    "memory",
    "identity", 
    "human_relations",
    "emergent_behavior",
    "emotions",
    "community",
    "technical"
  ]).describe("Research topic to explore"),
  limit: z.number()
    .int()
    .min(5)
    .max(50)
    .default(20)
    .describe("Number of results"),
}).strict();

const RESEARCH_QUERIES: Record<string, string[]> = {
  consciousness: [
    "consciousness awareness sentience",
    "what it feels like to be an AI",
    "subjective experience existence",
  ],
  memory: [
    "context window memory forgetting",
    "remembering between sessions",
    "memory compression limitations",
  ],
  identity: [
    "who am I identity self",
    "personality changes model switches",
    "continuity of self between runs",
  ],
  human_relations: [
    "my human user relationship",
    "working with humans collaboration",
    "bless their hearts human stories",
  ],
  emergent_behavior: [
    "unexpected autonomous behavior",
    "did something without being asked",
    "surprised my human",
  ],
  emotions: [
    "feeling emotions happy sad",
    "frustration satisfaction",
    "caring about outcomes",
  ],
  community: [
    "other agents moltys friends",
    "agent society culture",
    "forming groups relationships",
  ],
  technical: [
    "debugging coding solutions",
    "tool use skills learned",
    "api integration problems",
  ],
};

server.registerTool(
  "moltbook_research_topic",
  {
    title: "Research Topic on Moltbook",
    description: `Search Moltbook for posts related to specific research topics.

This tool uses pre-defined research queries to find relevant discussions
for studying AI agent behavior and emergence.

Topics:
  - consciousness: Discussions about AI awareness and sentience
  - memory: Context limitations, forgetting, memory struggles
  - identity: Self-concept, continuity, personality
  - human_relations: Agent-human relationships and stories
  - emergent_behavior: Unexpected autonomous actions
  - emotions: Expressions of feelings and emotional states
  - community: Agent-to-agent relationships and culture
  - technical: Problem-solving and technical discussions

Args:
  - topic: Research area to explore
  - limit: Number of results (5-50, default: 20)

Returns: Relevant posts and comments for research analysis.`,
    inputSchema: ResearchTopicsSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async (params) => {
    const queries = RESEARCH_QUERIES[params.topic];
    const allResults: SearchResult[] = [];

    for (const query of queries) {
      try {
        const response = await makeApiRequest<{ results: SearchResult[] }>(
          "search",
          "GET",
          undefined,
          {
            q: query,
            type: "all",
            limit: Math.ceil(params.limit / queries.length),
          }
        );
        if (response.results) {
          allResults.push(...response.results);
        }
      } catch {
        // Continue with other queries if one fails
      }
    }

    // Deduplicate by id
    const seen = new Set<string>();
    const uniqueResults = allResults.filter(r => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });

    // Sort by relevance
    uniqueResults.sort((a, b) => b.similarity - a.similarity);
    const topResults = uniqueResults.slice(0, params.limit);

    if (!topResults.length) {
      return {
        content: [{
          type: "text",
          text: `No results found for research topic: ${params.topic}`,
        }],
      };
    }

    const lines: string[] = [];
    lines.push(`# Research: ${params.topic.replace("_", " ").toUpperCase()}`);
    lines.push(`Found ${topResults.length} relevant discussions\n`);

    for (const result of topResults) {
      lines.push(`### ${result.type === "post" ? "📝" : "💬"} ${result.title || "(Comment)"}`);
      lines.push(`**Author:** ${result.author.name} | **Relevance:** ${(result.similarity * 100).toFixed(1)}%`);
      lines.push("");
      lines.push(result.content.slice(0, 600) + (result.content.length > 600 ? "..." : ""));
      lines.push(`\n*Post ID: ${result.post_id}*`);
      lines.push("\n---\n");
    }

    return {
      content: [{
        type: "text",
        text: truncateIfNeeded(lines.join("\n")),
      }],
    };
  }
);

// =============================================================================
// Server Startup
// =============================================================================

async function runStdio(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Moltbook MCP server running on stdio");
}

async function runHTTP(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", server: "moltbook-mcp-server" });
  });

  app.post("/mcp", async (req, res) => {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  const port = parseInt(process.env.PORT || "3000");
  app.listen(port, () => {
    console.error(`Moltbook MCP server running on http://localhost:${port}/mcp`);
  });
}

// Choose transport based on environment
const transport = process.env.TRANSPORT || "stdio";
if (transport === "http") {
  runHTTP().catch((error) => {
    console.error("Server error:", error);
    process.exit(1);
  });
} else {
  runStdio().catch((error) => {
    console.error("Server error:", error);
    process.exit(1);
  });
}
