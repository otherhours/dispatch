// Optional offline import. Data directories and the previous installation stay untouched.
import { constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { parseArgs } from 'node:util'

function check(ok, reason) { if (!ok) throw new Error(reason) }
function regular(file, max) {
  let fd
  try { fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK) }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error }
  try {
    const st = fstatSync(fd)
    check(st.isFile() && st.size <= max, 'Invalid input')
    return JSON.parse(readFileSync(fd, 'utf8'))
  } finally { closeSync(fd) }
}

function main() {
  const { values } = parseArgs({ options: { apply: { type: 'boolean' }, home: { type: 'string' } } })
  const home = values.home ?? process.env.PASEO_HOME ?? join(homedir(), '.paseo')
  check(isAbsolute(home), 'Use an absolute Paseo home.')
  const prefs = join(home, 'plugin-settings')
  const target = join(prefs, 'otherhours-dispatch')
  const from = join(prefs, 'personal-assistants')
  for (const directory of [prefs, from]) check(lstatSync(directory).isDirectory(), 'Expected a settings directory.')
  const load = (id, allowed) => {
    const record = regular(join(from, id + '.json'), 64000)
    if (record === undefined) return undefined
    check(record?.version === 1 && record.values && typeof record.values === 'object' &&
      !Array.isArray(record.values) && Object.keys(record.values).every(k => allowed.includes(k)), 'Unsupported setting')
    return record.values
  }
  const flags = ['approveSkillChanges', 'approveTaskChanges', 'approveMcpChanges']
  const approvals = load('approvals', [...flags, 'globalContext', 'autoExtractMemories', 'memorySameProviderOnly'])
  const context = load('global-context', ['instructions'])
  if (!approvals && !context) return console.log('No preferences to import.')
  const output = { autoExtractMemories: false, memorySameProviderOnly: true }
  for (const key of flags) {
    if (approvals?.[key] === undefined) continue
    check(typeof approvals[key] === 'boolean', 'Invalid approval')
    output[key] = approvals[key]
  }
  const instructions = approvals?.globalContext ?? context?.instructions
  if (instructions !== undefined) {
    check(typeof instructions === 'string' && instructions.length <= 4000, 'Invalid instructions')
    output.globalContext = instructions
  }
  console.log('Import approval choices' + (instructions ? ' and shared instructions' : '') + '. Automatic memory extraction will stay off.')
  if (!values.apply) return console.log('Preview only. Stop the host and add --apply to import once.')
  const config = regular(join(home, 'config.json'), 4 * 1024 * 1024)
  check(config?.plugins && typeof config.plugins === 'object' && !Array.isArray(config.plugins), 'Check the host configuration.')
  for (const id of ['personal-assistants', 'otherhours-dispatch']) {
    if (Object.hasOwn(config.plugins, id)) check(config.plugins[id]?.enabled === false, 'Disable both plugins before importing.')
  }
  try { mkdirSync(target, { mode: 0o700 }) }
  catch (error) { if (error.code !== 'EEXIST') throw error }
  check(lstatSync(target).isDirectory(), 'Expected a settings directory.')
  writeFileSync(join(target, 'approvals.json'), JSON.stringify({ version: 1, values: output }), { mode: 0o600, flag: 'wx' })
  console.log('Imported preferences. Review them before using an assistant.')
}

try { main() } catch {
  console.error('Import stopped. Check the Paseo home, disabled plugins and settings files. Existing preferences cannot be overwritten.')
  process.exitCode = 1
}
