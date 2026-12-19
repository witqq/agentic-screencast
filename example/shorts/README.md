# Offline vertical composition prototype

Build this worktree using `npm ci`. The experimental ES module `compose.mjs` accepts an async iterable of full-frame RGBA buffers, dimensions, a constant frame rate, total seconds, optional camera hits (an empty array disables them), a sound plan for `mixFilm`, an isolated scratch directory and a new MP4 path. It needs a system FFmpeg with libx264 and AAC. Pass trusted local paths only.

The caller owns the edit, artwork and cue times. This adapter uses the local build of Agentic Screencast for the mix, impact motion and decoded AAC peak check. Treat the frame count, mix and peak returned by `compose` as diagnostics. Verify the actual file before sharing it.

The module is for the CardFrame prototype in this branch. It does not change the public CLI, package exports or scenario format.
