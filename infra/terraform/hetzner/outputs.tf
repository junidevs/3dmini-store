output "server_ipv4" {
  description = "Outbound/public IPv4 (no inbound HTTP is allowed)."
  value       = hcloud_server.vps.ipv4_address
}

output "server_type" {
  value = hcloud_server.vps.server_type
}
