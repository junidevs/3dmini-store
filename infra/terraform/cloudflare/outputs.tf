output "zone_name_servers" {
  description = "Set these name servers at the domain registrar."
  value       = cloudflare_zone.main.name_servers
}

output "tunnel_token" {
  description = "TUNNEL_TOKEN for infra/deploy/env/cloudflared.env."
  value       = data.cloudflare_zero_trust_tunnel_cloudflared_token.vps.token
  sensitive   = true
}

output "admin_access_aud" {
  description = "CF_ACCESS_AUD for the api (admin Access application audience)."
  value       = cloudflare_zero_trust_access_application.admin.aud
}

output "ssh_hostname" {
  description = "DEPLOY_SSH_HOSTNAME for the GitHub stack."
  value       = local.ssh_host
}

output "deploy_service_token_client_id" {
  value = cloudflare_zero_trust_access_service_token.deploy.client_id
}

output "deploy_service_token_client_secret" {
  value     = cloudflare_zero_trust_access_service_token.deploy.client_secret
  sensitive = true
}

output "turnstile_site_key" {
  value = cloudflare_turnstile_widget.storefront.sitekey
}

output "turnstile_secret_key" {
  value     = cloudflare_turnstile_widget.storefront.secret
  sensitive = true
}

output "r2_buckets" {
  value = { for k, b in cloudflare_r2_bucket.buckets : k => b.name }
}
