// The few Node APIs the server uses, declared here instead of adding @types/node.
declare module 'node:path' {
  export function resolve(...paths: string[]): string
  export function basename(path: string): string
}
declare module 'node:url' {
  export function fileURLToPath(url: URL | string): string
}
declare const process: { env: Record<string, string | undefined> }
