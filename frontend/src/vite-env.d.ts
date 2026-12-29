/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly SPOTIFY_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
