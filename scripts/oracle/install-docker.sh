#!/usr/bin/env bash
# Installs Docker Engine and Docker Compose v2 on Ubuntu (ARM64 and AMD64).
# Safe to re-run; does not modify firewalls or purchase cloud resources.
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
  SUDO=""
else
  SUDO="sudo"
fi

if [[ ! -f /etc/os-release ]]; then
  echo "ERROR: /etc/os-release not found. This script requires Ubuntu Linux." >&2
  exit 1
fi

# shellcheck disable=SC1091
source /etc/os-release
if [[ "${ID:-}" != "ubuntu" ]]; then
  echo "WARNING: Detected OS '${ID:-unknown}'. Proceeding with Ubuntu Docker apt repository setup may fail." >&2
fi

ARCH="$(dpkg --print-architecture)"
echo "[FlowCraft] Detected architecture: ${ARCH}"

echo "[FlowCraft] Updating packages and installing prerequisites..."
${SUDO} apt-get update -y
${SUDO} apt-get install -y --no-install-recommends ca-certificates curl gnupg lsb-release

echo "[FlowCraft] Adding official Docker GPG key and repository..."
${SUDO} install -m 0755 -d /etc/apt/keyrings
if [[ ! -f /etc/apt/keyrings/docker.asc ]]; then
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | ${SUDO} tee /etc/apt/keyrings/docker.asc >/dev/null
  ${SUDO} chmod a+r /etc/apt/keyrings/docker.asc
fi

CODENAME="${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}"
if [[ -z "${CODENAME}" ]]; then
  echo "ERROR: Unable to determine Ubuntu codename from /etc/os-release." >&2
  exit 1
fi

echo "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${CODENAME} stable" \
  | ${SUDO} tee /etc/apt/sources.list.d/docker.list >/dev/null

echo "[FlowCraft] Installing Docker Engine, CLI, containerd, Buildx, and Compose v2..."
${SUDO} apt-get update -y
${SUDO} apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

${SUDO} systemctl enable docker
${SUDO} systemctl start docker

TARGET_USER="${SUDO_USER:-${USER:-}}"
if [[ -n "${TARGET_USER}" && "${TARGET_USER}" != "root" ]]; then
  ${SUDO} usermod -aG docker "${TARGET_USER}"
  echo "[FlowCraft] Added '${TARGET_USER}' to the docker group. Log out and back in for group changes to apply."
fi

echo "[FlowCraft] Docker installation complete:"
docker --version
docker compose version
