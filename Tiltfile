# Runs the stack defined in compose.yaml. Copy .env.example to .env first.
# The database publishes no host port in this stack; compose.dev.yaml adds one for local development.

# POSTGRES_PASSWORD goes into DATABASE_URL unescaped, so only characters that are safe in a URL are allowed.
# Compose does not check this, so this guard does. It runs when Tilt loads the Tiltfile.
SAFE_PASSWORD_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'

# Keys the stack needs from .env. Optional keys (ANTHROPIC_API_KEY, PIPELINE_*, PORT, WEB_DIST_DIR) are not listed.
# scripts/docker-stack.test.mjs and server/test/docs.test.ts keep this list in step with .env.example.
REQUIRED_KEYS = ['POSTGRES_PASSWORD', 'AUTH_USER_ONE', 'AUTH_PASSWORD_ONE', 'AUTH_USER_TWO', 'AUTH_PASSWORD_TWO']

values = {}
for line in str(read_file('.env', default='')).splitlines():
    stripped = line.strip()
    if stripped == '' or stripped.startswith('#') or '=' not in stripped:
        continue
    key, value = stripped.split('=', 1)
    values[key.strip()] = value.strip()

missing = [key for key in REQUIRED_KEYS if values.get(key, '') == '']
if missing:
    fail('Missing or empty in .env: %s. To fix it, copy .env.example to .env again, then add the keys listed.' % ', '.join(missing))

password = values['POSTGRES_PASSWORD']
for ch in password.elems():
    if ch not in SAFE_PASSWORD_CHARS:
        fail('POSTGRES_PASSWORD in .env may only contain letters, digits and - . _ ~ because it goes into DATABASE_URL.')

docker_compose('compose.yaml')

dc_resource('db', labels=['data'])
dc_resource('migrate', resource_deps=['db'], labels=['data'])
dc_resource('app', resource_deps=['migrate'], links=['http://127.0.0.1:3000'], labels=['app'])
