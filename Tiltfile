# Runs the stack defined in compose.yaml. Copy .env.example to .env first.
# The database publishes no host port in this stack; compose.dev.yaml adds one for local development.

# POSTGRES_PASSWORD goes into DATABASE_URL unescaped, so only characters that are safe in a URL are allowed.
# Compose does not check this, so this guard does. It runs when Tilt loads the Tiltfile.
SAFE_PASSWORD_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'

# Keys the stack needs from .env. Optional keys (ANTHROPIC_API_KEY, PIPELINE_*, PORT, WEB_DIST_DIR) are not listed.
# scripts/docker-stack.test.mjs and server/test/docs.test.ts keep this list in step with .env.example.
REQUIRED_KEYS = ['POSTGRES_PASSWORD', 'WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'APP_ORIGIN', 'WORKOS_COOKIE_PASSWORD']

# Reads a .env value the way Compose does: a quoted value is taken up to its closing quote, and
# an unquoted value loses an inline comment that starts after a space (" #").
def env_value(raw):
    value = raw.strip()
    if value != '' and value[0] in ['"', "'"]:
        end = value.find(value[0], 1)
        if end > 0:
            return value[1:end]
    if raw[:1] in [' ', '\t'] and value.startswith('#'):
        return ''
    i = value.find(' #')
    if i >= 0:
        value = value[:i]
    return value.strip()

values = {}
for line in str(read_file('.env', default='')).splitlines():
    stripped = line.strip()
    if stripped == '' or stripped.startswith('#') or '=' not in stripped:
        continue
    key, raw = stripped.split('=', 1)
    key = key.strip()
    if key.startswith('export ') or key.startswith('export\t'):
        key = key[len('export'):].strip()
    values[key] = env_value(raw)

missing = [key for key in REQUIRED_KEYS if values.get(key, '') == '']
if missing:
    fail('Missing or empty in .env: %s. To fix it, copy .env.example to .env again, then add the keys listed.' % ', '.join(missing))

password = values['POSTGRES_PASSWORD']
for ch in password.elems():
    if ch not in SAFE_PASSWORD_CHARS:
        fail('POSTGRES_PASSWORD in .env may only contain letters, digits and - . _ ~ because it goes into DATABASE_URL.')

# The Portless names for this checkout. A worker's worktree uses its worker ID (HERDR_WORKSPACE_ID) as the first
# label, so each worker gets its own names. The worker goes first so the WorkOS wildcard can be the furthest subdomain:
#   main:   app.citations-needed and storybook.citations-needed
#   worker: <worker>.app.citations-needed and <worker>.storybook.citations-needed
# The names are served over https on the portless system service's port 443, so the URLs have no port.
PORTLESS_BASE = 'citations-needed'
PORTLESS_PORT = '443'
# A worker ID becomes part of a Portless name and of a shell command (Tilt runs serve_cmd through sh -c), so it
# must start with a lowercase w, then uppercase letters or digits. Every live herdr ID has this form (w0, w1, wW,
# wX, ...). Lowercase after the w is refused because Portless lowercases names, so 'wp' and 'wP' would collide.
# Hyphens and every other character are refused too.
WORKER_FIRST = 'w'
WORKER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
# Outside a git checkout both are empty, which counts as the main checkout.
git_dir = str(local('git rev-parse --git-dir 2>/dev/null || true', quiet=True)).strip()
git_common_dir = str(local('git rev-parse --git-common-dir 2>/dev/null || true', quiet=True)).strip()
worker = os.getenv('HERDR_WORKSPACE_ID', '')
if git_dir == git_common_dir:
    name_prefix = ''
elif worker:
    if worker[0] != WORKER_FIRST:
        fail('HERDR_WORKSPACE_ID must start with a lowercase w, then uppercase letters or digits, because it becomes part of a portless name and a shell command.')
    for ch in worker[1:].elems():
        if ch not in WORKER_CHARS:
            fail('HERDR_WORKSPACE_ID must start with a lowercase w, then uppercase letters or digits, because it becomes part of a portless name and a shell command.')
    name_prefix = worker + '.'
else:
    name_prefix = None
# The main checkout's origin is the app. name over https, with no port.
MAIN_ORIGIN = 'https://app.citations-needed.localhost'
app_name = (name_prefix + 'app.' + PORTLESS_BASE) if name_prefix != None else None
storybook_name = (name_prefix + 'storybook.' + PORTLESS_BASE) if name_prefix != None else None
# Every checkout's app takes its own origin through compose.yaml's APP_ORIGIN override, so .env's value is not used
# under Tilt. The origin is also where sign-out returns (<origin>/login); the sign-out redirect must be registered in WorkOS.
if git_dir == git_common_dir:
    origin = MAIN_ORIGIN
elif app_name:
    origin = 'https://%s.localhost' % app_name
else:
    origin = ''
os.putenv('PORTLESS_ORIGIN', origin)
# The scripts read the proxy port from the environment, so Tilt sets it. Under Tilt, a stray PORTLESS_PORT in the shell cannot override it, because os.putenv applies only to the scripts Tilt starts.
os.putenv('PORTLESS_PORT', PORTLESS_PORT)

# The app's host port comes from scripts/app-port.sh: the port a running app already publishes, else the first free
# 127.0.0.1 port from 3100 up. compose.yaml publishes the app on it, so the app keeps its port while its container
# runs (the portless alias stays valid), and two checkouts running Tilt do not share one. It is set before
# docker_compose reads compose.yaml. The script fails the load if nc is missing.
app_port = str(local('scripts/app-port.sh', quiet=True)).strip()
os.putenv('APP_HOST_PORT', app_port)

docker_compose('compose.yaml')

dc_resource('db', labels=['data'])
dc_resource('migrate', resource_deps=['db'], labels=['data'])
if app_name:
    app_url = 'https://%s.localhost' % app_name
    storybook_url = 'https://%s.localhost' % storybook_name
    dc_resource('app', resource_deps=['migrate'], links=[app_url], labels=['app'])
    # portless-alias.sh --watch keeps running and re-aliases the name whenever the app's port changes (for example
    # after the app container is recreated), so the name does not go stale. A one-shot run would not see that change.
    local_resource('portless', serve_cmd='scripts/portless-alias.sh --watch ' + app_name, resource_deps=['app'], links=[app_url], labels=['app'])
    # storybook.sh picks the first free port from 6006 and registers storybook_name at that port, so a restart
    # that moves Storybook also moves its alias. It takes the full name, so the alias is exactly that name.
    local_resource('storybook', serve_cmd='scripts/storybook.sh ' + storybook_name, links=[storybook_url], labels=['app'])
else:
    dc_resource('app', resource_deps=['migrate'], labels=['app'])
    local_resource('portless', 'echo "This worktree has no HERDR_WORKSPACE_ID, so it has no portless name." >&2; exit 1', resource_deps=['app'], labels=['app'])
    # Without a name, storybook.sh runs Storybook on the free port and registers no alias.
    local_resource('storybook', serve_cmd='scripts/storybook.sh', labels=['app'])

# db-reset clears this checkout's database and seeds it again (scripts/db-reset.sh). It is manual: a reload does not run it.
# It stops the app and migrate resources, which are started again from the UI.
if git_dir == git_common_dir:
    # On the main checkout, db-reset is a nav button with requires_confirmation, so the first click only asks and the
    # second click runs it. Tilt's built-in button API is used directly (no extension to fetch). The label names the
    # checkout and its pgdata volume. The compose project name is the checkout's basename, lowercased, with only
    # [a-z0-9_-] kept (Compose's rule). The script refuses unless the project it finds is the one named here.
    checkout_name = config.main_dir.rstrip('/').split('/')[-1]
    project_name = ''
    for ch in checkout_name.lower().elems():
        if ch in 'abcdefghijklmnopqrstuvwxyz0123456789_-':
            project_name += ch
    # Compose also strips leading _ and - from the project name, so the label and --project name the volume Compose made.
    project_name = project_name.lstrip('_-')
    v1alpha1.ui_button(
        name='db-reset',
        location={'component_type': 'Global', 'component_id': 'nav'},
        text='Reset database: clears checkout %s and volume %s_pgdata' % (checkout_name, project_name),
        icon_name='delete_forever',
        annotations={},
        inputs=[],
        disabled=False,
        requires_confirmation=True,
    )
    v1alpha1.cmd(
        name='btn-db-reset',
        annotations={'tilt.dev/resource': '(Tiltfile)', 'tilt.dev/log-span-id': 'cmd:db-reset'},
        args=['scripts/db-reset.sh', '--confirmed', '--project', project_name],
        dir=config.main_dir,
        env=[],
        start_on=v1alpha1.start_on_spec(ui_buttons=['db-reset']),
    )
else:
    # A worktree's db-reset is a manual resource, with no confirmation.
    local_resource('db-reset', cmd='scripts/db-reset.sh', trigger_mode=TRIGGER_MODE_MANUAL, auto_init=False, labels=['data'])
