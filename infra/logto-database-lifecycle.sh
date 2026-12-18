#!/bin/sh

set -eu

identifier_pattern='^[a-z][a-z0-9_]{0,62}$'
for value in \
  "$DOSVIT_POSTGRES_ADMIN_DATABASE" \
  "$DOSVIT_POSTGRES_ADMIN_USER" \
  "$DOSVIT_LOGTO_DATABASE" \
  "$DOSVIT_LOGTO_DATABASE_USER"
do
  if ! printf '%s' "$value" | grep -Eq "$identifier_pattern"; then
    echo 'Unsafe PostgreSQL database or role identifier.' >&2
    exit 1
  fi
done

export PGPASSWORD=$DOSVIT_POSTGRES_ADMIN_PASSWORD
psql_admin() {
  psql -v ON_ERROR_STOP=1 -h postgres \
    -U "$DOSVIT_POSTGRES_ADMIN_USER" \
    -d "$DOSVIT_POSTGRES_ADMIN_DATABASE" \
    "$@"
}

case "$DOSVIT_LOGTO_DATABASE_LIFECYCLE" in
  bootstrap)
    psql_admin \
      --set=logto_user="$DOSVIT_LOGTO_DATABASE_USER" \
      --set=logto_password="$DOSVIT_LOGTO_DATABASE_PASSWORD" <<'SQL'
select format(
  'create role %I login password %L createrole nosuperuser noreplication nobypassrls',
  :'logto_user',
  :'logto_password'
)
where not exists (select 1 from pg_roles where rolname = :'logto_user') \gexec
select format(
  'alter role %I login password %L createrole nosuperuser noreplication nobypassrls',
  :'logto_user',
  :'logto_password'
) \gexec
SQL
    if ! psql_admin -tAc "select 1 from pg_database where datname = '$DOSVIT_LOGTO_DATABASE'" | grep -qx 1; then
      createdb -h postgres -U "$DOSVIT_POSTGRES_ADMIN_USER" \
        --owner "$DOSVIT_LOGTO_DATABASE_USER" \
        "$DOSVIT_LOGTO_DATABASE"
    fi
    ;;
  lockdown)
    base_role="logto_tenant_${DOSVIT_LOGTO_DATABASE}"
    if ! printf '%s' "$base_role" | grep -Eq "$identifier_pattern"; then
      echo 'Unsafe generated Logto tenant role.' >&2
      exit 1
    fi
    psql_admin \
      --set=logto_user="$DOSVIT_LOGTO_DATABASE_USER" \
      --set=logto_database="$DOSVIT_LOGTO_DATABASE" \
      --set=base_role="$base_role" <<'SQL'
select format('alter role %I nocreaterole', :'logto_user') \gexec
select format('grant connect on database %I to %I', :'logto_database', :'base_role') \gexec
SQL
    psql -v ON_ERROR_STOP=1 -h postgres -U "$DOSVIT_POSTGRES_ADMIN_USER" \
      -d "$DOSVIT_LOGTO_DATABASE" --set=base_role="$base_role" <<'SQL'
select format('grant usage on schema public to %I', :'base_role') \gexec
SQL
    if [ "$(psql_admin -tAc "select rolcreaterole from pg_roles where rolname = '$DOSVIT_LOGTO_DATABASE_USER'")" != f ]; then
      echo 'Logto database role retained CREATEROLE after migration.' >&2
      exit 1
    fi
    ;;
  *)
    echo 'DOSVIT_LOGTO_DATABASE_LIFECYCLE must be bootstrap or lockdown.' >&2
    exit 1
    ;;
esac
