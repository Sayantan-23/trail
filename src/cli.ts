#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { asList, check, findRoot, kindNames, kinds, load, newId, parseValue, save, type Item, type Kind } from './store.ts'
import { readWorktrees } from './worktrees.ts'

const help = `trail: tracks what agents plan, do and decide, as Markdown in the repo

  trail init                       set up .trail/ and the Claude skills here
  trail new <kind> <title> [k=v]   create a ${kindNames.join(', ')}; prints id and path
  trail set <id> <k=v>...          change fields, e.g. status=doing; k= clears one
  trail list [--all]               open work by milestone; --all adds finished work
  trail worktrees [--all]          tasks across all git worktrees, and where they disagree
  trail check                      report broken files; exits 1 if there are any

Task fields: milestone, needs, files, reason. Lists are comma separated.
${kindNames.map((kind) => `${kind} statuses: ${kinds[kind].statuses.join(', ')}`).join('\n')}`

const now = () => new Date().toISOString()

function assign(item: Item, pairs: string[]): void {
  for (const pair of pairs) {
    const equals = pair.indexOf('=')
    if (equals < 1) throw new Error(`Expected key=value, got "${pair}"`)
    const key = pair.slice(0, equals)
    if (['id', 'created', 'updated'].includes(key)) throw new Error(`${key} is managed by trail`)
    item.fields[key] = parseValue(key, pair.slice(equals + 1))
  }
}

function saveIfValid(item: Item, items: Item[]): void {
  const problems = check(items).filter((entry) => entry.item === item)
  if (problems.length) throw new Error(`Not saved: ${problems.map((entry) => entry.problem).join('; ')}`)
  save(item)
}

function init(): void {
  const root = process.cwd()
  for (const kind of kindNames) mkdirSync(join(root, '.trail', kinds[kind].dir), { recursive: true })
  const config = join(root, '.trail', 'config.json')
  if (!existsSync(config)) writeFileSync(config, `${JSON.stringify({ name: basename(root) }, null, 2)}\n`)

  const source = join(import.meta.dirname, '..', 'skills')
  for (const name of readdirSync(source)) {
    const target = join(root, '.claude', 'skills', name, 'SKILL.md')
    const text = readFileSync(join(source, name, 'SKILL.md'), 'utf8')
    if (existsSync(target)) {
      if (readFileSync(target, 'utf8') !== text) console.log(`kept your ${relative(root, target)} (differs from trail's copy)`)
      continue
    }
    mkdirSync(join(root, '.claude', 'skills', name), { recursive: true })
    writeFileSync(target, text)
  }
  console.log(`trail is set up in ${root}
To make tracking a standing rule, add this line to CLAUDE.md or AGENTS.md:
  Track all work with the trail-track skill: create the task before starting it.`)
}

function create(kind: string | undefined, title: string | undefined, pairs: string[]): void {
  if (!kind || !kindNames.includes(kind as Kind) || !title?.trim()) throw new Error(`Usage: trail new <${kindNames.join('|')}> <title> [key=value]`)
  const type = kind as Kind
  const root = findRoot()
  const items = load(root)
  const id = newId(type, items)
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-|-$/g, '')
  const dir = join(root, '.trail', kinds[type].dir)
  mkdirSync(dir, { recursive: true }) // git does not keep empty folders
  const item: Item = {
    kind: type,
    path: join(dir, `${id}${slug && `-${slug}`}.md`),
    fields: { id, title: parseValue('title', title), status: kinds[type].statuses[0], created: now(), updated: now() },
    body: '\n',
    problems: [],
  }
  assign(item, pairs)
  saveIfValid(item, [...items, item])
  console.log(`${id}  ${relative(process.cwd(), item.path)}`)
}

function update(id: string | undefined, pairs: string[]): void {
  if (!id || !pairs.length) throw new Error('Usage: trail set <id> <key=value>...')
  const items = load(findRoot())
  const item = items.find((entry) => entry.fields.id === id)
  if (!item) throw new Error(`No item with id ${id}`)
  assign(item, pairs)
  if (item.fields.status !== 'blocked') delete item.fields.reason
  item.fields.updated = now()
  saveIfValid(item, items)
  console.log(`${id}  ${item.fields.status}  ${item.fields.title}`)
}

const finished = (item: Item) => ['done', 'dropped'].includes(String(item.fields.status))
const byAge = (a: Item, b: Item) => String(a.fields.created).localeCompare(String(b.fields.created))

