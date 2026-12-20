#!/usr/bin/env sh
# ==============================================================================
# DOSVIT Self-Hosting Toolkit (Інструментарій самостійного розгортання ДОСВІТ)
# ==============================================================================
# Утиліта для ініціалізації, запуску, моніторингу, резервного копіювання та
# оновлення платформи ДОСВІТ на власному сервері (VPS / виділений сервер).
# Не вимагає встановленого Bun або Node.js на хост-сервері.
# ==============================================================================

set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
ENV_FILE="$SCRIPT_DIR/.env"

COMPOSE_SELFHOST_FILES="-f $SCRIPT_DIR/compose.yaml -f $SCRIPT_DIR/compose.identity.local.yaml -f $SCRIPT_DIR/compose.preview.yaml -f $SCRIPT_DIR/compose.traefik.yaml -f $SCRIPT_DIR/compose.selfhost.yaml"
COMPOSE_LOCAL_FILES="-f $SCRIPT_DIR/compose.yaml"

log_info() {
  printf '\033[1;34m[DOSVIT]\033[0m %s\n' "$*"
}

log_ok() {
  printf '\033[1;32m[OK]\033[0m %s\n' "$*"
}

log_warn() {
  printf '\033[1;33m[УВАГА]\033[0m %s\n' "$*" >&2
}

log_err() {
  printf '\033[1;31m[ПОМИЛКА]\033[0m %s\n' "$*" >&2
}

gen_secret() {
  bytes="${1:-32}"
  openssl rand -base64 "$bytes" | tr '+/' '-_' | tr -d '=\n\r'
}

gen_logto_id() {
  LC_ALL=C tr -dc 'a-z0-9' < /dev/urandom | head -c 21
}

read_env_val() {
  key="$1"
  if [ -f "$ENV_FILE" ]; then
    grep -E "^${key}=" "$ENV_FILE" 2>/dev/null | tail -n 1 | cut -d'=' -f2- || true
  fi
}

check_prereqs() {
  for cmd in docker openssl tar; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
      log_err "Не знайдено обов'язкову утиліту: $cmd. Встановіть її перед продовженням."
      exit 1
    fi
  done
  if ! docker compose version >/dev/null 2>&1; then
    log_err "Docker Compose v2 не знайдено ('docker compose version'). Встановіть плагін docker-compose-plugin."
    exit 1
  fi
}

