#!/bin/sh
# Certbot deploy hook for custom-domain certificates (scripts/domain-certs.ts
# passes it with --deploy-hook; certbot stores it in the renewal config, so
# every renewal runs it too).
#
# Nginx loads custom-domain certificates per TLS handshake from the SNI name
# (deploy/nginx/umkm-platform.conf), which happens in the unprivileged worker
# processes, not the root master. The private key must therefore be readable
# by the worker's group. Verified: with certbot's default 0600 root key the
# handshake fails with "cannot load certificate key ... Permission denied".
#
# NGINX_GROUP: www-data on Debian/Ubuntu, nginx on RHEL/Alpine.
set -eu
NGINX_GROUP="${NGINX_GROUP:-www-data}"
: "${RENEWED_LINEAGE:?run by certbot only}"

name="$(basename "$RENEWED_LINEAGE")"
archive="/etc/letsencrypt/archive/$name"

# Directories: traversable by the group, nothing more.
chgrp "$NGINX_GROUP" /etc/letsencrypt/live /etc/letsencrypt/archive "$RENEWED_LINEAGE" "$archive"
chmod 0750 /etc/letsencrypt/live /etc/letsencrypt/archive "$RENEWED_LINEAGE" "$archive"
# Keys: group-readable (live/*.pem are symlinks into archive/).
chgrp "$NGINX_GROUP" "$archive"/privkey*.pem
chmod 0640 "$archive"/privkey*.pem

nginx -t -q && nginx -s reload
