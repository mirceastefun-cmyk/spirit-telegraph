/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set to '1' only by the e2e build (scripts/e2e-server.mjs) to expose the knock test hook. */
  readonly VITE_KNOCK_TEST_HOOK?: string;
}