cmd_init() {
  check_prereqs
  host=""
  acme_email=""
  rotate="false"

  while [ $# -gt 0 ]; do
    case "$1" in
      --host)
        host="${2:-}"
        shift 2
        ;;
      --host=*)
        host="${1#--host=}"
        shift
        ;;
      --email)
        acme_email="${2:-}"
        shift 2
        ;;
      --email=*)
        acme_email="${1#--email=}"
        shift
        ;;
      --rotate)
        rotate="true"
        shift
        ;;
      *)
        log_err "Невідомий аргумент для init: $1"
        exit 1
        ;;
    esac
  done

  used_bun="false"
  if command -v bun >/dev/null 2>&1; then
    set --
    if [ -n "$host" ]; then
      set -- "$@" --host "$host"
    fi
    if [ "$rotate" = "true" ]; then
      set -- "$@" --rotate
    fi
    if (cd "$REPO_ROOT" && bun infra/generate-stack-env.ts "$@") 2>/dev/null; then
      used_bun="true"
    fi
  fi

  if [ "$used_bun" = "false" ]; then
    log_info "Генеруємо infra/.env засобами OpenSSL..."
    existing_host=$(read_env_val DEPLOYMENT_HOST)
    deployment_host="${host:-${existing_host:-dosvit.orb.local}}"
    deployment_scheme=$(read_env_val DEPLOYMENT_SCHEME)
    deployment_scheme="${deployment_scheme:-https}"
    cert_resolver=$(read_env_val DEPLOYMENT_CERT_RESOLVER)
    cert_resolver="${cert_resolver:-letsencrypt}"
    network_name=$(read_env_val DEPLOYMENT_NETWORK)
    network_name="${network_name:-dokploy-network}"

    host_changed="false"
    if [ -n "$host" ] && [ "$host" != "$existing_host" ]; then
      host_changed="true"
    fi

    keep_or_gen() {
      var_name="$1"
      gen_fn="$2"
      cur_val=$(read_env_val "$var_name")
      if [ "$rotate" = "false" ] && [ -n "$cur_val" ]; then
        printf '%s' "$cur_val"
      else
        eval "$gen_fn"
      fi
    }

    derive_or_keep() {
      var_name="$1"
      default_val="$2"
      cur_val=$(read_env_val "$var_name")
      if [ "$host_changed" = "false" ] && [ -n "$cur_val" ]; then
        printf '%s' "$cur_val"
      else
        printf '%s' "$default_val"
      fi
    }

    pg_admin_pw=$(read_env_val DOSVIT_POSTGRES_ADMIN_PASSWORD)
    if docker volume inspect dosvit_dosvit-postgres >/dev/null 2>&1; then
      pg_admin_pw="${pg_admin_pw:-postgres}"
    elif [ "$rotate" = "true" ] || [ -z "$pg_admin_pw" ]; then
      pg_admin_pw=$(gen_secret 24)
    fi

    pub_origin="${deployment_scheme}://${deployment_host}"
    adm_origin="${deployment_scheme}://admin.${deployment_host}"

    umask 077
    # Keep the current file readable for keep_or_gen and derive_or_keep.
    # Redirecting this heredoc straight into it truncates it before expansion.
    generated_env=$(mktemp "$ENV_FILE.XXXXXX")
    trap 'rm -f "$generated_env"' EXIT
    cat > "$generated_env" <<EOF
# Згенеровано infra/selfhost.sh. Файл містить приватні ключі цієї інсталяції.
DEPLOYMENT_HOST=${deployment_host}
DEPLOYMENT_SCHEME=${deployment_scheme}
DEPLOYMENT_CERT_RESOLVER=${cert_resolver}
DEPLOYMENT_NETWORK=${network_name}

DOSVIT_POSTGRES_ADMIN_PASSWORD=${pg_admin_pw}
DOSVIT_PLATFORM_PASSWORD=$(keep_or_gen DOSVIT_PLATFORM_PASSWORD "gen_secret 24")
DOSVIT_TEST_TENANT_PASSWORD=$(keep_or_gen DOSVIT_TEST_TENANT_PASSWORD "gen_secret 24")
DOSVIT_TEST_TENANT_2_PASSWORD=$(keep_or_gen DOSVIT_TEST_TENANT_2_PASSWORD "gen_secret 24")
DOSVIT_TEST_TENANT_3_PASSWORD=$(keep_or_gen DOSVIT_TEST_TENANT_3_PASSWORD "gen_secret 24")
DOSVIT_LOGTO_DATABASE_PASSWORD=$(keep_or_gen DOSVIT_LOGTO_DATABASE_PASSWORD "gen_secret 24")

DOSVIT_S3_ACCESS_KEY=$(keep_or_gen DOSVIT_S3_ACCESS_KEY "printf 'dosvit-%s' \$(gen_secret 9)")
DOSVIT_S3_SECRET_KEY=$(keep_or_gen DOSVIT_S3_SECRET_KEY "gen_secret 32")
DOSVIT_IMAGOR_SECRET=$(keep_or_gen DOSVIT_IMAGOR_SECRET "gen_secret 32")

