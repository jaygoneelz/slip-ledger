// Tests read the bundled NYC snapshot from disk; this avoids pulling in all of @types/node.
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function statSync(path: string): { size: number }
}
