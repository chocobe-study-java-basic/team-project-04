#!/bin/bash
set -euo pipefail

release_version=${SSM_ReleaseVersion:?Missing release version}
backend_digest=${SSM_BackendDigest:?Missing backend digest}
frontend_digest=${SSM_FrontendDigest:?Missing frontend digest}

version_pattern='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
digest_pattern='^sha256:[0-9a-f]{64}$'
if [[ ! "$release_version" =~ $version_pattern || ! "$backend_digest" =~ $digest_pattern || ! "$frontend_digest" =~ $digest_pattern ]]; then
  echo 'Invalid release version or image digest.' >&2
  exit 1
fi

cd /home/ubuntu/outpick
compose=(docker compose --project-name outpick-deploy --env-file .env -f compose.deploy.yaml -f compose.https.yaml)
override=compose.cd.yaml
image_prefix=ghcr.io/prgrms-be-devcourse/nbe12-14-final-5line

# Actions에서 대기를 중단해도 EC2에서 실행 중인 배포와 다음 배포가 겹치지 않게 합니다.
exec 9>/run/lock/outpick-deploy.lock
if ! flock --wait 30 9; then
  echo 'Another deployment is active on this EC2 instance.' >&2
  exit 1
fi

if [[ -f "$override" ]]; then
  current_version=$(sed -n '1s/^# OUTPICK release //p' "$override")
  if [[ "$current_version" =~ $version_pattern ]] &&
    [[ "$(printf '%s\n' "$current_version" "$release_version" | sort -V | tail -n 1)" != "$release_version" ]]; then
    echo "Release $release_version is older than the configured release $current_version." >&2
    exit 1
  fi
fi

if [[ -z "$("${compose[@]}" ps --status running --quiet mysql)" ]]; then
  echo 'The existing MySQL container is not running. Deployment stopped.' >&2
  exit 1
fi

candidate=$(mktemp .compose.cd.XXXXXX.yaml)
trap 'rm -f -- "$candidate"' EXIT
cat > "$candidate" <<EOF
# OUTPICK release $release_version
services:
  backend:
    image: $image_prefix-backend@$backend_digest
  nginx:
    image: $image_prefix-frontend@$frontend_digest
EOF

echo "Pulling both images for $release_version."
"${compose[@]}" -f "$candidate" config --quiet
"${compose[@]}" -f "$candidate" pull backend nginx

# 두 이미지가 준비된 뒤 적용할 버전을 기록합니다. Flyway 기동 실패 시에도 이 버전으로 재시도할 수 있습니다.
chmod 0644 "$candidate"
mv -f -- "$candidate" "$override"
echo "Applying $release_version to backend and nginx."
"${compose[@]}" -f "$override" up -d --no-deps --pull never backend nginx

deadline=$((SECONDS + 180))
while (( SECONDS < deadline )); do
  if curl --fail --silent --max-time 5 http://127.0.0.1:18080/actuator/health |
    python3 -c 'import json, sys; sys.exit(json.load(sys.stdin).get("status") != "UP")' 2>/dev/null; then
    echo "Backend health is UP for $release_version."
    exit 0
  fi
  sleep 5
done

echo "Backend health did not reach UP for $release_version. Check the backend logs on EC2." >&2
exit 1
