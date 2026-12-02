# Capsule Video for Claude

Make and revise videos with [Capsule](https://capsule.video) from a Claude chat. Describe the video you want (a
brief, a script or an idea, with your audience, format and brand), upload your own footage, images and audio, follow
progress as Capsule works, and preview the finished video in the conversation.

This repository is a Claude plugin marketplace with one plugin, `capsule-video`: three skills and a connection to
Capsule's hosted MCP server. It also builds the same plugin as a ZIP for ChatGPT. A Capsule account is required.

## Install

Claude Code:

```sh
claude plugin marketplace add capsulevideo/capsule-plugin
claude plugin install capsule-video@capsule
```

Claude and Cowork: open **Customize > Plugins**, add the marketplace `capsulevideo/capsule-plugin`, install
**capsule-video**, then connect Capsule on the plugin's **Connectors** tab.

ChatGPT: download `capsule-video-<version>-openai.zip` from the
[latest release](https://github.com/capsulevideo/capsule-plugin/releases/latest) and install it as a plugin.

Other agents that read skills:

```sh
npx skills add capsulevideo/capsule-plugin
```

## What's inside

| Skill | Use it to |
| --- | --- |
| `create-video` | Make a video from a brief, or revise one you already have |
| `upload-files` | Bring your own video, audio and images into a video |
| `video-library` | Browse your videos, follow work in progress and preview results |

## MCP server

- Endpoint: `https://agent.capsule.video/mcp` (Streamable HTTP)
- Sign-in: OAuth with your Capsule account. No API key goes in a config file.
- MCP Registry name: `video.capsule/capsule-video`

To use the server without the plugin, add that endpoint as a custom connector in your MCP client.

## Support

- Help: <https://support.capsule.video> or support@capsule.video
- Terms: <https://capsule.video/terms>
- Privacy: <https://capsule.video/privacy>

## Working on it

The repository root is the Claude plugin as Claude installs it. `openai/` holds the files only ChatGPT reads, and
`scripts/package.mjs` lays them over the shared skills and icon to build the ZIP into `dist/`.

```sh
node --test scripts/package.test.mjs   # the packager, and that the manifests agree
claude plugin validate --strict .      # the marketplace and plugin manifests
node scripts/package.mjs               # dist/capsule-video-<version>-openai.zip
node scripts/version.mjs 0.2.1         # set the version in every manifest
```

A pull request that should reach people raises the version. Merging it to `main` tags `v<version>` and publishes
the release with the ZIP attached; Claude picks up the new version from the repository itself.

The Capsule server and its panels are not in this repository. Send problems with them to support.
