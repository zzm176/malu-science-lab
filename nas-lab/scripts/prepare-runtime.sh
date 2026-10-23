#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
lab_archive='runtime/node-v24.20.0-linux-arm64.tar.xz'
lab_expected=$(awk '$2=="node-v24.20.0-linux-arm64.tar.xz" {print $1}' runtime/SHASUMS256.txt)
[ -n "$lab_expected" ]
printf '%s  %s\n' "$lab_expected" "$lab_archive" | sha256sum --check --status
mkdir -p runtime/rootfs/usr/local/bin runtime/rootfs/etc runtime/rootfs/tmp runtime/rootfs/data
tar -xJf "$lab_archive" -C runtime/rootfs/usr/local/bin --strip-components=2 node-v24.20.0-linux-arm64/bin/node
ldd runtime/rootfs/usr/local/bin/node > runtime/linked-libraries.txt
if grep -q 'not found' runtime/linked-libraries.txt; then
 printf 'Node运行时缺少动态库，已停止。\n' >&2
 exit 1
fi
awk '{for(i=1;i<=NF;i++)if($i ~ /^\//) print $i}' runtime/linked-libraries.txt | while IFS= read -r lab_library; do
 cp -L --parents "$lab_library" runtime/rootfs/
done
printf 'hosts: files dns\n' > runtime/rootfs/etc/nsswitch.conf
printf 'node:x:1000:1000:Node:/data:/sbin/nologin\n' > runtime/rootfs/etc/passwd
printf 'node:x:1000:\n' > runtime/rootfs/etc/group
if [ -r /usr/share/zoneinfo/Asia/Shanghai ]; then cp /usr/share/zoneinfo/Asia/Shanghai runtime/rootfs/etc/localtime; fi
if [ -r /etc/ssl/certs/ca-certificates.crt ]; then mkdir -p runtime/rootfs/etc/ssl/certs; cp /etc/ssl/certs/ca-certificates.crt runtime/rootfs/etc/ssl/certs/; fi
runtime/rootfs/usr/local/bin/node -e "require('node:sqlite'); console.log('Node ARM64 / SQLite runtime verified')"
printf '无需基础镜像下载的运行时已准备。\n'
