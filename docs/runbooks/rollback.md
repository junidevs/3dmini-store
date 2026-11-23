# Runbook: roll back a production deploy

Automatic: `infra/deploy/deploy.sh` rolls back to the previous image tag when the health check
fails. Manual rollback:

1. Find the last good tag: `cat /opt/3dmini/.current-tag` on the VPS, or the image list in
   GHCR (`sha-<commit>`).
2. GitHub -> Actions -> Deploy -> Run workflow -> `image_tag = sha-<good commit>`.
   Or on the VPS: `bash /opt/3dmini/deploy.sh sha-<good commit>`.
3. Migrations are expand/contract, so the previous image works with the newer schema. Never
   roll back a migration by hand; write a new forward migration instead.
4. Check `https://<apex>/healthz` and `/api/health/ready`, then write an incident note in
   `docs/runbooks/incidents/`.
