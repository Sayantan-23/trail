import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

export const kinds = {
  goal: { statuses: ['open', 'done', 'dropped'], fields: [] as string[] },
  step: { statuses: ['todo', 'doing', 'blocked', 'done', 'dropped'], fields: ['needs', 'files', 'reason'] },
  choice: { statuses: ['accepted', 'replaced'], fields: ['replaces'] },
}
export type Kind = keyof typeof kinds
export const kindNames = Object.keys(kinds) as Kind[]

const common = ['title', 'status', 'created', 'updated']
const listFields = ['needs', 'files', 'replaces']

export type Fields = Record<string, string | string[]>
// The file name is the item's name, and its folder says which goal it belongs to.
export type Item = { kind: Kind; name: string; goal?: string; path: string; fields: Fields; body: string; problems: string[] }

export function findRoot(from = process.cwd()): string {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.trail', 'project.md'))) return dir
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
export function parse(place: Pick<Item, 'kind' | 'name' | 'goal' | 'path'>, text: string): Item {
  const item: Item = { ...place, fields: {}, body: '', problems: [] }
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
  mkdirSync(dirname(item.path), { recursive: true })
  writeFileSync(item.path, `---\n${header.join('\n')}\n---\n${item.body}`)
}

export function pathOf(root: string, kind: Kind, name: string, goal?: string): string {
  const base = join(root, '.trail', kind === 'goal' ? name : goal ?? '')
  return kind === 'goal' ? join(base, 'goal.md') : join(base, `${kind}s`, `${name}.md`)
}

export function load(root: string): Item[] {
  const base = join(root, '.trail')
  if (!existsSync(base)) return []
  const read = (kind: Kind, name: string, goal?: string): Item => {
    const path = pathOf(root, kind, name, goal)
    if (!existsSync(path)) return { kind, name, goal, path, fields: {}, body: '', problems: ['file is missing'] }
    return parse({ kind, name, goal, path }, readFileSync(path, 'utf8'))
  }
  const readAll = (kind: Kind, goal?: string): Item[] => {
    const dir = dirname(pathOf(root, kind, 'any', goal))
    if (!existsSync(dir)) return []
    return readdirSync(dir).filter((file) => file.endsWith('.md')).sort().map((file) => read(kind, basename(file, '.md'), goal))
  }
  const goals = readdirSync(base, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== 'choices').map((entry) => entry.name).sort()
  return [...readAll('choice'), ...goals.flatMap((goal) => [read('goal', goal), ...readAll('step', goal), ...readAll('choice', goal)])]
}

const validName = /^[\p{Ll}\p{Lo}\p{M}\p{N}]+(-[\p{Ll}\p{Lo}\p{M}\p{N}]+)*$/u

export function newName(text: string, items: Item[]): string {
  const words = text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  let base = words[0]?.slice(0, 40) ?? ''
  for (const word of words.slice(1)) {
    if (base.length + word.length >= 40) break
    base += `-${word}`
  }
  if (!base) throw new Error('Could not make a name from the title. Add name=<name>.')
  const taken = (name: string) => name === 'choices' || items.some((item) => item.name === name)
  if (!taken(base)) return base
  for (let count = 2; ; count++) if (!taken(`${base}-${count}`)) return `${base}-${count}`
}

export function check(items: Item[]): { item: Item; problem: string }[] {
  const found: { item: Item; problem: string }[] = []
  const names = new Map<string, Item>()
  for (const item of items) {
    const first = names.get(item.name)
    if (first) found.push({ item, problem: `name ${item.name} is also used by ${first.path}` })
    else names.set(item.name, item)
  }

  for (const item of items) {
    const add = (problem: string) => found.push({ item, problem })
    item.problems.forEach(add)
    const { fields, kind } = item
    const rules = kinds[kind]
    if (!validName.test(item.name) || item.name === 'choices') add(`"${item.name}" is not a valid name: use lower case words joined by -, and not "choices"`)
    for (const key of ['title', 'status']) if (!fields[key]?.length) add(`${key} is missing`)
    if (fields.status && !rules.statuses.includes(String(fields.status))) add(`status "${fields.status}" is not one of ${rules.statuses.join(', ')}`)
    for (const key of Object.keys(fields)) if (!common.includes(key) && !rules.fields.includes(key)) add(`unknown field "${key}"`)
    if (fields.status === 'blocked' && !fields.reason?.length) add('a blocked step needs a reason')

    const refs: [string, Kind][] = [['needs', 'step'], ['replaces', 'choice']]
    for (const [key, target] of refs) {
      for (const name of asList(fields[key])) if (names.get(name)?.kind !== target) add(`${key} points to ${name}, which is not a ${target}`)
    }
    if (kind === 'step' && needsItself(item, names)) add('needs loops back to this step')
  }
  return found
}

function needsItself(start: Item, names: Map<string, Item>): boolean {
  const seen = new Set<string>()
  const queue = [...asList(start.fields.needs)]
  while (queue.length) {
    const name = queue.pop()!
    if (name === start.name) return true
    if (seen.has(name)) continue
    seen.add(name)
    queue.push(...asList(names.get(name)?.fields.needs))
  }
  return false
}
