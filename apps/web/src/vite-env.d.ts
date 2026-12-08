/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BUILD_SHA?: string;
  readonly VITE_USE_EMULATORS?: string;
  readonly VITE_APPCHECK_SITE_KEY?: string;
}
