declare module '*.css';

interface ImportMeta {
  hot?: {
    dispose(cb: () => void): void;
    accept(cb?: () => void): void;
  };
}
