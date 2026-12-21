#!/usr/bin/env bash
# =============================================================================
# NewsPulse OS v2.0 — Idempotent Ubuntu 24.04 VPS Bootstrap & Hardening Script
# Target: 1 Linux VPS (4-8 GB RAM, ~$10-$20/mo)
# Safe to re-run multiple times (zero destructive resets).
# =============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: Run this script as root (sudo bash vps-bootstrap.sh)." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

echo "[1/7] Updating package index and installing base hardening tools..."
apt-get update -y
apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  gnupg \
  lsb-release \
  ufw \
  fail2ban \
  unattended-upgrades \
  apt-listchanges \
  openssl \
  awscli \
  jq

echo "[2/7] Configuring UFW firewall (ALLOW ONLY 22/tcp, 80/tcp, 443/tcp, 443/udp)..."
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment "SSH"
ufw allow 80/tcp comment "HTTP ACME/Redirect"
ufw allow 443/tcp comment "HTTPS"
ufw allow 443/udp comment "HTTP/3 QUIC"
ufw --force enable

echo "[3/7] Hardening SSH (disable root password login & password auth)..."
install -d -m 755 /etc/ssh/sshd_config.d
cat >/etc/ssh/sshd_config.d/99-newspulse-hardening.conf <<'EOF'
PermitRootLogin prohibit-password
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
ChallengeResponseAuthentication no
X11Forwarding no
MaxAuthTries 4
EOF
sshd -t
systemctl reload ssh || systemctl reload sshd

echo "[4/7] Enabling fail2ban and unattended security upgrades..."
cat >/etc/fail2ban/jail.d/newspulse-sshd.local <<'EOF'
[sshd]
enabled = true
port = ssh
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban

dpkg-reconfigure -f noninteractive unattended-upgrades
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF

echo "[5/7] Configuring 4 GB swapfile with vm.swappiness=10 (Chromium OOM safety net)..."
if [[ ! -f /swapfile ]]; then
  fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096 status=none
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
fi
if ! grep -q '^/swapfile ' /etc/fstab; then
  echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi
cat >/etc/sysctl.d/99-newspulse-swap.conf <<'EOF'
vm.swappiness=10
vm.vfs_cache_pressure=50
EOF
sysctl --system >/dev/null

echo "[6/7] Installing Docker Engine and Docker Compose plugin..."
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  # shellcheck disable=SC1091
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    >/etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y --no-install-recommends \
    docker-ce \
    docker-ce-cli \
    containerd.io \
    docker-buildx-plugin \
    docker-compose-plugin
fi
systemctl enable --now docker

echo "[7/7] Installing nightly encrypted Redis RDB backup script & cron job..."
cat >/usr/local/bin/newspulse-redis-backup.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="${NEWSPULSE_BACKUP_ENV:-/opt/newspulse/infra/production/.env}"
if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Backup skipped: env file not found at ${ENV_FILE}" >&2
  exit 0
fi

# shellcheck disable=SC1090
set -a; source "${ENV_FILE}"; set +a

: "${REDIS_PASSWORD:?Missing REDIS_PASSWORD}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Missing BACKUP_ENCRYPTION_PASSPHRASE}"
: "${R2_ACCOUNT_ID:?Missing R2_ACCOUNT_ID}"
: "${R2_ACCESS_KEY_ID:?Missing R2_ACCESS_KEY_ID}"
: "${R2_SECRET_ACCESS_KEY:?Missing R2_SECRET_ACCESS_KEY}"
: "${R2_BACKUP_BUCKET_NAME:?Missing R2_BACKUP_BUCKET_NAME}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

docker exec -e "REDISCLI_AUTH=${REDIS_PASSWORD}" newspulse-redis redis-cli BGSAVE >/dev/null
sleep 3
docker cp newspulse-redis:/data/dump.rdb "${TMP_DIR}/dump.rdb"

openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 \
  -in "${TMP_DIR}/dump.rdb" \
  -out "${TMP_DIR}/redis-${STAMP}.rdb.enc" \
  -pass "pass:${BACKUP_ENCRYPTION_PASSPHRASE}"

AWS_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID}" \
AWS_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY}" \
aws s3 cp "${TMP_DIR}/redis-${STAMP}.rdb.enc" \
  "s3://${R2_BACKUP_BUCKET_NAME}/redis-backups/redis-${STAMP}.rdb.enc" \
  --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com" \
  --only-show-errors

echo "Encrypted Redis backup uploaded: redis-backups/redis-${STAMP}.rdb.enc"
EOF
chmod 700 /usr/local/bin/newspulse-redis-backup.sh

cat >/etc/cron.d/newspulse-redis-backup <<'EOF'
# Daily 03:30 BST (21:30 UTC) encrypted Redis RDB backup to private Cloudflare R2
30 21 * * * root /usr/local/bin/newspulse-redis-backup.sh >> /var/log/newspulse-redis-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/newspulse-redis-backup

echo "Bootstrap complete. Verify SSH key login BEFORE closing your current session."
