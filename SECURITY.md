# Security policy

## Reporting a vulnerability

Please do **not** open a public issue. On GitHub, open the **Security** tab and choose **Report a
vulnerability**. Include the steps to reproduce the problem and the affected commit.

This is a volunteer project under the MIT licence. Reports are read and fixed when time allows,
with no guaranteed response time and no bug bounty. Only the latest commit on `main` is supported.

## Scope

The code in this repository. Please report problems in third-party services or dependencies to
their maintainers. If you run your own copy, you are responsible for its configuration, keys,
updates and data.

## Before you run it in public

- The local setup signs everyone in to the back office as the owner and uses public default
  passwords. Never expose it to the internet.
- Set `APP_ENV=production` for every service. They then refuse to start with placeholder values or
  known unsafe settings such as local admin access.
- Read the [threat model](docs/security/threat-model.md), work through the
  [pentest checklist](docs/security/pentest-checklist.md) and test a restore
  ([backups](docs/runbooks/backups.md)).
- GitHub Actions logs in a public repository are public. Terraform plans and production restore
  drills are limited to private repositories for that reason.
