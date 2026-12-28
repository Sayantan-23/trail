import { randomBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const kinds = {
  task: { dir: 'tasks', prefix: 't', statuses: ['todo', 'doing', 'blocked', 'done', 'dropped'], fields: ['milestone', 'needs', 'files', 'reason'] },
  milestone: { dir: 'milestones', prefix: 'm', statuses: ['open', 'done', 'dropped'], fields: [] as string[] },
  decision: { dir: 'decisions', prefix: 'd', statuses: ['accepted', 'replaced'], fields: ['replaces'] },
}
export type Kind = keyof typeof kinds
export const kindNames = Object.keys(kinds) as Kind[]

const common = ['id', 'title', 'status', 'created', 'updated']
const listFields = ['needs', 'files', 'replaces']

export type Fields = Record<string, string | string[]>
export type Item = { kind: Kind; path: string; fields: Fields; body: string; problems: string[] }

export function findRoot(from = process.cwd()): string {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.trail', 'config.json'))) return dir
    if (dir === dirname(dir)) throw new Error('No .trail folder here or above. Run `trail init` first.')
  }
}

export const asList = (value: string | string[] | undefined): string[] =>
  Array.isArray(value) ? value : value ? [value] : []

export function parseValue(key: string, raw: string): string | string[] {
  if (/[\r\n]/.test(raw)) throw new Error(`${key} must be a single line`)
  const text = raw.trim()
  if (!listFields.includes(key)) return text
  return text.replace(/^\[|\]$/g, '').split(',').map((part) => part.trim()).filter(Boolean)
}

// Deliberately not YAML: one `key: value` per line, so a title can hold any punctuation.
export function parse(kind: Kind, path: string, text: string): Item {
  const item: Item = { kind, path, fields: {}, body: '', problems: [] }
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(text)
  if (!match) {
    item.problems.push('missing the --- header block')
    return item
  }
  item.body = match[2]
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue
    const colon = line.indexOf(':')
    const key = line.slice(0, colon).trim()
    if (colon < 1) item.problems.push(`cannot read header line "${line}"`)
    else if (key in item.fields) item.problems.push(`${key} appears twice`)
    else item.fields[key] = parseValue(key, line.slice(colon + 1))
  }
  return item
}

export function save(item: Item): void {
  const header = Object.entries(item.fields)
    .filter(([, value]) => value.length > 0)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? `[${value.join(', ')}]` : value}`)
  writeFileSync(item.path, `---\n${header.join('\n')}\n---\n${item.body}`)
}

export function load(root: string): Item[] {
  return kindNames.flatMap((kind) => {
    const dir = join(root, '.trail', kinds[kind].dir)
    if (!existsSync(dir)) return []
    return readdirSync(dir).filter((name) => name.endsWith('.md')).sort()
      .map((name) => parse(kind, join(dir, name), readFileSync(join(dir, name), 'utf8')))
  })
}

// Random rather than counted, so parallel branches cannot both create the same next id.
export function newId(kind: Kind, items: Item[]): string {
  for (;;) {
    const id = `${kinds[kind].prefix}-${randomBytes(3).toString('hex')}`
    if (!items.some((item) => item.fields.id === id)) return id
  }
}

export function check(items: Item[]): { item: Item; problem: string }[] {
  const found: { item: Item; problem: string }[] = []
  const ids = new Map<string, Item>()
  for (const item of items) {
    const id = String(item.fields.id ?? '')
    if (id && ids.has(id)) found.push({ item, problem: `id ${id} is also used by ${ids.get(id)!.path}` })
    else if (id) ids.set(id, item)
  }

  for (const item of items) {
    const add = (problem: string) => found.push({ item, problem })
    item.problems.forEach(add)
    const { fields, kind } = item
    const rules = kinds[kind]
    for (const key of ['id', 'title', 'status']) if (!fields[key]?.length) add(`${key} is missing`)
    if (fields.id && !String(fields.id).startsWith(`${rules.prefix}-`)) add(`a ${kind} id starts with ${rules.prefix}-`)
    if (fields.status && !rules.statuses.includes(String(fields.status))) add(`status "${fields.status}" is not one of ${rules.statuses.join(', ')}`)
    for (const key of Object.keys(fields)) if (!common.includes(key) && !rules.fields.includes(key)) add(`unknown field "${key}"`)
    if (fields.status === 'blocked' && !fields.reason?.length) add('a blocked task needs a reason')

    const refs: [string, Kind][] = [['milestone', 'milestone'], ['needs', 'task'], ['replaces', 'decision']]
    for (const [key, target] of refs) {
      for (const id of asList(fields[key])) if (ids.get(id)?.kind !== target) add(`${key} points to ${id}, which is not a ${target}`)
    }
    if (kind === 'task' && needsItself(item, ids)) add('needs loops back to this task')
  }
  return found
}

function needsItself(start: Item, ids: Map<string, Item>): boolean {
  const seen = new Set<string>()
  const queue = [...asList(start.fields.needs)]
  while (queue.length) {
    const id = queue.pop()!
    if (id === start.fields.id) return true
    if (seen.has(id)) continue
    seen.add(id)
    queue.push(...asList(ids.get(id)?.fields.needs))
  }
  return false
}
