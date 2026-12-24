#!/usr/bin/env bash
# 一键安装联机服务器：Ubuntu 22.04 / 24.04 或 Debian 12，需要公网 IP，防火墙放行 80 和 443。不需要域名。
#   curl -fsSL https://raw.githubusercontent.com/pxdnbxybhv-creator/snowball-town/main/server/install.sh | sudo bash
# 重复运行是安全的。装好后：证书自动续期；没人在玩时自动更新到最新版游戏。
set -euo pipefail

REPO="${REPO:-https://github.com/pxdnbxybhv-creator/snowball-town.git}" BRANCH="${BRANCH:-main}" DIR=/opt/snowball DATA=/var/lib/snowball NODE_MAJOR=22   # DATA：家园存档，放在程序目录外，更新和重装都不会动它
say() { printf '\n\033[1;32m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m没有装好：%s\033[0m\n' "$*" >&2; exit 1; }

main() {
  umask 022
  [ "$(id -u)" = 0 ] || die '请在命令前加 sudo'
  command -v apt-get >/dev/null && command -v systemctl >/dev/null || die '系统请选 Ubuntu 24.04'
  local ip="${IP:-}" u; if [ -z "$ip" ]; then for u in https://api.ipify.org https://checkip.amazonaws.com https://ifconfig.me/ip; do ip=$(curl -4fsS -m 8 "$u" 2>/dev/null | tr -d '[:space:]') && [ -n "$ip" ] && break; done; fi
  [[ "$ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || die '查不到公网 IP'
  say "1/5 准备系统（公网 IP：$ip）"
  export DEBIAN_FRONTEND=noninteractive; apt-get -o DPkg::Lock::Timeout=300 update -qq; apt-get -o DPkg::Lock::Timeout=300 install -y -qq git curl ca-certificates xz-utils python3-venv >/dev/null
  id snowball >/dev/null 2>&1 || useradd --system --home-dir "$DIR" --shell /usr/sbin/nologin snowball
  mkdir -p "$DIR/tls" "$DIR/acme"; chown root:snowball "$DIR/tls"; chmod 750 "$DIR/tls"

  say '2/5 安装 Node'
  local arch file base="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"; case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) die "不支持的处理器：$(uname -m)" ;; esac
  if [ ! -x "$DIR/node/bin/node" ]; then
    local tmp; tmp=$(mktemp -d); curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/sums"; file=$(grep -o "node-v[0-9.]*-linux-$arch.tar.xz" "$tmp/sums" | head -1); [ -n "$file" ] || die '找不到 Node 安装包'
    curl -fsSL "$base/$file" -o "$tmp/$file"; (cd "$tmp" && grep " $file\$" sums | sha256sum -c --quiet) || die 'Node 安装包校验不通过'
    mkdir -p "$DIR/node"; tar -xJf "$tmp/$file" -C "$DIR/node" --strip-components=1; rm -rf "$tmp"
  fi

  say '3/5 下载游戏'
  if [ -d "$DIR/app/.git" ]; then git -C "$DIR/app" fetch -q --depth 1 origin "$BRANCH"; git -C "$DIR/app" reset -q --hard FETCH_HEAD; else git clone -q --depth 1 -b "$BRANCH" "$REPO" "$DIR/app"; fi

  say '4/5 启动服务'
  cat > "$DIR/update.sh" <<UPD
#!/usr/bin/env bash
# 有新版本而且没有人在房间里时才更新
set -euo pipefail
cd $DIR/app; git fetch -q --depth 1 origin $BRANCH
[ "\$(git rev-parse HEAD)" != "\$(git rev-parse FETCH_HEAD)" ] || exit 0
n=\$(curl -fsS -m 5 http://127.0.0.1/busy || echo 0); [ "\$n" = 0 ] || { echo "还有 \$n 个房间在用，稍后再更新"; exit 0; }
git reset -q --hard FETCH_HEAD; systemctl restart snowball; echo "已更新到 \$(git rev-parse --short HEAD)"
UPD
  cat > "$DIR/cert.sh" <<'CRT'
#!/usr/bin/env bash
# 证书签发或续期后由 certbot 调用：先放私钥再放证书，服务会自己换上
set -euo pipefail
T=/opt/snowball/tls
for f in privkey fullchain; do install -o root -g snowball -m 640 "$RENEWED_LINEAGE/$f.pem" "$T/$f.new"; done
mv "$T/privkey.new" "$T/key.pem"; mv "$T/fullchain.new" "$T/cert.pem"
CRT
  chmod 755 "$DIR/update.sh" "$DIR/cert.sh"
  cat > /etc/systemd/system/snowball.service <<UNIT
[Unit]
Description=Snowball Town game server
After=network-online.target
Wants=network-online.target
[Service]
User=snowball
WorkingDirectory=$DIR/app
ExecStart=$DIR/node/bin/node server/node.mjs --port 443 --cert $DIR/tls/cert.pem --key $DIR/tls/key.pem --http 80 --acme $DIR/acme --data $DATA
StateDirectory=snowball
StateDirectoryMode=0700
Restart=always
RestartSec=2
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
[Install]
WantedBy=multi-user.target
UNIT
  timer update '自动更新' "$DIR/update.sh" '*:0/10'
  timer cert '证书续期' "$DIR/certbot/bin/certbot renew -q" '*-*-* 0/6:17:00'
  systemctl daemon-reload; systemctl enable -q snowball; systemctl restart snowball; sleep 2
  systemctl is-active -q snowball || { journalctl -u snowball -n 20 --no-pager; die '服务没有启动，80 或 443 端口可能被别的程序占用'; }
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi

  say '5/5 申请证书'
  [ -x "$DIR/certbot/bin/certbot" ] || { python3 -m venv "$DIR/certbot"; "$DIR/certbot/bin/pip" install -q --disable-pip-version-check 'certbot>=5.4'; }
  # shellcheck disable=SC2086
  "$DIR/certbot/bin/certbot" certonly -n -q --agree-tos --register-unsafely-without-email --preferred-profile shortlived --webroot --webroot-path "$DIR/acme" --ip-address "$ip" --cert-name snowball --keep-until-expiring --renew-with-new-domains --deploy-hook "$DIR/cert.sh" ${ACME_ARGS:-} \
    || die '证书没有申请下来。最常见的原因是控制台的防火墙没有放行 80 和 443 端口，放行后重新运行同一条命令即可'
  [ -f "$DIR/tls/cert.pem" ] || RENEWED_LINEAGE=/etc/letsencrypt/live/snowball "$DIR/cert.sh"
  systemctl enable -q --now snowball-update.timer snowball-cert.timer
  local i; for i in $(seq 1 15); do curl -fsS -m 5 ${CURL_ARGS:-} "https://$ip/" 2>/dev/null | grep -q 'name="online"' && { say "装好了！把这个网址发给朋友： https://$ip/"; return; }; sleep 1; done
  die "服务已经启动，但从 https://$ip/ 打不开，请检查控制台的防火墙是否放行了 443 端口"
}

timer() {   # 名字 说明 命令 时间
  printf '[Unit]\nDescription=Snowball Town %s\n[Service]\nType=oneshot\nExecStart=%s\n' "$2" "$3" > "/etc/systemd/system/snowball-$1.service"
  printf '[Unit]\nDescription=Snowball Town %s\n[Timer]\nOnCalendar=%s\nRandomizedDelaySec=120\nPersistent=true\n[Install]\nWantedBy=timers.target\n' "$2" "$4" > "/etc/systemd/system/snowball-$1.timer"
}

main "$@"
