# Production VPS on Hetzner Cloud (ADR-0004). Fixed price; no public HTTP ingress (Cloudflare
# Tunnel). Verify the server type price and stock in the Hetzner console before applying.

terraform {
  required_version = ">= 1.15.0"
  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "~> 1.70"
    }
  }
  backend "s3" {}
}

# Token from HCLOUD_TOKEN (Hetzner console -> project -> Security -> API tokens).
provider "hcloud" {}

resource "hcloud_ssh_key" "owner" {
  name       = "3dmini-owner"
  public_key = var.owner_ssh_public_key
}

resource "hcloud_ssh_key" "deploy" {
  name       = "3dmini-deploy"
  public_key = var.deploy_ssh_public_key
}

# Inbound: nothing by default. Optional break-glass SSH from an allowlist of IPs.
resource "hcloud_firewall" "vps" {
  name = "3dmini-vps"

  dynamic "rule" {
    for_each = length(var.ssh_allowlist) > 0 ? [1] : []
    content {
      direction   = "in"
      protocol    = "tcp"
      port        = "22"
      source_ips  = var.ssh_allowlist
      description = "Break-glass SSH (normal access goes through Cloudflare Access)"
    }
  }
}

resource "hcloud_server" "vps" {
  name         = "3dmini-production"
  server_type  = var.server_type
  image        = "ubuntu-24.04"
  location     = var.location
  ssh_keys     = [hcloud_ssh_key.owner.id, hcloud_ssh_key.deploy.id]
  firewall_ids = [hcloud_firewall.vps.id]
  backups      = false # own encrypted backups to R2 + second provider (ADR-0017)
  user_data = templatefile("${path.module}/cloud-init.yaml", {
    deploy_ssh_public_key = var.deploy_ssh_public_key
  })

  public_net {
    ipv4_enabled = true
    ipv6_enabled = true
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [user_data, ssh_keys]
  }
}
