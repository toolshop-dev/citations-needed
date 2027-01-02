import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const ansibleDir = path.join(root, 'ansible')
const read = (file) => readFileSync(path.join(ansibleDir, file), 'utf8')
const readme = () => readFileSync(path.join(root, 'README.md'), 'utf8')
const hasTool = (name) => spawnSync(name, ['--version'], { encoding: 'utf8' }).status === 0
const skipNoPlaybook = hasTool('ansible-playbook') ? false : 'ansible-playbook is not on PATH'
const skipNoLint = hasTool('ansible-lint') ? false : 'ansible-lint is not on PATH'

// Every file under ansible/, as [relative path, text].
function ansibleFiles(dir = ansibleDir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return ansibleFiles(full)
    return [[path.relative(ansibleDir, full), readFileSync(full, 'utf8')]]
  })
}

// The text of one top-level section of site.yml (tasks or handlers), up to the next section.
function section(name) {
  const text = read('site.yml')
  const match = new RegExp(`^  ${name}:\\s*$`, 'm').exec(text)
  assert.ok(match, `site.yml needs a ${name}: section`)
  const rest = text.slice(match.index + match[0].length)
  const next = rest.search(/^  [a-z_]+:\s*$/m)
  return rest.slice(0, next === -1 ? undefined : next)
}

// Keywords Ansible accepts beside a task's module; the module is the one key left over.
const TASK_KEYWORDS = new Set(['name', 'notify', 'when', 'loop', 'become', 'become_user', 'register', 'tags', 'vars', 'changed_when', 'failed_when', 'ignore_errors'])

// Each task (or handler) as { name, module, text }, in playbook order.
function blocks(name) {
  return section(name)
    .split(/^    - name: /m)
    .slice(1)
    .map((raw) => {
      // Comment lines belong to no task; drop them so a comment never matches a module's text.
      const text = raw.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n')
      const keys = [...text.matchAll(/^ {6}([A-Za-z_][\w.]*):/gm)].map((m) => m[1]).filter((k) => !TASK_KEYWORDS.has(k))
      return { name: text.split('\n')[0].trim(), module: keys[0], text }
    })
}

const allBlocks = () => [...blocks('tasks'), ...blocks('handlers')]

function findBlock(module, predicate = () => true) {
  const found = allBlocks().filter((b) => b.module === module && predicate(b.text))
  assert.ok(found.length > 0, `no ${module} task matches`)
  return found
}

// The argv list of a command task, unquoted; null when the task has no argv.
function argvOf(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => /^ {8}argv:\s*$/.test(line))
  if (start === -1) return null
  const argv = []
  for (const line of lines.slice(start + 1)) {
    const item = /^ {10}- (.*?)\s*$/.exec(line)
    if (!item) break
    argv.push(item[1].replace(/^"(.*)"$/, '$1'))
  }
  return argv
}

// The list items under a top-level key in a YAML file, as text.
function listUnder(text, key) {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line.startsWith(`${key}:`))
  assert.notEqual(start, -1, `missing ${key}`)
  const items = []
  for (const line of lines.slice(start + 1)) {
    const item = /^\s+-\s+"?([^"\s]+)"?\s*$/.exec(line)
    if (!item) break
    items.push(item[1])
  }
  return items
}

test('inventory has a staging and a production group, one host each, with ansible_host in the inventory', () => {
  const inventory = read('inventory/hosts.yml')
  for (const group of ['staging', 'production']) {
    const start = inventory.indexOf(`    ${group}:`)
    assert.notEqual(start, -1, `inventory needs a ${group} group`)
    const after = inventory.slice(start + 1)
    const next = after.search(/^    [a-z_]+:\s*$/m)
    const body = after.slice(0, next === -1 ? undefined : next)
    const hosts = body.match(/^ {8}[\w.-]+:\s*$/gm) ?? []
    assert.equal(hosts.length, 1, `${group} needs exactly one host`)
    assert.match(body, /^ {10}ansible_host: 192\.0\.2\.\d+\s*$/m, `${group} host needs ansible_host as a documentation address`)
    assert.match(body, /^ {10}ansible_user: deploy\s*$/m, `${group} host needs ansible_user deploy`)
  }
})

