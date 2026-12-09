# Runs the stack defined in compose.yaml. Copy .env.example to .env first.
# The database publishes no host port in this stack; compose.dev.yaml adds one for local development.

# POSTGRES_PASSWORD goes into DATABASE_URL unescaped, so only characters that are safe in a URL are allowed.
# Compose does not check this, so this guard does. It runs when Tilt loads the Tiltfile.
SAFE_PASSWORD_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'

password = ''
for line in str(read_file('.env', default='')).splitlines():
    if line.strip().startswith('POSTGRES_PASSWORD='):
        password = line.strip()[len('POSTGRES_PASSWORD='):]

if password == '':
    fail('POSTGRES_PASSWORD is missing or empty in .env. Copy .env.example to .env and set it.')
for ch in password.elems():
    if ch not in SAFE_PASSWORD_CHARS:
        fail('POSTGRES_PASSWORD in .env may only contain letters, digits and - . _ ~ because it goes into DATABASE_URL.')

docker_compose('compose.yaml')

dc_resource('db', labels=['data'])
dc_resource('migrate', resource_deps=['db'], labels=['data'])
dc_resource('app', resource_deps=['migrate'], links=['http://127.0.0.1:3000'], labels=['app'])
