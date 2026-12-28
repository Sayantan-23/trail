#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { asList, check, findRoot, kindNames, kinds, load, newName, parseValue, pathOf, save, type Item, type Kind } from './store.ts'
import { readWorktrees } from './worktrees.ts'

const help = `trail: tracks what agents plan, do and decide, as Markdown in the repo

  trail init                       set up .trail/ and the Claude skills here
  trail new goal <title>           each new command prints the name and path;
  trail new step <title> goal=<goal>   add name=<short-name> to pick the name
  trail new choice <title> [goal=<goal>]   without a goal it covers the whole project
  trail set <name> <k=v>...        change fields, e.g. status=doing; k= clears one,
                                   goal=<goal> moves a step or choice
  trail list [--all]               open work by goal; --all adds finished work
  trail worktrees [--all]          steps across all git worktrees, and where they disagree
  trail check                      report broken files; exits 1 if there are any

Step fields: needs, files, reason. Choice fields: replaces. Lists are comma separated.
${kindNames.map((kind) => `${kind} statuses: ${kinds[kind].statuses.join(', ')}`).join('\n')}`

const now = () => new Date().toISOString()

function assign(item: Item, pairs: string[]): void {
  for (const pair of pairs) {
    const equals = pair.indexOf('=')
    if (equals < 1) throw new Error(`Expected key=value, got "${pair}"`)
    const key = pair.slice(0, equals)
    if (['name', 'created', 'updated'].includes(key)) throw new Error(`${key} is managed by trail`)
    item.fields[key] = parseValue(key, pair.slice(equals + 1))
  }
}

// Removes key=value from the pairs and returns the value, or undefined when it is not there.
function take(pairs: string[], key: string): string | undefined {
  const index = pairs.findIndex((pair) => pair.startsWith(`${key}=`))
  return index < 0 ? undefined : pairs.splice(index, 1)[0].slice(key.length + 1).trim()
}

function placeIn(goal: string | undefined, kind: Kind, items: Item[]): string | undefined {
  if (kind === 'goal' && goal !== undefined) throw new Error('A goal cannot be inside another goal')
  if (kind === 'step' && !goal) throw new Error('A step needs goal=<goal>')
  if (goal && !items.some((item) => item.kind === 'goal' && item.name === goal)) throw new Error(`No goal named ${goal}`)
  return goal || undefined
}

function saveIfValid(item: Item, items: Item[]): void {
  const problems = check(items).filter((entry) => entry.item === item)
  if (problems.length) throw new Error(`Not saved: ${problems.map((entry) => entry.problem).join('; ')}`)
  save(item)
}

