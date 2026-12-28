import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { load, type Item } from './store.ts'

export type Worktree = {
  path: string
  label: string
  missing: boolean
  ahead: number
  behind: number
  changed: number
  ignored: boolean
  removable: boolean
  items: Item[]
}

// No optional locks: agents may be running git in these worktrees at the same time.
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['--no-optional-locks', '-C', cwd, ...args], { encoding: 'utf8', stdio: 'pipe', maxBuffer: 2 ** 28 })

// The first worktree is the main one. The others are compared with what it has checked out.
export function readWorktrees(root: string): Worktree[] {
  const prefix = git(root, 'rev-parse', '--show-prefix').trimEnd()
  const records = git(root, 'worktree', 'list', '--porcelain', '-z').split('\0\0').filter(Boolean)
    .map((record) => new Map(record.split('\0').map((line) => {
      const [key] = line.split(' ', 1)
      return [key, line.slice(key.length + 1)] as const
    })))
  const hasCommit = (head = '') => /[^0]/.test(head)
  const base = records[0].has('bare') ? git(records[0].get('worktree')!, 'rev-parse', 'HEAD').trim() : records[0].get('HEAD')

  return records.filter((record) => !record.has('bare')).map((record) => {
    const path = record.get('worktree')!
    const head = record.get('HEAD')
    const label = record.get('branch')?.replace('refs/heads/', '') ?? `detached:${basename(path)}`
    const comparable = hasCommit(base) && hasCommit(head)
    const [behind, ahead] = comparable ? git(root, 'rev-list', '--left-right', '--count', `${base}...${head}`).split('\t').map(Number) : [0, 0]
    const missing = !existsSync(path)
    const status = missing ? [] : git(path, 'status', '--porcelain', '--untracked-files=normal', '--ignored').split('\n').filter(Boolean)
    const changed = status.filter((line) => !line.startsWith('!!')).length
    return {
      path, label, missing, ahead, behind, changed,
      ignored: changed < status.length,
      removable: record !== records[0] && !missing && !record.has('locked') && comparable && !ahead && !changed,
      items: missing ? [] : load(join(path, prefix)),
    }
  })
}
