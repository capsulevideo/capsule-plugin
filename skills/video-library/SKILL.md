---
name: video-library
description: Browse existing Capsule video sessions, follow work in progress, or preview completed videos.
---

Use the tools actually exposed by this plugin's Capsule connection. Read their schemas before calling. Use open-video-library for an explicit request to open the library, when available. Use list-video-sessions for a requested list. Use open-video-panel for the user's selected existing session. Resolve ambiguous sessions through read-only discovery. Never create or revise a video just to open a library or panel. Never enable sharing unless explicitly requested.

Tools and panels are provided by the bundled MCP connection, not by skill prose. If the plugin's connection is unavailable, report that clearly; do not claim a separately installed connection verifies this plugin.
