---
name: create-video
description: Make or revise a video with Capsule when the user asks to create a video from a brief or continue an existing Capsule video session.
---

# Capsule video workflow

Follow the user's explicit instructions over this guidance. Capsule's tools enforce account access and available actions.

1. Preserve the user's brief, audience, format, brand requirements, and asset instructions. Ask only for missing information that prevents a useful start. For attachments or local source files, follow the bundled `upload-files` skill first. Use `import-file` for host file references or the signed upload tools for local bytes; attach only confirmed upload IDs. Never claim a file was transferred from its extracted text alone.
2. Call `prompt-video-agent` once. Omit `session` for a new video without uploads; for uploaded files use their session and confirmed `uploadIds`; reuse the returned session for revisions, answers, and follow-ups. A retry after an uncertain response can create another video; check recent sessions before starting again.
3. On app-capable hosts, `prompt-video-agent` opens the returned session's progress view directly. Use `open-video-panel` with that session only if the view did not open or the user wants to reopen it. It refreshes its own progress while open. Tell the user where to follow it; do not keep the host in a polling loop solely to update that view. Opening a panel does not guarantee a completion notification after it closes.
4. Without a panel, use `get-video-session` to wait for updates. Call again only while working and while continuing the current request. Never invent progress or promise background notifications. The session URL lets the user return later.
5. If `sent` is false, the message was not accepted. Wait until the session can accept it before resending. If the agent needs input, show its question and send the user's answer to the same session. Resume a failure only when `resumable` is true and the user wants to continue.
6. Preview a finished video with `play-video` when available, or provide its session URL. A completed turn may contain other media; do not claim a video exists without a video artifact. `list-files` provides file links.
7. Use `share-video` only when the user asks to enable a link others can open. Preview playback links are temporary and must not be presented as public share links. Cancel only on the user's request.

Keep all new briefs, discussion, answers and creative changes in the host conversation. Never direct the user to type a brief into the panel. The sidebar library lets users browse session tiles and open progress, playback and explicit sharing. The Capsule view is for progress and results; it does not need a duplicate chat transcript. If a tool or UI feature is unavailable, use the tools actually exposed by the connected host.
