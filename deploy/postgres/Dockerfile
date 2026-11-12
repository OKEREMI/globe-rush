# PostgreSQL 17 with pgBackRest for continuous WAL archiving and backups to S3.
# ca-certificates: pgBackRest verifies S3's TLS certificate (never disabled);
# the base image has no CA bundle.
FROM postgres:17.11-bookworm@sha256:665dc7b37ac52a17e298511414c21d23ffa4e6a6ef6225b3e5d59c7afb35e994
RUN apt-get update \
 && apt-get install -y --no-install-recommends pgbackrest ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /var/log/pgbackrest /var/spool/pgbackrest \
 && chown postgres:postgres /var/log/pgbackrest /var/spool/pgbackrest
COPY initdb/ /docker-entrypoint-initdb.d/
