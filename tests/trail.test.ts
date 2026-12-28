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

test('worktrees shows git state and every version of a task', (t) => {
  const { dir, run, add } = project(t)
  const git = (...args: string[]) => {
    const { status, stderr } = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' })
    assert.equal(status, 0, stderr)
  }
  const shared = add('task', 'Shared')
  const split = add('task', 'Split')
  writeFileSync(join(dir, '.gitignore'), 'trees\n')
  git('init', '-q', '-b', 'main')
  assert.match(run('worktrees').out, /main {2}\d+ uncommitted/, 'works before the first commit')
  git('add', '.')
  git('commit', '-qm', 'one')
  for (const name of ['feat', 'idle', 'gone', 'held']) git('worktree', 'add', '-q', '-b', name, `trees/${name}`)
  git('worktree', 'lock', 'trees/held')
  rmSync(join(dir, 'trees/gone'), { recursive: true })

  const feat = join(dir, 'trees/feat')
  const copy = split.path.replace(dir, feat)
  writeFileSync(copy, readFileSync(copy, 'utf8').replace('status: todo', 'status: doing'))
  git('-C', feat, 'commit', '-qam', 'two')
  writeFileSync(join(feat, 'new.txt'), '')
  git('commit', '-q', '--allow-empty', '-m', 'three')

  const { status, out } = run('worktrees')
  assert.equal(status, 0, out)
  assert.match(out, /^main {2}clean\n/m)
  assert.match(out, /^feat {2}1 behind, 1 ahead, 1 uncommitted\n/m)
  assert.match(out, /^idle {2}1 behind, clean, looks safe to remove\n/m)
  assert.match(out, /^gone {2}1 behind, folder is missing\n/m)
  assert.match(out, /^held {2}1 behind, clean\n/m)
  assert.match(out, new RegExp(`todo +${shared.id} {2}Shared {2}\\[main, feat, held, idle\\]`))
  assert.match(out, new RegExp(`${split.id} differs in status:\n +todo .*\\[main, held, idle\\]\n +doing .*\\[feat\\]`))
})