function list(all: boolean): void {
  const items = load(findRoot())
  const tasks = items.filter((item) => item.kind === 'task').sort(byAge)
  const milestones = items.filter((item) => item.kind === 'milestone').sort(byAge)
  const known = new Set(milestones.map((item) => item.fields.id))

  const show = (heading: string, group: Item[]) => {
    const counted = group.filter((task) => task.fields.status !== 'dropped')
    console.log(`\n${heading}  ${counted.filter((task) => task.fields.status === 'done').length}/${counted.length} done`)
    for (const task of group.filter((entry) => all || !finished(entry))) {
      const waiting = asList(task.fields.needs).filter((id) => tasks.find((entry) => entry.fields.id === id)?.fields.status !== 'done')
      const note = task.fields.reason ? `  (${task.fields.reason})` : waiting.length && !finished(task) ? `  (waits for ${waiting.join(', ')})` : ''
      console.log(`  ${String(task.fields.status).padEnd(8)}${task.fields.id}  ${task.fields.title}${note}`)
    }
  }
  for (const milestone of milestones.filter((item) => all || !finished(item))) {
    show(`${milestone.fields.id}  ${milestone.fields.title}`, tasks.filter((task) => task.fields.milestone === milestone.fields.id))
  }
  const loose = tasks.filter((task) => !known.has(task.fields.milestone))
  if (loose.length) show('No milestone', loose)
  if (!tasks.length && !milestones.length) console.log('Nothing tracked yet.')
  const broken = check(items).length
  if (broken) console.log(`\n${broken} problem(s) found. Run \`trail check\`.`)
}

function worktrees(all: boolean): void {
  const trees = readWorktrees(findRoot())
  for (const tree of trees) {
    const facts = tree.missing ? ['folder is missing'] : [tree.changed ? `${tree.changed} uncommitted` : 'clean']
    if (tree.ahead) facts.unshift(`${tree.ahead} ahead`)
    if (tree.behind) facts.unshift(`${tree.behind} behind`)
    if (tree.removable) facts.push(`looks safe to remove${tree.ignored ? ' (has ignored files, which would go too)' : ''}`)
    const broken = check(tree.items).length
    if (broken) facts.push(`${broken} problem(s), run \`trail check\` there`)
    console.log(`${tree.label}  ${facts.join(', ')}\n  ${tree.path}`)
  }

  const copies = trees.flatMap((tree) => tree.items.filter((item) => item.kind === 'task' && item.fields.id).map((item) => ({ item, label: tree.label })))
    .sort((a, b) => byAge(a.item, b.item))
  // `updated` alone is not a disagreement.
  const parts = (item: Item): Record<string, unknown> => ({ ...item.fields, updated: '', notes: item.body })
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  console.log('\nTasks')
  for (const [id, group] of Map.groupBy(copies, (copy) => String(copy.item.fields.id))) {
    const keys = [...new Set(group.flatMap((copy) => Object.keys(parts(copy.item))))]
    const differing = keys.filter((key) => group.some((copy) => !same(parts(copy.item)[key], parts(group[0].item)[key])))
    const versions = Map.groupBy(group, (copy) => JSON.stringify(differing.map((key) => parts(copy.item)[key] ?? null)))
    if (!all && !differing.length && finished(group[0].item)) continue
    if (differing.length) console.log(`  ${id} differs in ${differing.join(', ')}:`)
    for (const version of versions.values()) {
      const { item } = version[0]
      const labels = version.map((copy) => copy.label)
      console.log(`  ${differing.length ? '  ' : ''}${String(item.fields.status).padEnd(8)}${id}  ${item.fields.title}  [${labels.join(', ')}]`)
    }
  }
}

function report(): void {
  const root = findRoot()
  const items = load(root)
  const found = check(items)
  for (const { item, problem } of found) console.log(`${relative(root, item.path)}: ${problem}`)
  console.log(found.length ? `${found.length} problem(s)` : `${items.length} files, no problems`)
  if (found.length) process.exitCode = 1
}

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { all: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } })
  const [command, first, ...rest] = positionals
  if (values.help || !command) console.log(help)
  else if (command === 'init') init()
  else if (command === 'new') create(first, rest[0], rest.slice(1))
  else if (command === 'set') update(first, rest)
  else if (command === 'list') list(values.all ?? false)
  else if (command === 'worktrees') worktrees(values.all ?? false)
  else if (command === 'check') report()
  else throw new Error(`Unknown command "${command}". Run \`trail\` for help.`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
