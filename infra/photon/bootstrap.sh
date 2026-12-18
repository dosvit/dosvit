#!/bin/sh

set -eu

dataset_url=${DOSVIT_PHOTON_DATASET_URL:?DOSVIT_PHOTON_DATASET_URL is required}
dataset_md5=${DOSVIT_PHOTON_DATASET_MD5:?DOSVIT_PHOTON_DATASET_MD5 is required}
dataset_id=${DOSVIT_PHOTON_DATASET_ID:?DOSVIT_PHOTON_DATASET_ID is required}

case "$dataset_url" in
  https://*) ;;
  *)
    echo "Photon dataset URL must use HTTPS." >&2
    exit 2
    ;;
esac

case "$dataset_md5" in
  *[!0-9a-fA-F]*|'')
    echo "Photon dataset checksum must be hexadecimal." >&2
    exit 2
    ;;
esac

if [ "${#dataset_md5}" -ne 32 ]; then
  echo "Photon dataset checksum must contain exactly 32 hexadecimal characters." >&2
  exit 2
fi

case "$dataset_id" in
  *[!a-zA-Z0-9._-]*|'')
    echo "Photon dataset ID may contain only letters, digits, dot, underscore, and dash." >&2
    exit 2
    ;;
esac

marker=/data/.dosvit-photon-dataset
database=/data/photon_data
archive=/data/.dosvit-photon-dataset.jsonl.zst
work_root=/data/.dosvit-photon-import
expected_marker="$dataset_id $dataset_md5"

if [ -f "$marker" ]; then
  actual_marker=$(sed -n '1p' "$marker")
  if [ "$actual_marker" = "$expected_marker" ] && [ -d "$database" ]; then
    echo "Photon dataset $dataset_id is already imported."
    exit 0
  fi

  echo "Photon data volume contains a different or incomplete managed dataset." >&2
  echo "Refusing to overwrite /data/photon_data; replace the dedicated volume deliberately." >&2
  exit 3
fi

if [ -e "$database" ]; then
  echo "Photon data exists without a DOSVIT dataset marker." >&2
  echo "Refusing to run Photon import because the upstream command deletes its target." >&2
  exit 3
fi

rm -rf "$work_root"
rm -f "$archive"
mkdir -p "$work_root"

cleanup() {
  rm -f "$archive"
  rm -rf "$work_root"
}

trap cleanup EXIT INT TERM

echo "Downloading Photon dataset $dataset_id..."
curl \
  --fail \
  --location \
  --retry 4 \
  --retry-all-errors \
  --show-error \
  --silent \
  --output "$archive" \
  "$dataset_url"

printf '%s  %s\n' "$dataset_md5" "$archive" | md5sum --check --status

echo "Importing Photon dataset $dataset_id..."
zstd --stdout --decompress "$archive" \
  | java -jar /opt/photon/photon.jar import \
    -data-dir "$work_root" \
    -import-file - \
    -languages uk,en

if [ ! -d "$work_root/photon_data" ]; then
  echo "Photon import completed without creating photon_data." >&2
  exit 4
fi

mv "$work_root/photon_data" "$database"
printf '%s\n' "$expected_marker" >"$marker"

echo "Photon dataset $dataset_id imported successfully."