DOSVIT_IDENTITY_HOST=$(derive_or_keep DOSVIT_IDENTITY_HOST "id.${deployment_host}")
DOSVIT_LOGTO_ENDPOINT=$(derive_or_keep DOSVIT_LOGTO_ENDPOINT "${deployment_scheme}://id.${deployment_host}")
DOSVIT_LOGTO_API_RESOURCE=$(derive_or_keep DOSVIT_LOGTO_API_RESOURCE "${deployment_scheme}://api.${deployment_host}")
DOSVIT_PUBLIC_PUBLIC_ORIGIN=$(derive_or_keep DOSVIT_PUBLIC_PUBLIC_ORIGIN "${pub_origin}")
DOSVIT_ADMIN_PUBLIC_ORIGIN=$(derive_or_keep DOSVIT_ADMIN_PUBLIC_ORIGIN "${adm_origin}")
DOSVIT_ADMIN_WHITELIST_DOMAINS=$(derive_or_keep DOSVIT_ADMIN_WHITELIST_DOMAINS ".${deployment_host}")
DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS=$(derive_or_keep DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS "${pub_origin}/auth/callback")
DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS=$(derive_or_keep DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS "${pub_origin}")
DOSVIT_LOGTO_ADMIN_REDIRECT_URIS=$(derive_or_keep DOSVIT_LOGTO_ADMIN_REDIRECT_URIS "${adm_origin}/oauth2/callback")
DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS=$(derive_or_keep DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS "${adm_origin}")

DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID=$(keep_or_gen DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID "gen_logto_id")
DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET=$(keep_or_gen DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET "gen_secret 32")
DOSVIT_LOGTO_PUBLIC_APPLICATION_ID=$(keep_or_gen DOSVIT_LOGTO_PUBLIC_APPLICATION_ID "gen_logto_id")
DOSVIT_PUBLIC_LOGTO_APP_SECRET=$(keep_or_gen DOSVIT_PUBLIC_LOGTO_APP_SECRET "gen_secret 32")
DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY=$(keep_or_gen DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY "gen_secret 32")
DOSVIT_LOGTO_ADMIN_APPLICATION_ID=$(keep_or_gen DOSVIT_LOGTO_ADMIN_APPLICATION_ID "gen_logto_id")
DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET=$(keep_or_gen DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET "gen_secret 32")
DOSVIT_OAUTH2_PROXY_COOKIE_SECRET=$(keep_or_gen DOSVIT_OAUTH2_PROXY_COOKIE_SECRET "gen_secret 32")
DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID=$(keep_or_gen DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID "gen_logto_id")

DOSVIT_TEST_HROMADA_ADMIN_PASSWORD=$(keep_or_gen DOSVIT_TEST_HROMADA_ADMIN_PASSWORD "gen_secret 18")
DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD=$(keep_or_gen DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD "gen_secret 18")
EOF
    if [ -f "$ENV_FILE" ]; then
      # Retain operator settings not managed by this generator (SMTP, etc.).
      awk -F= 'NR == FNR { managed[$1] = 1; next }
        /^[A-Za-z_][A-Za-z0-9_]*=/ && !($1 in managed)' \
        "$generated_env" "$ENV_FILE" >> "$generated_env"
    fi
    mv "$generated_env" "$ENV_FILE"
    trap - EXIT
  fi

  # Додаткові змінні для self-hosted Traefik / Meilisearch
  if [ -n "$acme_email" ]; then
    if grep -q '^DEPLOYMENT_ACME_EMAIL=' "$ENV_FILE"; then
      sed -i.bak "s|^DEPLOYMENT_ACME_EMAIL=.*|DEPLOYMENT_ACME_EMAIL=${acme_email}|" "$ENV_FILE"
      rm -f "${ENV_FILE}.bak"
    else
      printf '\nDEPLOYMENT_ACME_EMAIL=%s\n' "$acme_email" >> "$ENV_FILE"
    fi
  fi

  if [ -z "$(read_env_val DOSVIT_MEILISEARCH_MASTER_KEY)" ]; then
    printf 'DOSVIT_MEILISEARCH_MASTER_KEY=%s\n' "$(gen_secret 24)" >> "$ENV_FILE"
  fi

  final_host=$(read_env_val DEPLOYMENT_HOST)
  log_ok "Конфігурацію збережено у $ENV_FILE (права доступу 0600)."
  log_info "Основний домен:      https://${final_host}"
  log_info "Адмін-панель:        https://admin.${final_host}"
  log_info "Сервер авторизації:  https://id.${final_host}"
  log_info "Сервіс зображень:    https://images.${final_host}"
  log_info "Сховище файлів:      https://storage.${final_host}"
}

