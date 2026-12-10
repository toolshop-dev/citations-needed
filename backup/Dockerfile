FROM postgres:17-alpine
# aws-cli comes from Alpine; pg_dump and pg_restore come from the same postgres image as the server, so the versions match.
RUN apk add --no-cache aws-cli
COPY backup.sh restore.sh nightly.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/nightly.sh
