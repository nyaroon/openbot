#!/bin/sh
set -eu

# The certificate script of Jujurly. It is `renew.sh` with the HTTP-01 challenge in place of the
# DNS-01 challenge, so it needs no Cloudflare token: Let's Encrypt asks port 80 of each name for the
# answer. `compose.jujurly.yaml` opens port 80 for this container. Each name must go to this
# computer directly (DNS only, not through the Cloudflare proxy).

lego_args="--path /acme --email ${ACME_EMAIL} --accept-tos --http --domains ${SIGNAL_DOMAIN} --domains ${TURN_DOMAIN}"
for domain in ${ACME_EXTRA_DOMAINS:-}; do
  lego_args="$lego_args --domains $domain"
done
make_certificates_readable() {
  chgrp "${ACME_CERTIFICATE_GROUP_ID}" /acme/certificates
  chgrp "${ACME_CERTIFICATE_GROUP_ID}" "/acme/certificates/${SIGNAL_DOMAIN}.crt" "/acme/certificates/${SIGNAL_DOMAIN}.key"
  chmod 0550 /acme/certificates
  chmod 0440 "/acme/certificates/${SIGNAL_DOMAIN}.crt" "/acme/certificates/${SIGNAL_DOMAIN}.key"
}

if [ ! -f "/acme/certificates/${SIGNAL_DOMAIN}.crt" ]; then
  # shellcheck disable=SC2086
  /lego run $lego_args
fi
make_certificates_readable
while true; do
  # shellcheck disable=SC2086
  /lego run $lego_args --renew-days 30
  make_certificates_readable
  sleep 43200
done
