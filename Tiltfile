# Runs the stack defined in compose.yaml. Copy .env.example to .env first.
# The database publishes no host port in this stack; compose.dev.yaml adds one for local development.

# POSTGRES_PASSWORD goes into DATABASE_URL unescaped, so only characters that are safe in a URL are allowed.
# Compose does not check this, so this guard does. It runs when Tilt loads the Tiltfile.
SAFE_PASSWORD_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'

# Keys the stack needs from .env. Optional keys (ANTHROPIC_API_KEY, PIPELINE_*, PORT, WEB_DIST_DIR) are not listed.
# scripts/docker-stack.test.mjs and server/test/docs.test.ts keep this list in step with .env.example.
REQUIRED_KEYS = ['POSTGRES_PASSWORD', 'WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'WORKOS_REDIRECT_URI', 'WORKOS_COOKIE_PASSWORD']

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

# The portless name for this checkout. The main checkout binds the bare name. A worker's worktree binds its
# worker ID (HERDR_WORKSPACE_ID), so each worker gets http://<worker>.citations-needed.localhost:1355.
PORTLESS_BASE = 'citations-needed'
PORTLESS_PORT = '1355'
# Outside a git checkout both are empty, which counts as the main checkout.
git_dir = str(local('git rev-parse --git-dir 2>/dev/null || true', quiet=True)).strip()
git_common_dir = str(local('git rev-parse --git-common-dir 2>/dev/null || true', quiet=True)).strip()
worker = os.getenv('HERDR_WORKSPACE_ID', '')
if git_dir == git_common_dir:
    portless_name = PORTLESS_BASE
elif worker:
    portless_name = worker + '.' + PORTLESS_BASE
else:
    portless_name = None
# A worktree's app returns to its own callback, through compose.yaml's WORKOS_REDIRECT_URI override.
# The main checkout leaves it empty, so the value in .env applies.
os.putenv('PORTLESS_CALLBACK', ('http://%s.localhost:%s/callback' % (portless_name, PORTLESS_PORT)) if git_dir != git_common_dir and portless_name else '')

docker_compose('compose.yaml')

dc_resource('db', labels=['data'])
dc_resource('migrate', resource_deps=['db'], labels=['data'])
if portless_name:
    portless_url = 'http://%s.localhost:%s' % (portless_name, PORTLESS_PORT)
    dc_resource('app', resource_deps=['migrate'], links=[portless_url], labels=['app'])
    local_resource('portless', 'scripts/portless-alias.sh ' + portless_name, resource_deps=['app'], links=[portless_url], labels=['app'])
else:
    dc_resource('app', resource_deps=['migrate'], labels=['app'])
    local_resource('portless', 'echo "This worktree has no HERDR_WORKSPACE_ID, so it has no portless name." >&2; exit 1', resource_deps=['app'], labels=['app'])