test('no IPv4 or IPv6 address literal in ansible/ outside the inventory', () => {
  const ipv4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/
  const ipv6 = /(?:\b[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}\b|::[0-9a-f]/i
  const offenders = ansibleFiles()
    .filter(([file]) => file !== path.join('inventory', 'hosts.yml'))
    .filter(([, text]) => ipv4.test(text) || ipv6.test(text))
    .map(([file]) => file)
  assert.deepEqual(offenders, [])
})

test('deploy user: created with the docker group added at creation, authorized key from the operator key file', () => {
  const user = findBlock('ansible.builtin.user')[0]
  assert.match(user.text, /^ {8}name: "?\{\{ deploy_user \}\}"?\s*$/m)
  assert.match(user.text, /^ {8}groups: docker\s*$/m)
  assert.match(user.text, /^ {8}append: true\s*$/m)
  const key = findBlock('ansible.posix.authorized_key')[0]
  assert.match(key.text, /lookup\('ansible\.builtin\.file', operator_pubkey_path\)/)
  assert.match(key.text, /user: "?\{\{ deploy_user \}\}"?/)
  assert.match(read('group_vars/all.yml'), /^operator_pubkey_path: "~\/\.ssh\/id_ed25519\.pub"\s*$/m)
})

test('deploy sudoers drop-in is validated with visudo before it is installed', () => {
  const sudoers = findBlock('ansible.builtin.template', (text) => /dest: \/etc\/sudoers\.d\//.test(text))[0]
  assert.match(sudoers.text, /validate: \/usr\/sbin\/visudo -cf %s/)
  assert.match(read('templates/deploy-sudoers.j2'), /^\{\{ deploy_user \}\} ALL=\(ALL\) NOPASSWD:ALL\s*$/m)
})

test('ssh hardening drop-in: PermitRootLogin no, PasswordAuthentication no, validated with sshd -t, reloads ssh', () => {
  const sshd = findBlock('ansible.builtin.template', (text) => /dest: \/etc\/ssh\/sshd_config\.d\//.test(text))[0]
  assert.match(sshd.text, /validate: \/usr\/sbin\/sshd -t -f %s/)
  const handler = /notify: (.+)$/m.exec(sshd.text)
  assert.ok(handler, 'the sshd drop-in must notify a handler')
  const handlerBlock = blocks('handlers').find((b) => b.name === handler[1].trim())
  assert.ok(handlerBlock, `no handler named "${handler[1].trim()}"`)
  assert.equal(handlerBlock.module, 'ansible.builtin.systemd')
  assert.match(handlerBlock.text, /^ {8}name: ssh\s*$/m)
  assert.match(handlerBlock.text, /^ {8}state: reloaded\s*$/m)
  const settings = read('group_vars/all.yml')
  assert.match(settings, /^ {2}PermitRootLogin: "no"\s*$/m)
  assert.match(settings, /^ {2}PasswordAuthentication: "no"\s*$/m)
  assert.match(settings, /^ {2}KbdInteractiveAuthentication: "no"\s*$/m)
  assert.match(read('templates/sshd-baseline.conf.j2'), /\{% for key, value in sshd_settings\.items\(\) %\}/)
})

test('ufw: default deny incoming, enabled, allows exactly 22, 80 and 443 over tcp', () => {
  const ufw = findBlock('community.general.ufw')
  const text = ufw.map((b) => b.text).join('\n')
  assert.match(text, /^ {8}direction: incoming\s*$/m)
  assert.match(text, /^ {8}policy: deny\s*$/m)
  assert.match(text, /^ {8}state: enabled\s*$/m)
  const allows = text.match(/rule: allow/g) ?? []
  assert.equal(allows.length, 1, 'exactly one allow rule task')
  assert.doesNotMatch(text, /rule: (limit|reject)/)
  assert.match(text, /^ {8}proto: tcp\s*$/m)
  assert.match(text, /^ {8}port: "\{\{ item \}\}"\s*$/m)
  assert.match(text, /loop: "\{\{ ufw_allowed_ports \}\}"/)
  assert.deepEqual(listUnder(read('group_vars/all.yml'), 'ufw_allowed_ports'), ['22', '80', '443'])
})

test('ufw allows 22 before the ssh drop-in is installed', () => {
  const names = allBlocks()
  const ufwIndex = names.findIndex((b) => b.module === 'community.general.ufw' && /rule: allow/.test(b.text))
  const sshIndex = names.findIndex((b) => b.module === 'ansible.builtin.template' && /dest: \/etc\/ssh\/sshd_config\.d\//.test(b.text))
  assert.notEqual(ufwIndex, -1)
  assert.notEqual(sshIndex, -1)
  assert.ok(ufwIndex < sshIndex, 'the ufw allow task must come before the sshd drop-in task')
})

test('fail2ban: installed, enabled and started, with the sshd jail enabled', () => {
  const apt = findBlock('ansible.builtin.apt', (text) => /fail2ban/.test(text))
  assert.ok(apt.length > 0)
  const service = findBlock('ansible.builtin.systemd', (text) => /name: fail2ban/.test(text))[0]
  assert.match(service.text, /^ {8}enabled: true\s*$/m)
  assert.match(service.text, /^ {8}state: started\s*$/m)
  const jail = findBlock('ansible.builtin.template', (text) => /dest: \/etc\/fail2ban\/jail\.local/.test(text))[0]
  assert.match(jail.text, /notify: Restart fail2ban/)
  assert.match(read('templates/fail2ban-jail.local.j2'), /\[sshd\]\nenabled = true/)
})

test('unattended-upgrades: installed, with the daily list update and unattended upgrade periodic settings', () => {
  const apt = findBlock('ansible.builtin.apt', (text) => /unattended-upgrades/.test(text))
  assert.ok(apt.length > 0)
  const upgrades = findBlock('ansible.builtin.template', (text) => /dest: \/etc\/apt\/apt\.conf\.d\/20auto-upgrades/.test(text))
  assert.ok(upgrades.length > 0)
  const conf = read('templates/20auto-upgrades.j2')
  assert.match(conf, /^APT::Periodic::Update-Package-Lists "\{\{ apt_periodic_update_interval \}\}";\s*$/m)
  assert.match(conf, /^APT::Periodic::Unattended-Upgrade "\{\{ apt_periodic_unattended_upgrade \}\}";\s*$/m)
  const settings = read('group_vars/all.yml')
  assert.match(settings, /^apt_periodic_update_interval: "1"\s*$/m)
  assert.match(settings, /^apt_periodic_unattended_upgrade: "1"\s*$/m)
})

test('docker: docker.io and docker-compose-v2 from the Ubuntu archive, no Docker apt repository, docker enabled and started', () => {
  const apt = findBlock('ansible.builtin.apt', (text) => /docker\.io/.test(text))[0]
  assert.match(apt.text, /^ {8,}- docker\.io\s*$/m)
  assert.match(apt.text, /^ {8,}- docker-compose-v2\s*$/m)
  const service = findBlock('ansible.builtin.systemd', (text) => /name: docker\s*$/m.test(text))[0]
  assert.match(service.text, /^ {8}enabled: true\s*$/m)
  assert.match(service.text, /^ {8}state: started\s*$/m)
  for (const [file, text] of ansibleFiles()) {
    assert.doesNotMatch(text, /download\.docker\.com|docker\.com\/linux|apt_repository|signed-by/, `${file} adds a Docker apt repository`)
  }
})

test('playbook asserts Ubuntu before it changes anything, and updates apt before installing', () => {
  const names = allBlocks()
  assert.equal(names[0].module, 'ansible.builtin.assert')
  assert.match(names[0].text, /ansible_facts\['distribution'\] == 'Ubuntu'/)
  const update = names.findIndex((b) => b.module === 'ansible.builtin.apt' && /update_cache: true/.test(b.text))
  const install = names.findIndex((b) => b.module === 'ansible.builtin.apt' && /fail2ban/.test(b.text))
  assert.notEqual(update, -1)
  assert.ok(update < install, 'apt update must come before the package installs')
})

test('apt cache refresh reports no change, so a second run more than an hour later stays changed=0', () => {
  const refresh = findBlock('ansible.builtin.apt', (text) => /update_cache: true/.test(text))[0]
  assert.match(refresh.text, /^ {6}changed_when: false\s*$/m)
})

test('playbook has no shell, raw or script task, command only for the galaxy install and the swap tasks, and every task names an FQCN module', () => {
  assert.doesNotMatch(read('site.yml'), /^ {6}(ansible\.builtin\.)?(shell|raw|script)\s*:/m)
  for (const block of allBlocks()) {
    assert.ok(block.module, `task "${block.name}" has no module`)
    assert.match(block.module, /^[a-z_]+\.[a-z_]+\.[a-z_]+$/, `task "${block.name}" uses ${block.module}, not an FQCN`)
    assert.doesNotMatch(block.module, /\.(shell|raw|script)$/)
    if (block.module === 'ansible.builtin.command') {
      assert.ok(['ansible-galaxy', 'blkid', 'mkswap', 'swapon'].includes(argvOf(block.text)?.[0]), `task "${block.name}" runs a command outside the galaxy install and the swap tasks`)
    }
  }
})

test('pinned collections: ansible-galaxy installs the copied requirements system-wide, changed only when it installs', () => {
  const [galaxy] = findBlock('ansible.builtin.command', (text) => argvOf(text)?.[0] === 'ansible-galaxy')
  assert.deepEqual(argvOf(galaxy.text), [
    'ansible-galaxy', 'collection', 'install',
    '-r', '/usr/local/share/citations-needed/requirements.yml',
    '-p', '/usr/share/ansible/collections',
  ])
  assert.match(galaxy.text, /^ {6}register: galaxy\s*$/m)
  assert.match(galaxy.text, /^ {6}changed_when: "'Installing' in galaxy\.stdout"\s*$/m)
})

test('swap file settings live in group_vars: /swapfile, 2G, swappiness 10', () => {
  const settings = read('group_vars/all.yml')
  assert.match(settings, /^swap_file: \/swapfile\s*$/m)
  assert.match(settings, /^swap_file_size: 2G\s*$/m)
  assert.match(settings, /^swappiness: 10\s*$/m)
})

test('swap file is created with community.general.filesize, sized from swap_file_size, without force or sparse', () => {
  const [task] = findBlock('community.general.filesize')
  assert.match(task.text, /^ {8}path: "?\{\{ swap_file \}\}"?\s*$/m)
  assert.match(task.text, /^ {8}size: "?\{\{ swap_file_size \}\}"?\s*$/m)
  assert.match(task.text, /^ {8}force: false\s*$/m)
  assert.match(task.text, /^ {8}sparse: false\s*$/m)
  assert.doesNotMatch(task.text, /register:/, 'filesize resizes in place, so its result is not used')
})

test('swap file size is checked before anything changes: stat, then an assert refusing a different size, then filesize', () => {
  const [stat] = findBlock('ansible.builtin.stat')
  assert.match(stat.text, /^ {8}path: "?\{\{ swap_file \}\}"?\s*$/m)
  assert.match(stat.text, /^ {6}register: swap_file_before\s*$/m)
  const [check] = findBlock('ansible.builtin.assert', (text) => /swap_file_before/.test(text))
  assert.match(check.text, /swap_file_before\.stat\.exists/)
  assert.match(check.text, /swap_file_before\.stat\.size == \(swap_file_size \| human_to_bytes\)/)
  assert.match(check.text, /fail_msg:/)
  assert.match(check.text, /does not resize/)
  assert.match(check.text, /swapoff/)
  const names = allBlocks()
  const statIndex = names.findIndex((b) => b.module === 'ansible.builtin.stat' && /swap_file_before/.test(b.text))
  const assertIndex = names.findIndex((b) => b.module === 'ansible.builtin.assert' && /swap_file_before/.test(b.text))
  const fileIndex = names.findIndex((b) => b.module === 'community.general.filesize')
  assert.ok(statIndex < assertIndex, 'the stat must come before the assert')
  assert.ok(assertIndex < fileIndex, 'the assert must come before the filesize task')
})

test('swap file is mode 0600 and owned by root', () => {
  const [task] = findBlock('ansible.builtin.file', (text) => /path: "?\{\{ swap_file \}\}"?/.test(text))
  assert.match(task.text, /^ {8}owner: root\s*$/m)
  assert.match(task.text, /^ {8}group: root\s*$/m)
  assert.match(task.text, /^ {8}mode: "0600"\s*$/m)
})

test('swap commands are argv tasks: blkid, guarded mkswap, swapon --show, guarded swapon; with the galaxy install, exactly five command tasks', () => {
  assert.equal(allBlocks().filter((b) => b.module === 'ansible.builtin.command').length, 5)
  const [blkid] = findBlock('ansible.builtin.command', (text) => argvOf(text)?.[0] === 'blkid')
  assert.deepEqual(argvOf(blkid.text), ['blkid', '-p', '-s', 'TYPE', '-o', 'value', '{{ swap_file }}'])
  assert.match(blkid.text, /^ {6}register: swap_signature\s*$/m)
  assert.match(blkid.text, /^ {6}changed_when: false\s*$/m)
  assert.match(blkid.text, /^ {6}failed_when: false\s*$/m)
  const [mkswap] = findBlock('ansible.builtin.command', (text) => argvOf(text)?.[0] === 'mkswap')
  assert.deepEqual(argvOf(mkswap.text), ['mkswap', '{{ swap_file }}'])
  assert.match(mkswap.text, /^ {6}when: swap_signature\.stdout != 'swap'\s*$/m)
  const [list] = findBlock('ansible.builtin.command', (text) => argvOf(text)?.[1] === '--show=NAME')
  assert.deepEqual(argvOf(list.text), ['swapon', '--show=NAME', '--noheadings'])
  assert.match(list.text, /^ {6}register: active_swap\s*$/m)
  assert.match(list.text, /^ {6}changed_when: false\s*$/m)
  const [enable] = findBlock('ansible.builtin.command', (text) => argvOf(text)?.[0] === 'swapon' && argvOf(text)?.[1] === '{{ swap_file }}')
  assert.deepEqual(argvOf(enable.text), ['swapon', '{{ swap_file }}'])
  assert.match(enable.text, /^ {6}when: swap_file not in active_swap\.stdout_lines\s*$/m)
})

test('fstab entry: ansible.posix.mount with state present, fstype swap, opts sw, src swap_file', () => {
  const [mount] = findBlock('ansible.posix.mount')
  assert.match(mount.text, /^ {8}name: none\s*$/m)
  assert.match(mount.text, /^ {8}src: "?\{\{ swap_file \}\}"?\s*$/m)
  assert.match(mount.text, /^ {8}fstype: swap\s*$/m)
  assert.match(mount.text, /^ {8}opts: sw\s*$/m)
  assert.match(mount.text, /^ {8}dump: 0\s*$/m)
  assert.match(mount.text, /^ {8}passno: 0\s*$/m)
  assert.match(mount.text, /^ {8}state: present\s*$/m)
})

test('swappiness: ansible.posix.sysctl sets vm.swappiness from group_vars, in a sysctl.d file, applied live', () => {
  const [sysctl] = findBlock('ansible.posix.sysctl')
  assert.match(sysctl.text, /^ {8}name: vm\.swappiness\s*$/m)
  assert.match(sysctl.text, /^ {8}value: "?\{\{ swappiness \}\}"?\s*$/m)
  assert.match(sysctl.text, /^ {8}sysctl_file: \/etc\/sysctl\.d\/99-swappiness\.conf\s*$/m)
  assert.match(sysctl.text, /^ {8}sysctl_set: true\s*$/m)
  assert.match(sysctl.text, /^ {8}reload: true\s*$/m)
  assert.match(sysctl.text, /^ {8}state: present\s*$/m)
})

test('swap tasks run in order: size check, create file, chmod, blkid, mkswap, fstab, active list, swapon, swappiness', () => {
  const names = allBlocks()
  const at = (pred, what) => {
    const i = names.findIndex(pred)
    assert.notEqual(i, -1, `no ${what} task`)
    return i
  }
  const steps = [
    at((b) => b.module === 'ansible.builtin.stat' && /swap_file_before/.test(b.text), 'stat'),
    at((b) => b.module === 'ansible.builtin.assert' && /swap_file_before/.test(b.text), 'size assert'),
    at((b) => b.module === 'community.general.filesize', 'filesize'),
    at((b) => b.module === 'ansible.builtin.file' && /swap_file/.test(b.text), 'chmod'),
    at((b) => argvOf(b.text)?.[0] === 'blkid', 'blkid'),
    at((b) => argvOf(b.text)?.[0] === 'mkswap', 'mkswap'),
    at((b) => b.module === 'ansible.posix.mount', 'fstab mount'),
    at((b) => argvOf(b.text)?.[1] === '--show=NAME', 'active list'),
    at((b) => argvOf(b.text)?.[0] === 'swapon' && argvOf(b.text)?.[1] === '{{ swap_file }}', 'swapon'),
    at((b) => b.module === 'ansible.posix.sysctl', 'sysctl'),
  ]
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i - 1] < steps[i], `swap task ${i - 1} must come before swap task ${i}`)
  }
})

test('README has a Provisioning the host section before Deploying to Scaleway, with the root first run and the deploy re-run', () => {
  const text = readme()
  const start = text.indexOf('## Provisioning the host')
  assert.notEqual(start, -1, 'missing Provisioning the host section')
  const scaleway = text.indexOf('## Deploying to Scaleway')
  assert.ok(scaleway > start, 'Provisioning the host must come before Deploying to Scaleway')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next)
  assert.match(section, /ansible-playbook -i inventory\/hosts\.yml site\.yml -e ansible_user=root/)
  assert.match(section, /ansible-playbook -i inventory\/hosts\.yml site\.yml/)
  assert.match(section, /staging/)
  assert.match(section, /production/)
  assert.match(section, /ansible-galaxy collection install -r ansible\/requirements\.yml/)
})

