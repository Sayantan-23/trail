import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
    const [name, path] = out.trim().split('  ')
    return { name, path: join(dir, path) }
  }
  assert.equal(run('init').status, 0)
  add('goal', 'Launch')
  return { dir, run, add }
}

test('a task keeps its title and body through status changes', (t) => {
  const { run, add } = project(t)
  const task = add('step', 'Fix: "quotes", [brackets] & a=b', 'goal=launch')
  appendFileSync(task.path, 'Notes\n---\nmore: notes\n')
  assert.equal(run('set', task.name, 'status=doing').status, 0)
  const text = readFileSync(task.path, 'utf8')
  assert.match(text, /title: Fix: "quotes", \[brackets\] & a=b\n/)
  assert.ok(text.endsWith('Notes\n---\nmore: notes\n'))
  assert.equal(run('check').status, 0)
})

test('invalid changes are refused and leave the file alone', (t) => {
  const { run, add } = project(t)
  const first = add('step', 'First', 'goal=launch')
  const second = add('step', 'Second', 'goal=launch', `needs=${first.name}`)
  const before = readFileSync(first.path, 'utf8')
  for (const change of ['status=finished', 'status=blocked', 'goal=nope', `needs=${second.name}`, 'colour=red', 'name=other', 'title=', 'title=a\nstatus: done']) {
    assert.equal(run('set', first.name, change).status, 1, change)
  }
  assert.equal(readFileSync(first.path, 'utf8'), before)
  assert.equal(run('new', 'step', 'Third', 'goal=launch', 'needs=nope').status, 1)
  assert.equal(readdirSync(join(first.path, '..')).length, 2)
})

test('unblocking clears the reason', (t) => {
  const { run, add } = project(t)
  const task = add('step', 'Wait', 'goal=launch')
  assert.equal(run('set', task.name, 'status=blocked', 'reason=needs a key').status, 0)
  assert.match(run('list').out, /needs a key/)
  run('set', task.name, 'status=doing')
  assert.doesNotMatch(readFileSync(task.path, 'utf8'), /reason/)
})

test('check reports hand-made damage', (t) => {
  const { dir, run, add } = project(t)
  const task = add('step', 'Real', 'goal=launch')
  mkdirSync(join(dir, '.trail/empty/steps'), { recursive: true })
  writeFileSync(join(dir, '.trail/empty/steps/real.md'), readFileSync(task.path))
  writeFileSync(join(dir, '.trail/launch/steps/plain.md'), 'no header')
  const { status, out } = run('check')
  assert.equal(status, 1)
  assert.match(out, /also used by/)
  assert.match(out, /missing the --- header/)
  assert.match(out, /empty\/goal\.md: file is missing/)
})

test('list groups by goal, counts progress and shows waiting work', (t) => {
  const { run, add } = project(t)
  const first = add('step', 'First', 'goal=launch')
  add('step', 'Second', 'goal=launch', `needs=${first.name}`)
  assert.match(run('list').out, /waits for first/)
  run('set', first.name, 'status=done')
  const { out } = run('list')
  assert.match(out, /launch: Launch {2}1\/2 done/)
  assert.doesNotMatch(out, /First|waits for/)
})

test('names come from titles, stay unique and cannot leave the folder', (t) => {
  const { run, add } = project(t)
  assert.equal(add('step', 'Add: a "login" page!', 'goal=launch').name, 'add-a-login-page')
  assert.equal(add('step', 'Add a login page', 'goal=launch').name, 'add-a-login-page-2')
  assert.equal(add('step', 'A long title', 'goal=launch', 'name=short').name, 'short')
  assert.equal(add('goal', 'Choices').name, 'choices-2')
  for (const name of ['short', 'choices', '../out', 'Upper', '']) {
    assert.equal(run('new', 'goal', 'Title', `name=${name}`).status, 1, name)
  }
  assert.equal(run('new', 'step', 'No goal').status, 1)
  assert.equal(run('new', 'step', 'Bad goal', 'goal=../launch').status, 1)
  assert.equal(run('check').status, 0)
})

test('steps and choices move between goals and keep their notes', (t) => {
  const { dir, run, add } = project(t)
  add('goal', 'Later')
  const step = add('step', 'Move me', 'goal=launch')
  appendFileSync(step.path, 'Notes\n')
  assert.equal(run('set', step.name, 'goal=later').status, 0)
  assert.equal(existsSync(step.path), false)
  assert.match(readFileSync(join(dir, '.trail/later/steps/move-me.md'), 'utf8'), /Notes\n$/)
  assert.equal(run('set', step.name, 'goal=').status, 1)
  const choice = add('choice', 'Use files', 'goal=launch')
  assert.equal(run('set', choice.name, 'goal=').status, 0)
  assert.ok(existsSync(join(dir, '.trail/choices/use-files.md')))
  assert.equal(run('check').status, 0)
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
  const shared = add('step', 'Shared', 'goal=launch')
  const split = add('step', 'Split', 'goal=launch')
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
  assert.match(out, new RegExp(`todo +${shared.name} {2}Shared {2}\\[main, feat, held, idle\\]`))
  assert.match(out, new RegExp(`${split.name} differs in status:\n +todo .*\\[main, held, idle\\]\n +doing .*\\[feat\\]`))
})
