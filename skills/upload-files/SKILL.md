---
name: upload-files
description: Import original files attached to a chat message into a Capsule video session. Use when the user asks Capsule to upload an attachment or use it to create or revise a video.
---

# Import chat attachments

Use the Capsule connection selected for the task. Process only the files the user asked Capsule to upload or use.

1. For each new attachment in the user's message, call `import-file` with its original host-provided reference. In ChatGPT, if `file` is a string, pass the exact composer attachment ID as the string. ChatGPT resolves that ID to the file descriptor for Capsule. Use the attachment ID even if the string field's help text mentions a local path. If `file` is an object, pass the host-provided descriptor unchanged. A filename, workspace path, sandbox path, constructed URL, or JSON encoded as a string is not a composer attachment reference.
2. If the user is continuing a video, pass its existing `session`. For a new video or upload, omit `session` on the first import, then pass the returned `session` for every other file in the same project.
3. Require `status: uploaded` and keep the returned `session` and `uploadId` for each file. Reuse an earlier confirmed upload in the same session when the user asks to use that file. If an import fails, explain the tool error. Use a fresh or corrected host reference for a retry when available. If the host supplies no transferable reference, explain that limitation. Preserve successful receipts and resolve failed required uploads before submitting a video brief.
4. For an upload-only request, report the confirmed receipt and stop. For a video or revision, call `prompt-video-agent` once with the full brief, the same `session`, and `uploadIds` containing the confirmed uploads. Preserve instructions for how each file should appear. Do not replace an untransferred original with a description, preview, or generated asset.

# Transfer local files

For a file available as original bytes in an execution environment with network access, call `upload-file` with the original basename, exact byte count, and MIME type. Use the returned method, URL, and headers to transfer the original bytes without Capsule credentials. Keep signed URLs out of chat replies and logs.

For multipart uploads, request part URLs with `get-upload-parts` in batches of up to 20. Use the returned `partSize` and `totalParts` to send the exact byte ranges and retain each part's ETag. Refresh expired part URLs for the same upload and retry only missing or failed parts. Call `complete-upload` with the original `totalParts` and all receipts. A reservation or partial batch is not a confirmed upload. Reuse the session and continue only after a successful single PUT or multipart completion.