test('README Provisioning the host says the host gets a 2 GB swap file at /swapfile', () => {
  const text = readme()
  const start = text.indexOf('## Provisioning the host')
  const section = text.slice(start, text.indexOf('\n## ', start + 1))
  assert.match(section, /swap file/)
  assert.match(section, /\/swapfile/)
  assert.match(section, /2 GB/)
})

test('README says a different swap size on an existing host is refused by the playbook, not resized', () => {
  const text = readme()
  const start = text.indexOf('## Provisioning the host')
  const section = text.slice(start, text.indexOf('\n## ', start + 1))
  assert.match(section, /created once/)
  assert.match(section, /refuses|refused/)
  assert.match(section, /not (applied|resized)/)
  assert.match(section, /remove the file by hand/)
})

test('ansible-playbook --syntax-check passes on ansible/', { skip: skipNoPlaybook }, () => {
  const result = spawnSync('ansible-playbook', ['-i', 'inventory/hosts.yml', 'site.yml', '--syntax-check'], {
    cwd: ansibleDir,
    encoding: 'utf8',
    env: { ...process.env, ANSIBLE_CONFIG: path.join(ansibleDir, 'ansible.cfg') },
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

test('ansible-lint passes on ansible/', { skip: skipNoLint }, () => {
  const result = spawnSync('ansible-lint', ['ansible'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ANSIBLE_CONFIG: path.join(ansibleDir, 'ansible.cfg') },
  })
  assert.equal(result.status, 0, result.stdout + result.stderr)
})