start_stack() {
  # Building both Nuxt applications at once can exhaust memory on a VPS.
  # Build the admin image first. The subsequent build reuses those layers.
  docker compose "$@" build admin-web
  docker compose "$@" up --build --detach --wait
}

cmd_up() {
  check_prereqs
  mode="selfhost"
  profiles="--profile stack --profile identity-provision"

  while [ $# -gt 0 ]; do
    case "$1" in
      --local)
        mode="local"
        profiles="--profile stack"
        shift
        ;;
      --full)
        profiles="$profiles --profile search --profile jobs --profile geocoding --profile observability"
        shift
        ;;
      --with-search)
        profiles="$profiles --profile search"
        shift
        ;;
      --with-jobs)
        profiles="$profiles --profile jobs --profile search"
        shift
        ;;
      --with-geocoding)
        profiles="$profiles --profile geocoding"
        shift
        ;;
      --with-observability)
        profiles="$profiles --profile observability"
        shift
        ;;
      *)
        log_err "Невідомий прапорець для up: $1"
        exit 1
        ;;
    esac
  done

  if [ ! -f "$ENV_FILE" ]; then
    log_info "Файл infra/.env не знайдено — виконуємо первинну генерацію..."
    cmd_init
  fi

  if [ "$mode" = "local" ]; then
    log_info "Запуск локального стеку (127.0.0.1, без зовнішнього Traefik)..."
    # shellcheck disable=SC2086
    start_stack --env-file "$ENV_FILE" $COMPOSE_LOCAL_FILES $profiles
    log_ok "Локальний стек запущено:"
    log_info "  Публічний сайт:  http://localhost:3000"
    log_info "  Адмін-панель:    http://localhost:3001"
    log_info "  API:             http://127.0.0.1:4000"
  else
    deployment_host=$(read_env_val DEPLOYMENT_HOST)
    log_info "Запуск повного стеку з Traefik, SSL та Logto для домену ${deployment_host}..."
    # shellcheck disable=SC2086
    start_stack --env-file "$ENV_FILE" $COMPOSE_SELFHOST_FILES $profiles
    log_ok "Платформу ДОСВІТ успішно розгорнуто!"
    log_info "  Публічний портал: https://${deployment_host}"
    log_info "  Адмін-панель:     https://admin.${deployment_host}"
    log_info "  Logto OIDC:       https://id.${deployment_host}"
  fi
}

cmd_down() {
  check_prereqs
  if [ "${1:-}" = "--local" ]; then
    # shellcheck disable=SC2086
    docker compose $COMPOSE_LOCAL_FILES --profile stack down
  else
    # shellcheck disable=SC2086
    docker compose --env-file "$ENV_FILE" $COMPOSE_SELFHOST_FILES \
      --profile stack --profile identity-provision \
      --profile search --profile jobs --profile geocoding --profile observability \
      down
  fi
  log_ok "Контейнери зупинено (томи з даними збережено)."
}

cmd_status() {
  check_prereqs
  log_info "Стан контейнерів ДОСВІТ:"
  docker compose -f "$SCRIPT_DIR/compose.yaml" ps --all
}

cmd_logs() {
  check_prereqs
  if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC2086
    docker compose --env-file "$ENV_FILE" $COMPOSE_SELFHOST_FILES \
      --profile stack --profile identity-provision \
      --profile search --profile jobs --profile geocoding --profile observability \
      logs --follow "$@"
  else
    # shellcheck disable=SC2086
    docker compose $COMPOSE_LOCAL_FILES --profile stack logs --follow "$@"
  fi
}

