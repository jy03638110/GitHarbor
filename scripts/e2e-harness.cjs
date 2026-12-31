// E2E harness: launches the real GitHarbor main process with a remote debugging
// port so Playwright can drive and assert the UI. Development use only.
const path = require('path');

// main.cjs redirects userData to PORTABLE_EXECUTABLE_DIR/GitHarbor-Data when set,
// which keeps automated runs isolated from the real user profile.
process.env.PORTABLE_EXECUTABLE_DIR = process.env.GITHARBOR_TEST_USERDATA || path.join(__dirname, '..', '.tmp-e2e', 'profile');
if (process.env.GITHARBOR_DEBUG_PORT) {
  process.env.GITHARBOR_E2E_PORT = process.env.GITHARBOR_DEBUG_PORT;
}

// Remote debugging must be enabled before app ready; patch command line via env read in main.
require(path.join(__dirname, '..', 'electron', 'main.cjs'));
