FROM scratch
COPY runtime/rootfs/ /
WORKDIR /app
ENV NODE_ENV=production TZ=Asia/Shanghai DATA_DIR=/data PORT=3000 HOST=0.0.0.0 PATH=/usr/local/bin:/usr/bin:/bin
COPY --chown=1000:1000 dist/ /app/
USER 1000:1000
EXPOSE 3000
STOPSIGNAL SIGTERM
CMD ["node","server.mjs"]