cmd_backup() {
  check_prereqs
  out_base="$REPO_ROOT/backups"
  while [ $# -gt 0 ]; do
    case "$1" in
      --output-dir)
        out_base="${2:-}"
        shift 2
        ;;
      --output-dir=*)
        out_base="${1#--output-dir=}"
        shift
        ;;
      *)
        log_err "Невідомий аргумент для backup: $1"
        exit 1
        ;;
    esac
  done

  # A named volume mount would silently create an empty volume on a typo.
  docker volume inspect dosvit_dosvit-object-data >/dev/null
  timestamp=$(date -u +"%Y%m%dT%H%M%SZ")
  work_dir=$(mktemp -d)
  trap 'rm -rf "$work_dir"' EXIT HUP INT TERM
  mkdir -p "$out_base" "$work_dir/db" "$work_dir/storage"

  pg_user=$(read_env_val DOSVIT_POSTGRES_ADMIN_USER)
  pg_user="${pg_user:-postgres}"
  pg_db=$(read_env_val DOSVIT_POSTGRES_ADMIN_DATABASE)
  pg_db="${pg_db:-postgres}"

  log_info "Отримання списку баз даних PostgreSQL..."
  dbs=$(docker compose -f "$SCRIPT_DIR/compose.yaml" exec -T postgres \
    psql -U "$pg_user" -d "$pg_db" -Atc \
    "SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn AND (datname LIKE 'dosvit_%');" | tr -d '\r')

  if [ -z "$dbs" ]; then
    log_err "Не знайдено жодної бази даних dosvit_* у контейнері postgres."
    exit 1
  fi

  for db in $dbs; do
    log_info "Створення дампу бази даних: $db..."
    docker compose -f "$SCRIPT_DIR/compose.yaml" exec -T postgres \
      pg_dump -U "$pg_user" -Fc "$db" > "$work_dir/db/${db}.dump"
  done

  log_info "Архівація S3-сховища файлів (том dosvit_dosvit-object-data)..."
  # VersityGW keeps content types, ETags and checksums in user.* xattrs.
  docker run --rm \
    -v dosvit_dosvit-object-data:/data:ro \
    debian:bookworm-slim \
    tar --xattrs --xattrs-include='user.*' -czf - -C /data . > "$work_dir/storage/object-data.tar.gz"

  if [ -f "$ENV_FILE" ]; then
    cp "$ENV_FILE" "$work_dir/infra.env"
    chmod 600 "$work_dir/infra.env"
  fi

  (
    cd "$work_dir"
    if command -v sha256sum >/dev/null 2>&1; then
      find db storage -type f -exec sha256sum {} + > SHA256SUMS
    else
      find db storage -type f -exec shasum -a 256 {} + > SHA256SUMS
    fi
  )

  archive_path="$out_base/dosvit-backup-${timestamp}.tar.gz"
  umask 077
  tar -czf "$archive_path" -C "$work_dir" .
  log_ok "Резервну копію успішно створено: $archive_path"
}

