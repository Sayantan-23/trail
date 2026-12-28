import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'

const cli = join(import.meta.dirname, '..', 'src', 'cli.ts')

function project(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'trail-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const run = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' })
    return { status, out: stdout + stderr }
  }
  const add = (...args: string[]) => {
    const { status, out } = run('new', ...args)
    assert.equal(status, 0, out)
    const [id, path] = out.trim().split('  ')
    return { id, path: join(dir, path) }
  }
  assert.equal(run('init').status, 0)
  return { dir, run, add }
}

test('a task keeps its title and body through status changes', (t) => {
  const { run, add } = project(t)
  const task = add('task', 'Fix: "quotes", [brackets] & a=b')
  appendFileSync(task.path, 'Notes\n---\nmore: notes\n')
  assert.equal(run('set', task.id, 'status=doing').status, 0)
  const text = readFileSync(task.path, 'utf8')
  assert.match(text, /title: Fix: "quotes", \[brackets\] & a=b\n/)
  assert.ok(text.endsWith('Notes\n---\nmore: notes\n'))
  assert.equal(run('check').status, 0)
})

test('invalid changes are refused and leave the file alone', (t) => {
  const { run, add } = project(t)
  const first = add('task', 'First')
  const second = add('task', 'Second', `needs=${first.id}`)
  const before = readFileSync(first.path, 'utf8')
  for (const change of ['status=finished', 'status=blocked', 'milestone=m-nope', `needs=${second.id}`, 'colour=red', 'id=t-1', 'title=', 'title=a\nstatus: done']) {
    assert.equal(run('set', first.id, change).status, 1, change)
  }
  assert.equal(readFileSync(first.path, 'utf8'), before)
  assert.equal(run('new', 'task', 'Third', 'needs=t-nope').status, 1)
  assert.equal(readdirSync(join(first.path, '..')).length, 2)
})

test('unblocking clears the reason', (t) => {
  const { run, add } = project(t)
  const task = add('task', 'Wait')
  assert.equal(run('set', task.id, 'status=blocked', 'reason=needs a key').status, 0)
  assert.match(run('list').out, /needs a key/)
  run('set', task.id, 'status=doing')
  assert.doesNotMatch(readFileSync(task.path, 'utf8'), /reason/)
})

test('check reports hand-made damage', (t) => {
  const { dir, run, add } = project(t)
  const task = add('task', 'Real')
  writeFileSync(join(dir, '.trail/tasks/copy.md'), readFileSync(task.path))
  writeFileSync(join(dir, '.trail/tasks/plain.md'), 'no header')
  const { status, out } = run('check')
  assert.equal(status, 1)
  assert.match(out, /also used by/)
  assert.match(out, /missing the --- header/)
})

test('list groups by milestone, counts progress and shows waiting work', (t) => {
  const { run, add } = project(t)
  const milestone = add('milestone', 'Launch')
  const first = add('task', 'First', `milestone=${milestone.id}`)
  add('task', 'Second', `milestone=${milestone.id}`, `needs=${first.id}`)
  assert.match(run('list').out, new RegExp(`waits for ${first.id}`))
  run('set', first.id, 'status=done')
  const { out } = run('list')
  assert.match(out, /Launch {2}1\/2 done/)
  assert.doesNotMatch(out, /First|waits for/)
})

test('running init again keeps edited skills', (t) => {
  const { dir, run } = project(t)
  const skill = join(dir, '.claude/skills/trail-track/SKILL.md')
  writeFileSync(skill, 'mine')
  assert.match(run('init').out, /kept your/)
  assert.equal(readFileSync(skill, 'utf8'), 'mine')
})