function init(): void {
  const root = process.cwd()
  mkdirSync(join(root, '.trail'), { recursive: true })
  const project = join(root, '.trail', 'project.md')
  if (!existsSync(project)) writeFileSync(project, `# ${basename(root)}\n\n## What it is\n\n## What it is not\n`)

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
Say what the project is, and is not, in .trail/project.md.
To make tracking a standing rule, add this line to CLAUDE.md or AGENTS.md:
  Track all work with the trail-track skill: create the step before starting it.`)
}

function create(kind: string | undefined, title: string | undefined, pairs: string[]): void {
  if (!kind || !kindNames.includes(kind as Kind) || !title?.trim()) throw new Error(`Usage: trail new <${kindNames.join('|')}> <title> [key=value]`)
  const type = kind as Kind
  const root = findRoot()
  const items = load(root)
  const goal = placeIn(take(pairs, 'goal'), type, items)
  const name = take(pairs, 'name') ?? newName(title, items)
  const item: Item = {
    kind: type,
    name,
    goal,
    path: pathOf(root, type, name, goal),
    fields: { title: parseValue('title', title), status: kinds[type].statuses[0], created: now(), updated: now() },
    body: type === 'goal' ? '\n## Outcome\n\n## Not included\n' : '\n',
    problems: [],
  }
  assign(item, pairs)
  saveIfValid(item, [...items, item])
  console.log(`${name}  ${relative(process.cwd(), item.path)}`)
}

function update(name: string | undefined, pairs: string[]): void {
  if (!name || !pairs.length) throw new Error('Usage: trail set <name> <key=value>...')
  const root = findRoot()
  const items = load(root)
  const item = items.find((entry) => entry.name === name)
  if (!item) throw new Error(`Nothing is named ${name}`)
  const oldPath = item.path
  const goal = take(pairs, 'goal')
  if (goal !== undefined) {
    item.goal = placeIn(goal, item.kind, items)
    item.path = pathOf(root, item.kind, name, item.goal)
    if (item.path !== oldPath && existsSync(item.path)) throw new Error(`${relative(process.cwd(), item.path)} already exists`)
  }
  assign(item, pairs)
  if (item.fields.status !== 'blocked') delete item.fields.reason
  item.fields.updated = now()
  saveIfValid(item, items)
  if (item.path !== oldPath) rmSync(oldPath)
  console.log(`${name}  ${item.fields.status}  ${item.fields.title}`)
}

const finished = (item: Item) => ['done', 'dropped'].includes(String(item.fields.status))
const byAge = (a: Item, b: Item) => String(a.fields.created).localeCompare(String(b.fields.created))

function list(all: boolean): void {
  const items = load(findRoot())
  const steps = items.filter((item) => item.kind === 'step').sort(byAge)
  const goals = items.filter((item) => item.kind === 'goal' && (all || !finished(item))).sort(byAge)
  const status = (name: string) => steps.find((step) => step.name === name)?.fields.status

  for (const goal of goals) {
    const group = steps.filter((step) => step.goal === goal.name)
    const counted = group.filter((step) => step.fields.status !== 'dropped')
    console.log(`\n${goal.name}: ${goal.fields.title}  ${counted.filter((step) => step.fields.status === 'done').length}/${counted.length} done`)
    const shown = group.filter((step) => all || !finished(step))
    const width = Math.max(0, ...shown.map((step) => step.name.length))
    for (const step of shown) {
      const waiting = asList(step.fields.needs).filter((name) => status(name) !== 'done')
      const note = step.fields.reason ? `  (${step.fields.reason})` : waiting.length && !finished(step) ? `  (waits for ${waiting.join(', ')})` : ''
      console.log(`  ${String(step.fields.status).padEnd(8)}${step.name.padEnd(width)}  ${step.fields.title}${note}`)
    }
  }
  if (!goals.length) console.log(items.some((item) => item.kind === 'goal') ? 'No open goals.' : 'Nothing tracked yet.')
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

  const copies = trees.flatMap((tree) => tree.items.filter((item) => item.kind === 'step').map((item) => ({ item, label: tree.label })))
    .sort((a, b) => byAge(a.item, b.item))
  // `updated` alone is not a disagreement.
  const parts = (item: Item): Record<string, unknown> => ({ ...item.fields, goal: item.goal, updated: '', notes: item.body })
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  console.log('\nSteps')
  for (const [name, group] of Map.groupBy(copies, (copy) => copy.item.name)) {
    const keys = [...new Set(group.flatMap((copy) => Object.keys(parts(copy.item))))]
    const differing = keys.filter((key) => group.some((copy) => !same(parts(copy.item)[key], parts(group[0].item)[key])))
    const versions = Map.groupBy(group, (copy) => JSON.stringify(differing.map((key) => parts(copy.item)[key] ?? null)))
    if (!all && !differing.length && finished(group[0].item)) continue
    if (differing.length) console.log(`  ${name} differs in ${differing.join(', ')}:`)
    for (const version of versions.values()) {
      const { item } = version[0]
      const labels = version.map((copy) => copy.label)
      console.log(`  ${differing.length ? '  ' : ''}${String(item.fields.status).padEnd(8)}${name}  ${item.fields.title}  [${labels.join(', ')}]`)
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