cmd_restore() {
  check_prereqs
  archive_path="${1:-}"
  if [ -z "$archive_path" ] || [ ! -f "$archive_path" ]; then
    log_err "Вкажіть шлях до існуючого файлу архіву: ./infra/selfhost.sh restore <backup.tar.gz>"
    exit 1
  fi

  work_dir=$(mktemp -d)
  trap 'rm -rf "$work_dir"' EXIT HUP INT TERM
  tar -xzf "$archive_path" -C "$work_dir"

  log_info "Перевірка контрольних сум SHA-256..."
  (
    cd "$work_dir"
    if command -v sha256sum >/dev/null 2>&1; then
      sha256sum -c SHA256SUMS
    else
      shasum -a 256 -c SHA256SUMS
    fi
  )

  pg_user=$(read_env_val DOSVIT_POSTGRES_ADMIN_USER)
  pg_user="${pg_user:-postgres}"

  for dump_file in "$work_dir"/db/*.dump; do
    [ -e "$dump_file" ] || continue
    db_name=$(basename "$dump_file" .dump)
    log_info "Відновлення бази даних: $db_name..."
    docker compose -f "$SCRIPT_DIR/compose.yaml" exec -T postgres \
      pg_restore -U "$pg_user" --single-transaction --clean --if-exists -d "$db_name" < "$dump_file"
  done

  if [ -f "$work_dir/storage/object-data.tar.gz" ]; then
    log_info "Відновлення S3-сховища файлів (том dosvit_dosvit-object-data)..."
    docker run --rm \
      -v dosvit_dosvit-object-data:/data \
      -v "$work_dir/storage:/backup:ro" \
      debian:bookworm-slim \
      sh -ec 'cd /data && find . -mindepth 1 -delete && tar --xattrs --xattrs-include="user.*" -xzf /backup/object-data.tar.gz'
  fi

  log_ok "Відновлення з резервної копії завершено успішно!"
}

cmd_update() {
  check_prereqs
  log_info "Крок 1/3: Створення резервної копії перед оновленням..."
  cmd_backup
  log_info "Крок 2/3: Отримання оновлень коду з репозиторію Git..."
  (cd "$REPO_ROOT" && git pull --ff-only)
  log_info "Крок 3/3: Перезбірка образів, застосування міграцій та перезапуск..."
  cmd_up "$@"
  log_ok "Оновлення платформи ДОСВІТ завершено!"
}

cmd_help() {
  cat <<'EOF'
Використання: ./infra/selfhost.sh <команда> [опції]

Команди:
  init [--host <домен>] [--email <email>] [--rotate]
      Згенерувати або оновити файл infra/.env із приватними ключами та доменами.

  up [--local] [--full] [--with-search] [--with-jobs] [--with-geocoding] [--with-observability]
      Зібрати та запустити платформу ДОСВІТ у контейнерах Docker.
      За замовчуванням підіймає стек із Traefik (HTTPS), Logto, OAuth2-Proxy,
      PostgreSQL 17, VersityGW (S3), Imagor, API, Public Web та Admin Web.
      --local               Запуск лише на 127.0.0.1 без Traefik/SSL
      --with-search         Додати повнотекстовий пошук Meilisearch
      --with-jobs           Додати воркер фонових задач Inngest + dosvit-jobs
      --with-geocoding      Додати локальний геокодер Photon (індекс України)
      --with-observability  Додати стек моніторингу Victoria + Grafana
      --full                Увімкнути всі додаткові сервіси одночасно

  down [--local]
      Зупинити контейнери платформи (всі томи з даними зберігаються).

  status
      Показати статус усіх сервісів Docker Compose.

  logs [сервіс...]
      Переглядати логи контейнерів у реальному часі.

  backup [--output-dir <директорія>]
      Створити повну резервну копію баз даних PostgreSQL та S3-сховища файлів
      із перевіркою контрольних сум SHA-256 (за замовчуванням у ./backups/).

  restore <шлях-до-архіву.tar.gz>
      Перевірити контрольні суми та відновити бази даних і файлове сховище з архіву.

  update [опції для up]
      Автоматично створити бекап, виконати git pull, перезібрати образи,
      накатити міграції та перезапустити платформу.
EOF
}

COMMAND="${1:-help}"
if [ $# -gt 0 ]; then
  shift
fi

case "$COMMAND" in
  init)    cmd_init "$@" ;;
  up)      cmd_up "$@" ;;
  down)    cmd_down "$@" ;;
  status)  cmd_status "$@" ;;
  logs)    cmd_logs "$@" ;;
  backup)  cmd_backup "$@" ;;
  restore) cmd_restore "$@" ;;
  update)  cmd_update "$@" ;;
  help|--help|-h) cmd_help ;;
  *)
    log_err "Невідома команда: $COMMAND"
    cmd_help
    exit 1
    ;;
esac
