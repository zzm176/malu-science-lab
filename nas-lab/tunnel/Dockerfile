FROM malu-science-lab:1.0.0
COPY --chown=1000:1000 tailscale tailscaled /usr/local/bin/
COPY --chown=1000:1000 run.mjs /tunnel/run.mjs
CMD ["node","/tunnel/run.mjs"]
