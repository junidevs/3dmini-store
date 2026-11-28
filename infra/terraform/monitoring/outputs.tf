# Heartbeat URLs are secrets (anyone holding one can fake a successful backup).
output "backup_heartbeat_url" {
  description = "BACKUP_HEARTBEAT_URL in /opt/3dmini/env/backup.env."
  value       = betteruptime_heartbeat.backup.url
  sensitive   = true
}

output "restore_drill_heartbeat_url" {
  description = "GitHub secret RESTORE_DRILL_HEARTBEAT_URL (restore-drill.yml)."
  value       = betteruptime_heartbeat.restore_drill.url
  sensitive   = true
}
