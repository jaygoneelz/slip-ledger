// Starts the built server over stdio, lists its tools and calls each one once.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const server = new URL('../dist/server.mjs', import.meta.url).pathname
const client = new Client({ name: 'smoke', version: '1.0.0' })
await client.connect(new StdioClientTransport({ command: process.execPath, args: [server] }))

const { tools } = await client.listTools()
console.log('tools:', tools.map((t) => t.name).join(', '))

const calls = [
  ['list_reports', {}],
  ['compare_reports', {}],
  ['find_slips', { reasonGiven: 'no', agency: 'DDC', limit: 3 }],
  ['search_projects', { query: 'library', limit: 3 }],
  ['project_history', { project: 'DDC 4180' }],
  ['find_slips', { from: '202305', to: '202309', reasonGiven: 'no' }],
  ['compare_uk_returns', { department: 'MOD', limit: 2 }],
  ['compare_schedule_files', { baselinePath: process.argv[2], updatePath: process.argv[3] }],
]
for (const [name, args] of calls) {
  const res = await client.callTool({ name, arguments: args })
  const text = res.content[0].text
  console.log(`\n## ${name} ${JSON.stringify(args)}${res.isError ? ' [error]' : ''}\n${text.slice(0, 700)}${text.length > 700 ? '\n…' : ''}`)
}
await client.close()
