/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_WORKER_URL: string;
  readonly VITE_INTERVIEW_API_TOKEN: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
