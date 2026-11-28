variable "domain" {
  description = "Apex domain of the shop ([TBD] - ADR-0001 #2), the same value as the cloudflare stack."
  type        = string
}

variable "check_frequency_seconds" {
  description = "Seconds between uptime checks (Better Stack free plan: 180 minimum)."
  type        = number
  default     = 180
  validation {
    condition     = var.check_frequency_seconds >= 30 && var.check_frequency_seconds <= 1800
    error_message = "check_frequency_seconds must be between 30 and 1800."
  }
}
