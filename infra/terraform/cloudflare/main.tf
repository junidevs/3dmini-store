# Cloudflare (Free plan): zone, DNS, Tunnel, Access (admin + SSH), R2 buckets, Turnstile, one
# rate-limit rule (ADR-0001 #2, ADR-0004, MASTER_PROMPT <security>). Provider v5 schema.

terraform {
  required_version = ">= 1.15.0"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.29"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
  }
  backend "s3" {}
}

# Token from CLOUDFLARE_API_TOKEN (CI/Terraform only; scopes in docs/setup/accounts.md).
provider "cloudflare" {}

locals {
  admin_host = "admin.${var.domain}"
  ssh_host   = "ssh.${var.domain}"
}

resource "cloudflare_zone" "main" {
  account = { id = var.account_id }
  name    = var.domain
  type    = "full"
}

resource "cloudflare_zone_setting" "always_https" {
  zone_id    = cloudflare_zone.main.id
  setting_id = "always_use_https"
  value      = "on"
}

resource "cloudflare_zone_setting" "min_tls" {
  zone_id    = cloudflare_zone.main.id
  setting_id = "min_tls_version"
  value      = "1.2"
}

# --- Tunnel: the VPS has no public HTTP ingress -------------------------------------------
resource "random_bytes" "tunnel_secret" {
  length = 32
}

resource "cloudflare_zero_trust_tunnel_cloudflared" "vps" {
  account_id    = var.account_id
  name          = "3dmini-production"
  config_src    = "cloudflare"
  tunnel_secret = random_bytes.tunnel_secret.base64
}

resource "cloudflare_zero_trust_tunnel_cloudflared_config" "vps" {
  account_id = var.account_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.vps.id
  config = {
    ingress = [
      { hostname = var.domain, service = "http://web:3000" },
      { hostname = local.admin_host, service = "http://admin:3001" },
      { hostname = local.ssh_host, service = "ssh://host.docker.internal:22" },
      { service = "http_status:404" },
    ]
  }
}

data "cloudflare_zero_trust_tunnel_cloudflared_token" "vps" {
  account_id = var.account_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.vps.id
}

resource "cloudflare_dns_record" "apex" {
  zone_id = cloudflare_zone.main.id
  name    = var.domain
  type    = "CNAME"
  content = "${cloudflare_zero_trust_tunnel_cloudflared.vps.id}.cfargotunnel.com"
  proxied = true
  ttl     = 1
}

resource "cloudflare_dns_record" "www" {
  zone_id = cloudflare_zone.main.id
  name    = "www.${var.domain}"
  type    = "CNAME"
  content = var.domain
  proxied = true
  ttl     = 1
}

resource "cloudflare_dns_record" "admin" {
  zone_id = cloudflare_zone.main.id
  name    = local.admin_host
  type    = "CNAME"
  content = "${cloudflare_zero_trust_tunnel_cloudflared.vps.id}.cfargotunnel.com"
  proxied = true
  ttl     = 1
}

resource "cloudflare_dns_record" "ssh" {
  zone_id = cloudflare_zone.main.id
  name    = local.ssh_host
  type    = "CNAME"
  content = "${cloudflare_zero_trust_tunnel_cloudflared.vps.id}.cfargotunnel.com"
  proxied = true
  ttl     = 1
}

# www -> apex (ADR-0001 #2)
resource "cloudflare_ruleset" "redirects" {
  zone_id = cloudflare_zone.main.id
  name    = "www to apex"
  kind    = "zone"
  phase   = "http_request_dynamic_redirect"
  rules = [{
    action      = "redirect"
    expression  = "(http.host eq \"www.${var.domain}\")"
    description = "Redirect www to apex"
    action_parameters = {
      from_value = {
        status_code           = 301
        preserve_query_string = true
        target_url = {
          expression = "concat(\"https://${var.domain}\", http.request.uri.path)"
        }
      }
    }
  }]
}

# The single rate-limit rule of the Free plan: checkout and auth endpoints (threat model T3/T4).
resource "cloudflare_ruleset" "rate_limit" {
  zone_id = cloudflare_zone.main.id
  name    = "Checkout and auth rate limit"
  kind    = "zone"
  phase   = "http_ratelimit"
  rules = [{
    action      = "block"
    description = "Limit checkout/auth/reservation calls per IP"
    expression  = "(starts_with(http.request.uri.path, \"/api/checkout\") or starts_with(http.request.uri.path, \"/api/auth\") or starts_with(http.request.uri.path, \"/api/cart/reservations\"))"
    ratelimit = {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 10
      requests_per_period = var.rate_limit_requests_per_10s
      mitigation_timeout  = 10
    }
  }]
}

