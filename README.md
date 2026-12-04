# Room Planner

A dependency-free Node.js + vanilla JavaScript shared 2D floor planner. No accounts. All visitors edit one shared plan; changes are published with the Save button. Clients poll every 3 seconds. Version checks reject stale writes, with explicit confirmation required to replace a newer plan. This is not simultaneous per-object merging. Anyone with access can overwrite the plan; do not store confidential information. Export JSON for backups.

## Local

```sh
node server.js
# http://localhost:3000
```

Data is persisted at `data/room.json` (override with DATA_DIR). Only run one backend instance per data directory. No npm install is required.

## Docker / existing blog

1. Put this directory at `blog/room-planner/`.
2. Merge the service and named volume in `compose-example.yml` into the existing Compose file. Attach `room-planner` to the exact same network as the existing Nginx service. Do not publish port 3000 on the host.
3. Append `nginx-room.conf` to `blog/nginx/default.conf`. The existing wildcard HTTP-to-HTTPS redirect already covers this host. Exact `server_name` wins over the existing wildcard HTTPS block.
4. Set DNS A/AAAA or CNAME for `room.itsnimahere.ir` pointing to the same ingress as the main site. Verify the existing certificate includes this hostname or `*.itsnimahere.ir`.
5. From `blog/`, run `docker compose up -d --build room-planner`. If the Nginx config is bind-mounted, run `docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload`. If baked into the image, rebuild/recreate Nginx instead. Replace `nginx` with its actual Compose service name.
6. Visit `https://room.itsnimahere.ir`. Verify with `curl -fsS https://room.itsnimahere.ir/healthz`.

Back up the named volume or export JSON regularly. Do not run `docker compose down -v` unless you intend to delete stored data. A single public shared plan is intentionally unauthenticated. To restrict it later, use network access controls or authentication.

## Assumptions

Initial room 310×370 cm excludes closet depth, assumed 60 cm. Door 80 cm and window position/width are estimates and editable. Closet access guide 75 cm is a recommendation only; its width can be changed to zero. Orientation of walls/closet/door/window is fixed to the supplied room sketch. Furniture width/length and x/y are editable; rotation swaps axes. Footprint overlap and door-swing warnings are approximate, and wall-mounted TV is not included in floor-area totals. This is a 2D planner, not a 3D model.
