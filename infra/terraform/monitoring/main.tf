# Monitoring (MASTER_PROMPT <observability>, ADR-0019, ADR-0031): Better Stack Uptime monitors for
# the public endpoints and heartbeats for the jobs whose silence is the failure (nightly
# backups, weekly restore drill). Free plan: 10 monitors, 10 heartbeats, 3-minute checks.
# Token from BETTERUPTIME_API_TOKEN (Better Stack -> Settings -> API tokens), CI/Terraform only.

terraform {
  required_version = ">= 1.15.0"
  required_providers {
    betteruptime = {
      source  = "BetterStackHQ/better-uptime"
      version = "~> 0.22"
    }
  }
  backend "s3" {}
}

provider "betteruptime" {}

locals {
  site = "https://${var.domain}"
  # Alert channels for every check; phone calls only for checkout-critical ones.
  notify = { email = true, push = true, sms = false }
}

# Storefront up (Next.js health route through Cloudflare + Tunnel).
resource "betteruptime_monitor" "storefront" {
  url                 = "${local.site}/healthz"
  monitor_type        = "status"
  check_frequency     = var.check_frequency_seconds
  request_timeout     = 15
  confirmation_period = 60
  recovery_period     = 180
  verify_ssl          = true
  regions             = ["eu"]
  email               = local.notify.email
  push                = local.notify.push
  sms                 = local.notify.sms
  call                = false
}

# API ready = process up AND database reachable (checkout depends on it): phone call.
resource "betteruptime_monitor" "api_ready" {
  url                   = "${local.site}/api/health/ready"
  monitor_type          = "keyword"
  required_keyword      = "\"status\":\"ok\""
  expected_status_codes = [200]
  check_frequency       = var.check_frequency_seconds
  request_timeout       = 15
  confirmation_period   = 60
  recovery_period       = 180
  verify_ssl            = true
  regions               = ["eu"]
  email                 = local.notify.email
  push                  = local.notify.push
  sms                   = local.notify.sms
  call                  = true
}

# Product page renders (catches broken builds that still answer /healthz).
resource "betteruptime_monitor" "catalog" {
  url                   = "${local.site}/sklep"
  monitor_type          = "status"
  expected_status_codes = [200]
  check_frequency       = var.check_frequency_seconds * 2
  request_timeout       = 20
  confirmation_period   = 120
  verify_ssl            = true
  regions               = ["eu"]
  email                 = local.notify.email
  push                  = local.notify.push
  sms                   = false
  call                  = false
}

# Nightly backups (infra/deploy/backup.sh pings it; `/fail` on error): alert when missing.
resource "betteruptime_heartbeat" "backup" {
  name   = "3dmini nightly backup"
  period = 24 * 3600
  grace  = 3 * 3600
  email  = true
  push   = true
  sms    = false
  call   = false
}

# Weekly restore drill (.github/workflows/restore-drill.yml): restore-test result alert.
resource "betteruptime_heartbeat" "restore_drill" {
  name   = "3dmini weekly restore drill"
  period = 7 * 24 * 3600
  grace  = 24 * 3600
  email  = true
  push   = true
  sms    = false
  call   = false
}