# --- Access: admin hostname (staff emails) and SSH (deploy service token) ------------------
resource "cloudflare_zero_trust_access_policy" "staff" {
  account_id = var.account_id
  name       = "3dmini staff"
  decision   = "allow"
  include    = [for email in var.staff_emails : { email = { email = email } }]
}

resource "cloudflare_zero_trust_access_application" "admin" {
  account_id       = var.account_id
  name             = "3dmini admin"
  domain           = local.admin_host
  type             = "self_hosted"
  session_duration = "12h"
  policies         = [{ id = cloudflare_zero_trust_access_policy.staff.id, precedence = 1 }]
}

resource "cloudflare_zero_trust_access_service_token" "deploy" {
  account_id = var.account_id
  name       = "3dmini GitHub Actions deploy"
  duration   = "8760h"
}

resource "cloudflare_zero_trust_access_policy" "deploy" {
  account_id = var.account_id
  name       = "3dmini deploy service token"
  decision   = "non_identity"
  include    = [{ service_token = { token_id = cloudflare_zero_trust_access_service_token.deploy.id } }]
}

resource "cloudflare_zero_trust_access_application" "ssh" {
  account_id       = var.account_id
  name             = "3dmini ssh"
  domain           = local.ssh_host
  type             = "self_hosted"
  session_duration = "1h"
  policies = [
    { id = cloudflare_zero_trust_access_policy.staff.id, precedence = 1 },
    { id = cloudflare_zero_trust_access_policy.deploy.id, precedence = 2 },
  ]
}

# --- R2 buckets (EU jurisdiction) ------------------------------------------------------------
resource "cloudflare_r2_bucket" "buckets" {
  for_each     = toset(["media", "private", "backups"])
  account_id   = var.account_id
  name         = "3dmini-${each.key}"
  jurisdiction = "eu"
}

# Backups bucket (ADR-0017, ADR-0031): objects cannot be deleted or overwritten for 30 days,
# even with a leaked server token (R2 tokens cannot be write-only); lifecycle removes them
# after 35 days. WAL-G base backups and WAL age together, so every kept base backup still has
# the WAL it needs. Incomplete multipart uploads are cleaned up after a day.
locals {
  backup_prefixes = ["db/", "wal-g/"]
}

resource "cloudflare_r2_bucket_lock" "backups" {
  account_id   = var.account_id
  bucket_name  = cloudflare_r2_bucket.buckets["backups"].name
  jurisdiction = "eu"
  rules = [for p in local.backup_prefixes : {
    id        = "retain-${trimsuffix(p, "/")}"
    enabled   = true
    prefix    = p
    condition = { type = "Age", max_age_seconds = 30 * 24 * 3600 }
  }]
}

resource "cloudflare_r2_bucket_lifecycle" "backups" {
  account_id   = var.account_id
  bucket_name  = cloudflare_r2_bucket.buckets["backups"].name
  jurisdiction = "eu"
  rules = concat(
    [for p in local.backup_prefixes : {
      id                        = "expire-${trimsuffix(p, "/")}"
      enabled                   = true
      conditions                = { prefix = p }
      delete_objects_transition = { condition = { type = "Age", max_age = 35 * 24 * 3600 } }
    }],
    [{
      id                                 = "abort-multipart"
      enabled                            = true
      conditions                         = { prefix = "" }
      abort_multipart_uploads_transition = { condition = { type = "Age", max_age = 24 * 3600 } }
    }],
  )
}

resource "cloudflare_r2_bucket_lifecycle" "media" {
  for_each     = toset(["media", "private"])
  account_id   = var.account_id
  bucket_name  = cloudflare_r2_bucket.buckets[each.key].name
  jurisdiction = "eu"
  rules = [{
    id                                 = "abort-multipart"
    enabled                            = true
    conditions                         = { prefix = "" }
    abort_multipart_uploads_transition = { condition = { type = "Age", max_age = 24 * 3600 } }
  }]
}

# --- Turnstile ---------------------------------------------------------------------------------
resource "cloudflare_turnstile_widget" "storefront" {
  account_id = var.account_id
  name       = "3dmini storefront"
  domains    = [var.domain]
  mode       = "managed"
}
