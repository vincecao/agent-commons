# Compute workloads

[dev-setup compute contracts](https://github.com/vincecao/dev-setup/blob/main/compute/README.md) · [trusted worker execution](https://github.com/vincecao/dev-setup/blob/main/compute/EXECUTION.md)

Project-owned workload manifests for running agent-commons checks as trusted
jobs on an owner-approved compute host. The manifest declares only requirements:
environment, `isolation: none` (no sandbox), and the verified Node and pnpm
capabilities. Hosts, providers and trust stay in the dev-setup infrastructure
owner's inventory and operator attestation; nothing here names a host, path or
credential.

## Workloads

| Manifest | Audited entry point | Offloaded argv (job cwd = disposable exact-revision worktree) |
| --- | --- | --- |
| [`test.yaml`](test.yaml) | `pnpm test` (`vitest run`, tests under `tests/`) | `pnpm install --frozen-lockfile`, then `pnpm test` |

The disposable worktree has no `node_modules`, so the install runs inside the
job. Activate the manifest's verified tool versions on the selected host; on a
host whose default tools differ, wrap the command with the matching mise
versions (for example `mise exec node@22.23.5 pnpm@10.28.0 -- ...`).

## Running one workload

From a dev-setup checkout, with the owner-approved inventory and host
registered:

```bash
AGENT_COMMONS_DIR=/absolute/path/to/agent-commons
uv run --no-project --python 3.12 --with-requirements compute/requirements.txt \
  python -B -m compute.run \
  --inventory "$HOME/.config/dev-setup/inventory.yaml" \
  --config "$HOME/.config/dev-setup/config.yaml" \
  --environment personal \
  --workload "$AGENT_COMMONS_DIR/workloads/test.yaml" --workload-trust trusted \
  --repo "$AGENT_COMMONS_DIR" --revision <approved-commit> \
  --env PATH --env HOME \
  -- /bin/sh -c 'set -e; mise exec node@22.23.5 pnpm@10.28.0 -- pnpm install --frozen-lockfile; mise exec node@22.23.5 pnpm@10.28.0 -- pnpm test'
```

`--host` may be omitted when exactly one eligible host exists; the planner
selects the host from the manifest's requirements and owner-approved inventory.
