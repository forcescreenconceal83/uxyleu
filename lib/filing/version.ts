// Version of the filing parser (lib/filing). Bump it whenever a change alters
// pages, blocks or sections. It keys the server caches (parsed filings, and AI
// results tied to block numbers) and is part of the filing URL the desk
// fetches, so a browser can never show a parse made by an older parser.
export const PARSER_VERSION = "filing.v3";
