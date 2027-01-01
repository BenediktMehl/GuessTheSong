# Browser tests

Run `npm run test:e2e` from the repository root after following the [setup](../README.md).
Playwright starts a local signaling service on port 9010 and a Vite preview under /GuessTheSong/ on port 5174. The tests decode rendered QR codes and connect independent browser contexts over real WebRTC data channels. Spotify authorization and playback are mocked. Test builds use local signaling only. Run a fresh production build before publishing.

On GitHub's hosted runners the WebKit suite uses a temporary TURN server restricted to the runner's own address. Chromium and Firefox exercise direct connections. Locally all three engines default to direct connections.

Pushes to main run two smoke tests in the runner's installed Chrome. To reproduce the selection locally, use `npm run test:e2e -- --project chromium --fully-parallel --grep @smoke`. Set `CHROMIUM_BIN` to test with a specific Chrome executable. Pull requests and manual workflow runs exercise the full suite in all three engines.
